// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import {
  buildMuonAndroidTarget,
  includeAndroidTarget,
  prepareMuonAndroidTarget,
} from "../android/target.js";

import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { availableAppleTargets } from "../apple/ios.ts";
import { buildAppleApps } from "../apple/build.ts";
import { isAppleTarget, type MuonDesktopTarget } from "./targets.js";

import type {
  InternalMuonBuildOptions,
  MuonBuildOptions,
  MuonDesktopBuildTargetResult,
  MuonBuildResult,
} from "./build-types.js";
import {
  resolvePackageDirectory,
  resolveBuildTargets,
  resolveAssetInput,
  readPackageJson,
  resolveAppName,
  readBuildConfig,
} from "./build-config.js";
import { buildDesktopMuonApp } from "../cef/build.js";
export type * from "./build-types.js";
export {
  getDefaultMuonBuildTarget,
  normalizeMuonBuildTarget,
} from "./build-config.js";
export { resolveMuonNodeServiceProjectsForBuildConfig } from "../cef/build.ts";

const buildAndroid = async (
  input: Parameters<typeof buildMuonAndroidTarget>[0],
  bundle: InternalMuonBuildOptions["androidBundle"],
) => {
  if (!bundle) return await buildMuonAndroidTarget(input);
  const directory = await mkdtemp(join(tmpdir(), "muon-android-assets-"));
  try {
    const { runtime, native } = await bundle(directory);
    const options = { ...input.options } as InternalMuonBuildOptions;
    delete options.runtimePluginConfig;
    delete options.nativePluginAccess;
    if (runtime) options.runtimePluginConfig = runtime;
    if (native) options.nativePluginAccess = native;
    return await buildMuonAndroidTarget({
      ...input,
      options,
      assets: { ...input.assets, sourcePath: directory },
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
};

/**
 * Builds desktop and/or Android applications for the requested targets.
 * @param options - Project, assets, selected targets and platform configuration.
 * @returns Per-target results discriminated by target.
 */
export function buildMuonApp(
  options: Omit<MuonBuildOptions, "targets" | "allTargets"> & {
    targets: readonly MuonDesktopTarget[];
    allTargets?: false;
  },
): Promise<
  Omit<MuonBuildResult, "targets"> & { targets: MuonDesktopBuildTargetResult[] }
>;

export function buildMuonApp(
  options?: MuonBuildOptions,
): Promise<MuonBuildResult>;

export async function buildMuonApp(
  options: MuonBuildOptions = {},
): Promise<MuonBuildResult> {
  const targets = resolveBuildTargets(options);
  const desktop = targets.filter(
    (target) => target !== "android" && !isAppleTarget(target),
  );
  if (targets.every(isAppleTarget)) {
    const eligible = await availableAppleTargets(
      targets,
      options.allTargets === true || !options.targets?.length,
    );
    if (eligible.length !== targets.length)
      return await buildAppleApps(options, eligible);
    const { iosBundle } = options as InternalMuonBuildOptions;
    if (targets.length === 1 || !targets.includes("ios") || !iosBundle)
      return await buildAppleApps(options, targets);
    const directory = await mkdtemp(join(tmpdir(), "muon-ios-assets-"));
    try {
      const { runtime, native } = await iosBundle(directory);
      const mobile = {
        ...options,
        assetSourcePath: directory,
      } as InternalMuonBuildOptions;
      delete mobile.runtimePluginConfig;
      delete mobile.nativePluginAccess;
      if (runtime) mobile.runtimePluginConfig = runtime;
      if (native) mobile.nativePluginAccess = native;
      const ios = await buildAppleApps(mobile, ["ios"]);
      const result = await buildAppleApps(
        options,
        targets.filter((t) => t !== "ios"),
      );
      result.targets.push(...ios.targets);
      return result;
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }
  if (desktop.length === 0 && options.includeCef)
    throw new Error("--include-cef requires a desktop target.");
  const buildDesktop = async () =>
    await buildDesktopMuonApp({
      ...options,
      targets: desktop,
      allTargets: false,
    });
  if (!targets.includes("android")) return await buildDesktop();
  const root = resolve(options.root ?? process.cwd());
  const buildConfig = await readBuildConfig(root, options.configPath);
  const internal = options as InternalMuonBuildOptions;
  const environment = internal.environment ?? process.env;
  if (
    !(await includeAndroidTarget({
      root,
      config: buildConfig.config,
      configDirectory: buildConfig.directory,
      android: options.android,
      environment,
      hasDesktop: desktop.length > 0,
      optionalSigning: false,
      progress: internal.progress,
    }))
  )
    return await buildDesktop();
  const packageJson = await readPackageJson(root);
  const android = await buildAndroid(
    {
      root,
      packageDirectory: resolvePackageDirectory(options.packageDirectory),
      packageJson,
      config: buildConfig.config,
      configDirectory: buildConfig.directory,
      options,
      assets: resolveAssetInput(
        root,
        options.assetSourcePath,
        options.assetPrefix,
        buildConfig,
      ),
      environment,
      progress: internal.progress,
    },
    desktop.length ? internal.androidBundle : undefined,
  );
  const result: MuonBuildResult =
    desktop.length === 0
      ? {
          root,
          appName: resolveAppName(packageJson, options.appName),
          appId: android.applicationId,
          targets: [],
        }
      : await buildDesktop();
  result.targets.push(android);
  return result;
}

/**
 * Validates and prepares the installed Android toolchain for a project.
 * @param options - Project and optional Android SDK override.
 * @returns Validated SDK/JDK paths and the packaged version requirements.
 */
export const prepareMuonAndroid = async (options: MuonBuildOptions = {}) => {
  const root = resolve(options.root ?? process.cwd());
  const config = await readBuildConfig(root, options.configPath);
  return await prepareMuonAndroidTarget(
    root,
    resolvePackageDirectory(options.packageDirectory),
    config.config,
    config.directory,
    options.android,
    (options as InternalMuonBuildOptions).environment ?? process.env,
    true,
  );
};
