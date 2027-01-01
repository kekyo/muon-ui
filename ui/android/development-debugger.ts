// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import type { Logger } from "vite";
import type { AndroidDevelopmentDevice } from "./devices.ts";
import {
  openBundledDevTools,
  type AndroidDevTools,
} from "./development-devtools.ts";
import {
  externalDevToolsOrigin,
  startAndroidDevToolsRelay,
} from "./development-devtools-relay.ts";

const inspect = "chrome://inspect/#devices";
const openBrowser = async (url: string) => {
  const child = spawn(process.env.BROWSER || "google-chrome", [url], {
    stdio: "ignore",
    detached: true,
  });
  await once(child, "spawn");
  child.unref();
};

// Only open the Chromium frontend for this exact local target. WebView target
// descriptions and page URLs can include application-controlled data.
const findTarget = async (port: string, origin: string) => {
  const host = "127.0.0.1:" + port;
  const response = await fetch("http://" + host + "/json/list", {
    redirect: "error",
    signal: AbortSignal.timeout(3000),
  });
  const targets = (await response.json()) as {
    type: string;
    id: string;
    url: string;
    devtoolsFrontendUrl?: string;
  }[];
  const target = targets.find(
    (t) =>
      t.type === "page" &&
      typeof t.url === "string" &&
      t.url.startsWith(origin + "/"),
  );
  if (typeof target?.id !== "string" || !/^[a-zA-Z0-9-]+$/u.test(target.id))
    return;
  return {
    socket: host + "/devtools/page/" + target.id,
    frontend: target.devtoolsFrontendUrl,
  };
};

const externalFrontend = (frontend: string | undefined) => {
  if (!frontend) return;
  const url = new URL(frontend);
  if (
    url.origin !== externalDevToolsOrigin ||
    url.username ||
    url.password ||
    !/^\/serve_rev\/@[0-9a-f]+\/(inspector|devtools_app)\.html$/u.test(
      url.pathname,
    )
  )
    return;
  return url.origin + url.pathname;
};

/**
 * Manages one WebView's local DevTools socket and process-scoped log stream.
 * @param device Selected ADB transport.
 * @param logger Development terminal.
 * @param origin Expected Android startup origin.
 * @param devtools Frontend to use when CDP is enabled.
 * @returns PID-aware debugger controls and shutdown hook.
 */
export const createAndroidDebugger = (
  device: AndroidDevelopmentDevice,
  logger: Logger,
  origin: string,
  devtools: AndroidDevTools,
) => {
  const { adb, serial } = device;
  let pid: string | undefined;
  let port: string | undefined;
  let verbose = false;
  let log: ChildProcess | undefined;
  let inspector:
    | { readonly running: boolean; close: () => void | Promise<void> }
    | undefined;
  const warn = (error: unknown) => {
    const hint =
      devtools === "external"
        ? "Open " + inspect
        : 'To use a browser, set dev.android.devtools to "external".';
    logger.warn(`muon DevTools (${serial}): ${String(error)} ${hint}`);
  };
  const socket = (id: string) => "localabstract:webview_devtools_remote_" + id;
  const stop = async () => {
    log?.kill();
    log = undefined;
    await inspector?.close();
    inspector = undefined;
    if (port && pid) {
      try {
        const forwards = (await adb("forward", "--list"))
          .trim()
          .split(/\r?\n/u);
        if (forwards.includes(`${serial} tcp:${port} ${socket(pid)}`))
          await adb("forward", "--remove", "tcp:" + port);
      } catch (error) {
        logger.warn("muon CDP cleanup: " + String(error));
      }
    }
    pid = undefined;
    port = undefined;
  };
  const logs = async () => {
    if (!pid) return;
    const child = spawn(
      device.executable,
      ["-s", serial, "logcat", "--pid=" + pid, "-T", "80"],
      { stdio: ["ignore", "pipe", "pipe"] },
    );
    // An immediate app stop can race a failed spawn. Never send a termination
    // signal until Node confirms that this child actually exists.
    try {
      await once(child, "spawn");
    } catch (error) {
      logger.warn("muon logcat: " + String(error));
      return;
    }
    createInterface({ input: child.stdout }).on("line", (line) => {
      if (
        verbose ||
        /Muon\w*\s*:|AndroidRuntime\s*:|Fatal signal|F libc|CONSOLE:|SSL error|handshake failed/iu.test(
          line,
        )
      )
        logger.info(`[${serial}] ${line}`);
    });
    child.stderr.on("data", (data: Buffer) =>
      logger.warn(data.toString().trimEnd()),
    );
    child.on("error", (error) => logger.warn("muon logcat: " + String(error)));
    log = child;
  };
  const attach = async (id: string) => {
    if (pid === id && (port || !devtools)) return;
    await stop();
    if (!/^\d+$/u.test(id)) return;
    pid = id;
    await logs();
    if (!devtools) return;
    const assigned = (await adb("forward", "tcp:0", socket(pid))).trim();
    if (!/^\d+$/u.test(assigned))
      throw new Error("Unable to allocate CDP port.");
    port = assigned;
    logger.info(`muon CDP (${serial}): http://127.0.0.1:${port}`);
  };
  return {
    attach,
    stop,
    toggle: () => {
      verbose = !verbose;
      logger.info("muon logcat " + (verbose ? "on" : "off"));
    },
    open: async () => {
      if (!devtools || inspector?.running) return;
      try {
        const target = port && (await findTarget(port, origin));
        if (!target) throw new Error("The WebView is not ready.");
        await inspector?.close();
        const endpoint = "ws://" + target.socket;
        if (devtools === "external") {
          const url = externalFrontend(target.frontend);
          if (!url) throw new Error("Unsupported WebView DevTools frontend.");
          const relay = await startAndroidDevToolsRelay(
            endpoint,
            externalDevToolsOrigin,
            warn,
          );
          try {
            await openBrowser(url + "?ws=" + relay.url.slice("ws://".length));
          } catch (error) {
            relay.close();
            throw error;
          }
          // The browser may reuse a running process, so track its connection.
          inspector = {
            get running() {
              return relay.connected;
            },
            close: relay.close,
          };
          logger.info("muon DevTools opened. Alternative: " + inspect);
        } else {
          inspector = await openBundledDevTools(
            await devtools(),
            endpoint,
            warn,
          );
          logger.info(`muon CEF DevTools opened (${serial}).`);
        }
      } catch (error) {
        warn(error);
      }
    },
  };
};
