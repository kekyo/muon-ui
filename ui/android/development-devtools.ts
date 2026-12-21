// muon - Multi-platform GUI application framework that uses CEF as its backend
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { getDefaultMuonPrepareTarget, runMuonPrepare } from "../cef/prepare.ts";
import {
  getMuonExecutablePath,
  resolveMuonRuntimePath,
} from "../cef/vite-internals.ts";
import type { MuonVitePluginOptions } from "../common/vite.ts";
import { startAndroidDevToolsRelay } from "./development-devtools-relay.ts";

/** Disabled, an external browser, or on-demand preparation of the CEF executable. */
export type AndroidDevTools = undefined | "external" | (() => Promise<string>);

/**
 * Shares the staged CEF runtime across devices in one Vite session.
 * @param root Vite project directory.
 * @param packageDirectory Installed Muon distribution.
 * @param options Development and desktop runtime settings.
 * @returns Frontend selected for the d shortcut.
 */
export const createAndroidDevTools = (
  root: string,
  packageDirectory: string,
  options: MuonVitePluginOptions,
): AndroidDevTools => {
  if (options.enableDebugger === false) return undefined;
  const mode = options.dev?.android?.devtools ?? "cef";
  if (mode === "external") return mode;
  if (mode !== "cef")
    throw new Error('Expected dev.android.devtools to be "cef" or "external".');

  return createAndroidToolRuntime(root, packageDirectory, options);
};

/**
 * Prepares the desktop runtime lazily for one or more Android tool windows.
 * @param root Project directory.
 * @param packageDirectory Installed package directory.
 * @param options CEF and Muon runtime settings.
 * @returns Memoized runtime preparation, independent of the CDP setting.
 */
export const createAndroidToolRuntime = (
  root: string,
  packageDirectory: string,
  options: MuonVitePluginOptions,
) => {
  const prepare = async () => {
    const target = getDefaultMuonPrepareTarget(process.platform, process.arch);
    const prepared = await runMuonPrepare({
      muonPath: resolveMuonRuntimePath({
        root,
        target,
        muonPath: options.muonPath,
        packageDirectory,
      }),
      cefPath:
        options.cefPath === undefined
          ? undefined
          : resolve(root, options.cefPath),
      // Keep the inspector independent of the project's desktop app and services.
      stageDir: join(root, ".muon/development/android/devtools", target),
      target,
      cacheDir: process.env.MUON_CACHE_DIR,
      nodeRuntimeRequirement: undefined,
      force: false,
      quiet: false,
      prepareExecutablePath: undefined,
      environment: process.env,
      cwd: root,
    });
    if (!prepared.stagePath)
      throw new Error("muon-builder did not return a staged runtime path.");
    return getMuonExecutablePath(prepared.stagePath, process.platform);
  };
  let pending: Promise<string> | undefined;
  return async () => {
    try {
      return await (pending ??= prepare());
    } catch (error) {
      pending = undefined;
      throw error;
    }
  };
};

/**
 * Opens the bundled inspector with its own profile and no application plugins.
 * @param executable Prepared desktop Muon executable.
 * @param endpoint Local WebView CDP socket.
 * @param warn Reports errors to the selected device's terminal.
 * @returns Window status and a shutdown hook for this WebView.
 */
export const openBundledDevTools = async (
  executable: string,
  endpoint: string,
  warn: (error: unknown) => void,
) => {
  const relay = await startAndroidDevToolsRelay(
    endpoint,
    "devtools://devtools",
    warn,
  );
  return await openAndroidToolWindow(
    executable,
    {
      browser: {
        startPage:
          "devtools://devtools/bundled/inspector.html?ws=" +
          relay.url.slice("ws://".length),
      },
      network: {
        allow: [
          "devtools://devtools/**",
          "devtools://theme/**",
          relay.url,
          "data:image/**",
        ],
        localAccess: {
          loopbackOrigins: [{ scheme: "devtools", domain: "devtools" }],
        },
      },
    },
    async () => relay.close(),
    warn,
  );
};

/**
 * Runs an isolated development tool with no application plugins or persistent profile.
 * @param executable Prepared desktop executable.
 * @param options Tool assets, start page and network policy.
 * @param release Releases the tool endpoint on exit or launch failure.
 * @param warn Nonfatal diagnostics.
 * @returns Window lifetime and shutdown hook.
 */
export const openAndroidToolWindow = async (
  executable: string,
  options: {
    browser: { startPage: string };
    network: object;
    asset?: { sourcePath: string };
  },
  release: () => Promise<void>,
  warn: (error: unknown) => void,
) => {
  let directory: string | undefined;
  const cleanup = async () => {
    try {
      await release();
    } catch (error) {
      warn(error);
    }
    if (directory)
      try {
        await rm(directory, { recursive: true, force: true, maxRetries: 3 });
      } catch (error) {
        warn(error);
      }
  };
  try {
    directory = await mkdtemp(join(tmpdir(), "muon-android-tool-"));
    const config = join(directory, "muon.json");
    await writeFile(
      config,
      JSON.stringify({
        ...options,
        browser: {
          ...options.browser,
          profilePath: join(directory, "profile"),
          titleBarType: "native",
        },
        plugin: { mode: "simple", pages: [], plugins: [] },
      }),
      { mode: 0o600 },
    );
    const child = spawn(executable, ["-c", config], {
      cwd: dirname(executable),
      stdio: "ignore",
    });
    await once(child, "spawn");
    let running = true;
    let stopping = false;
    child.on("error", warn);
    const closed = new Promise<void>((done) => {
      child.once("close", async (code, signal) => {
        running = false;
        if (!stopping && code !== 0)
          warn(new Error("CEF exited with " + (signal ?? code)));
        await cleanup();
        done();
      });
    });
    return {
      closed,
      get running() {
        return running;
      },
      close: async () => {
        if (running) {
          stopping = true;
          child.kill();
          const timeout = setTimeout(() => child.kill("SIGKILL"), 3000);
          timeout.unref();
          await closed;
          clearTimeout(timeout);
        } else {
          await closed;
        }
      },
    };
  } catch (error) {
    await cleanup();
    throw error;
  }
};
