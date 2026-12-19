// muon - Multi-platform GUI application framework that uses CEF as its backend
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { join, resolve } from "node:path";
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

/**
 * Starts the Android application when Vite starts listening.
 * @param server Development server owning this session.
 * @param options Plugin configuration.
 * @param runtimePluginConfig Policy of the modules served by this Vite instance.
 * @param nativePluginAccess Android native artifacts resolved by Vite.
 * @returns Cleanup for server closure or restart.
 */
export const startAndroidDevelopment = async (
  server: ViteDevServer,
  options: MuonVitePluginOptions,
  runtimePluginConfig: MuonRuntimePluginConfig,
  nativePluginAccess: MuonResolvedPluginAccessOptions | undefined,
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
  );
  const device = await selectAndroidDevice(
    tools.sdkPath,
    root,
    options.dev?.android?.serial,
  );
  logger.info(`muon Android: ${device.model} (${device.serial})`);
  let closed = false;
  let pending: Promise<void> | undefined;
  const deploy = async () => {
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
        sourcePath: resolve(root, server.config.build.outDir),
        prefix: "main",
      },
      environment: process.env,
      progress: undefined,
      development: {
        directory,
        applicationId: options.dev?.android?.applicationId,
      },
    });
    if (closed) return;
    logger.info("muon installing " + result.applicationId);
    await device.adb("install", "-r", result.packagePath);
    if (closed) return;
    await device.adb(
      "shell",
      "am",
      "start",
      "-W",
      "-S",
      "-n",
      result.applicationId + "/dev.muon.runtime.MuonAppActivity",
    );
    logger.info("muon launched " + result.applicationId);
  };
  server.httpServer.once("listening", async () => {
    if (closed) return;
    try {
      pending = deploy();
      await pending;
    } catch (error) {
      if (!closed) logger.error("muon Android launch failed: " + String(error));
    }
  });
  return async () => {
    closed = true;
    await Promise.allSettled(pending ? [pending] : []);
  };
};
