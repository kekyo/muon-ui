// muon - Multi-platform GUI application framework that uses CEF as its backend
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { loadViteMuonOptions } from "../cef/dev.ts";
import {
  readBuildConfig,
  readPackageJson,
  resolvePackageDirectory,
} from "../common/build-config.ts";
import type { MuonVitePluginOptions } from "../common/vite.ts";
import { createAndroidToolRuntime } from "./development-devtools.ts";
import { selectAndroidDevices } from "./devices.ts";
import { openAndroidFiles } from "./file-window.ts";
import {
  androidSettings,
  androidDeviceRequirements,
  resolveAndroidApplicationId,
} from "./target.ts";
import { sdkDirectory, type MuonAndroidToolchain } from "./toolchain.ts";

interface Options {
  target: string;
  appId: string | undefined;
  muonAvd: string | undefined;
  muonSelectDevice: boolean | undefined;
}

/**
 * Resolves the standalone command from the same project and device settings as development.
 * @param project Development configuration loaded without starting Vite.
 * @param options Explicit CLI overrides.
 * @returns File window settings and the input to the existing device selector.
 */
export const resolveFileLaunch = async (
  project: { root: string; pluginOptions: MuonVitePluginOptions | undefined },
  options: Options,
) => {
  if (options.target !== "android")
    throw new Error("Expected --target android.");
  if (
    options.muonAvd !== undefined &&
    (!options.muonAvd.trim() || options.muonSelectDevice)
  )
    throw new Error(
      "Specify either --muon-avd <name> or --muon-select-device.",
    );
  const { root, pluginOptions = {} } = project;
  const build =
    typeof pluginOptions.build === "object" ? pluginOptions.build : {};
  const { config, directory } = await readBuildConfig(root, build.configPath);
  const packageDirectory = resolvePackageDirectory(build.packageDirectory);
  const settings = androidSettings(root, config, directory, build.android);
  const sdkPath = await sdkDirectory(settings.sdkPath, process.env);
  if (!sdkPath)
    throw new Error(
      "Android SDK not found. Set ANDROID_HOME or android.sdkPath.",
    );
  const toolchain = JSON.parse(
    await readFile(join(packageDirectory, "android/toolchain.json"), "utf8"),
  ) as MuonAndroidToolchain;
  const { abis, minSdk } = androidDeviceRequirements(settings.merged);
  const dev = pluginOptions.dev?.android;
  const override = options.muonAvd !== undefined || options.muonSelectDevice;
  const applicationId =
    options.appId ??
    resolveAndroidApplicationId(await readPackageJson(root), config, build, {
      applicationId: dev?.applicationId,
    });
  return {
    root,
    packageDirectory,
    applicationId,
    runtime: createAndroidToolRuntime(root, packageDirectory, pluginOptions),
    selection: {
      sdkPath,
      root,
      serial: override ? undefined : dev?.serial,
      avd: override ? options.muonAvd : dev?.avd,
      selectDevice: options.muonSelectDevice ?? false,
      minSdk: minSdk ?? toolchain.minSdk,
      targetSdk: toolchain.targetSdk,
      abis,
      info: console.info,
    },
  };
};

/**
 * Opens one standalone window per device until the last window closes.
 * @param options Parsed muon files options.
 * @returns Completion of window and transfer cleanup.
 */
export const runFilesCommand = async (options: Options) => {
  const project = await loadViteMuonOptions(process.cwd());
  const launch = await resolveFileLaunch(project, options);
  const devices = await selectAndroidDevices(launch.selection);
  const windows: Awaited<ReturnType<typeof openAndroidFiles>>[] = [];
  let closing = false;
  const close = async () => {
    closing = true;
    await Promise.all(windows.map(async (w) => await w.close()));
  };
  process.once("SIGINT", close);
  process.once("SIGTERM", close);
  try {
    for (const device of devices) {
      if (closing) break;
      console.info(
        `muon Android Files: ${device.model} (${device.serial}) — ${launch.applicationId}`,
      );
      const window = await openAndroidFiles({
        ...launch,
        device,
        onAction: undefined,
        warn: console.warn,
      });
      windows.push(window);
      if (closing) await window.close();
    }
    await Promise.all(windows.map((w) => w.closed));
  } finally {
    process.off("SIGINT", close);
    process.off("SIGTERM", close);
    await close();
  }
};
