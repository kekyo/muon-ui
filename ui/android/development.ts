// muon - Multi-platform GUI application framework that uses CEF as its backend
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { join } from "node:path";
import type { ViteDevServer } from "vite";
import type { MuonVitePluginOptions } from "../common/vite.ts";
import type { MuonRuntimePluginConfig } from "../common/capability.ts";
import type { MuonResolvedPluginAccessOptions } from "../common/plugin-access.ts";
import {
  readBuildConfig,
  readPackageJson,
  resolvePackageDirectory,
} from "../common/build-config.ts";
import { ensureMuonGitignoreEntry } from "../common/gitignore.ts";
import { buildMuonAndroidTarget, prepareMuonAndroidTarget } from "./target.ts";
import { selectAndroidDevice } from "./devices.ts";
import { isInstalled } from "./development-cache.ts";
import { createAndroidDebugger } from "./development-debugger.ts";
import { setTimeout as delay } from "node:timers/promises";

/**
 * Starts the Android application when Vite starts listening.
 * @param server Development server owning this session.
 * @param options Plugin configuration.
 * @param runtimePluginConfig Policy of the modules served by this Vite instance.
 * @param nativePluginAccess Android native artifacts resolved by Vite.
 * @param certificateAuthority Generated localhost CA, or undefined for user-supplied HTTPS.
 * @returns Cleanup for server closure or restart.
 */
export const startAndroidDevelopment = async (
  server: ViteDevServer,
  options: MuonVitePluginOptions,
  runtimePluginConfig: MuonRuntimePluginConfig,
  nativePluginAccess: MuonResolvedPluginAccessOptions | undefined,
  certificateAuthority: string | undefined,
) => {
  const { root, logger } = server.config;
  await ensureMuonGitignoreEntry(root);
  if (!server.httpServer || options.open === false) return undefined;
  const build = typeof options.build === "object" ? options.build : {};
  const directory = join(root, ".muon/development/android");
  const packageDirectory = resolvePackageDirectory(build.packageDirectory);
  const { config, directory: configDirectory } = await readBuildConfig(
    root,
    build.configPath,
  );
  const tools = await prepareMuonAndroidTarget(
    root,
    packageDirectory,
    config,
    configDirectory,
    build.android,
    process.env,
    false,
  );
  const device = await selectAndroidDevice(
    tools.sdkPath,
    root,
    options.dev?.android?.serial,
  );
  logger.info(`muon Android: ${device.model} (${device.serial})`);
  server.ws.on("muon:android:connected", (_data, client) => {
    logger.info("muon Android HMR connected");
    client.socket.once("close", () =>
      logger.info("muon Android HMR disconnected"),
    );
  });
  server.ws.on("muon:android:updated", () =>
    logger.info("muon Android HMR updated"),
  );
  const devicePort = server.config.server.port || 5173;
  const startPage = new URL(`https://localhost:${devicePort}`);
  startPage.pathname = server.config.base;
  const owned = new Map<string, string>();
  const reverse = async (local: number, remote: number) => {
    const from = "tcp:" + local;
    const to = "tcp:" + remote;
    if (owned.get(from) === to) return;
    await device.adb("reverse", "--no-rebind", from, to);
    owned.set(from, to);
  };
  let closed = false;
  let pending: Promise<void> | undefined;
  let applicationId: string | undefined;
  const debug = createAndroidDebugger(
    device,
    logger,
    startPage.origin,
    options.enableDebugger !== false,
  );
  const restart = async () => {
    if (!applicationId) throw new Error("No development APK installed yet.");
    await debug.stop();
    const status = await device.adb(
      "shell",
      "am",
      "start",
      "-W",
      "-S",
      "-n",
      applicationId + "/dev.muon.runtime.MuonAppActivity",
    );
    if (/^Error|^Status: (?!ok)/mu.test(status)) throw new Error(status);
    logger.info("muon launched " + applicationId);
    // ActivityManager may complete the start request before pidof sees the process.
    for (let attempt = 0; attempt < 30 && !closed; attempt++) {
      let pid: string;
      try {
        pid = (await device.adb("shell", "pidof", applicationId)).trim();
      } catch {
        await delay(100);
        continue;
      }
      await debug.attach(pid);
      return;
    }
    if (!closed)
      logger.warn("muon Android process not found: " + applicationId);
  };
  const deploy = async (force: boolean) => {
    const address = server.httpServer?.address();
    if (!address || typeof address === "string")
      throw new Error("Android requires a Vite TCP listener.");
    await reverse(devicePort, address.port);
    const ws = server.config.server.ws;
    if (ws && server.config.server.hmr !== false && (ws.clientPort || ws.port))
      await reverse(ws.clientPort || ws.port!, ws.port || address.port);
    logger.info("muon Android page: " + startPage.href);
    const settings = { ...build, runtimePluginConfig, nativePluginAccess };
    const result = await buildMuonAndroidTarget({
      root,
      packageDirectory,
      packageJson: await readPackageJson(root),
      config: {
        ...config,
        config: { ...(config.config as object), ...options.dev?.config },
      },
      configDirectory,
      options: settings,
      assets: {
        sourcePath: join(directory, "assets"),
        prefix: "main",
      },
      environment: process.env,
      progress: undefined,
      development: {
        force,
        directory,
        startPage: startPage.href,
        certificateAuthority,
        applicationId: options.dev?.android?.applicationId,
      },
    });
    if (closed) return;
    if (!force && (await isInstalled(device.adb, result)))
      logger.info("muon already installed " + result.applicationId);
    else {
      logger.info("muon installing " + result.applicationId);
      await device.adb("install", "-r", result.packagePath);
    }
    if (closed) return;
    applicationId = result.applicationId;
    await restart();
  };
  const run = async (action: () => Promise<void>) => {
    if (closed) return;
    if (pending) {
      logger.warn("muon Android deployment is in progress.");
      return;
    }
    try {
      pending = action();
      await pending;
    } catch (error) {
      if (!closed) logger.error("muon Android: " + String(error));
    } finally {
      pending = undefined;
    }
  };
  server.httpServer.once("listening", async () => {
    server.bindCLIShortcuts({
      customShortcuts: [
        ...(options.enableDebugger === false
          ? []
          : [
              {
                key: "d",
                description: "open Android WebView DevTools",
                action: async () => await run(debug.open),
              },
            ]),
        {
          key: "a",
          description: "restart the Android application",
          action: async () => await run(restart),
        },
        {
          key: "l",
          description: "toggle Android application logcat",
          action: debug.toggle,
        },
        {
          key: "i",
          description: "rebuild and reinstall the Android APK",
          action: async () => await run(async () => await deploy(true)),
        },
      ],
    });
    await run(async () => await deploy(false));
  });
  return async () => {
    closed = true;
    await Promise.allSettled(pending ? [pending] : []);
    await debug.stop();
    if (!owned.size) return;
    try {
      const list = (await device.adb("reverse", "--list"))
        .trim()
        .split(/\r?\n/u);
      for (const [from, to] of owned)
        if (list.some((line) => line.endsWith(` ${from} ${to}`)))
          await device.adb("reverse", "--remove", from);
    } catch (error) {
      logger.warn("muon ADB cleanup: " + String(error));
    }
  };
};
