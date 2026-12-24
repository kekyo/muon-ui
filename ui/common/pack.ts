// muon - Multi-platform GUI application framework that uses CEF as its backend
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { resolve } from "node:path";

import {
  loadMuonBuildSequenceProject,
  muonBuildSequenceSuppressViteBuildEnvironmentKey,
  resolveMuonViteBuildOptions,
} from "./build-sequence.js";

import { isAppleTarget, selectHostTargets } from "./targets.js";
import { applePackPlan } from "../apple/pack.ts";
import {
  readBuildConfig,
  resolveAppName,
  resolveAppId,
  resolveBuildTargets,
} from "./build-config.ts";

import type { MuonPackOptions, MuonPackResult } from "./pack-types.js";
import {
  readPackageJson,
  resolveMetadata,
  type MuonPackProject,
} from "./pack-metadata.ts";
import {
  desktopPackPlan,
  normalizePackTargetSelectors,
  packDesktopMuonApp,
} from "../cef/pack.js";
import { packAndroidMuonApp } from "../android/pack.js";
import { includeAndroidTarget } from "../android/target.ts";
export type * from "./pack-types.js";

export const muonPackSuppressViteBuildEnvironmentKey =
  muonBuildSequenceSuppressViteBuildEnvironmentKey;

/**
 * Builds redistributable desktop packages and/or a verified, signed Android APK.
 * @param options - Target, artifact, project and signing options.
 * @returns Built distributions and the package files to distribute.
 */
export const packMuonApp = async (
  options: MuonPackOptions,
): Promise<MuonPackResult> => {
  const cwd = resolve(options.root ?? process.cwd());
  const viteTargets =
    options.allTargets === true
      ? selectHostTargets(undefined, true)
      : options.targets?.flatMap((selector) =>
          selector
            .split(",")
            .map((target) => target.trim().toLowerCase())
            .filter((target) => target.length > 0)
            .flatMap((target) =>
              target === "macos"
                ? ["macos-" + (process.arch === "arm64" ? "arm64" : "amd64")]
                : target === "android" || isAppleTarget(target)
                  ? [target]
                  : normalizePackTargetSelectors([target]),
            ),
        );
  if (viteTargets?.length) selectHostTargets(viteTargets, false);
  const buildProject = await loadMuonBuildSequenceProject(cwd, viteTargets);
  const packageJson = await readPackageJson(buildProject.root);
  const project: MuonPackProject = {
    ...buildProject,
    packageJson,
    metadata: resolveMetadata(packageJson, options),
  };
  const plugin = resolveMuonViteBuildOptions(project.pluginOptions);
  const selection =
    options.allTargets !== undefined || viteTargets?.length
      ? {
          ...(viteTargets ? { targets: viteTargets } : {}),
          ...(options.allTargets === undefined
            ? {}
            : { allTargets: options.allTargets }),
        }
      : plugin;
  const targets = resolveBuildTargets(selection);
  const types = options.types
    ?.flatMap((type) => type.split(","))
    .map((type) => type.trim().toLowerCase())
    .filter(Boolean);
  if (types?.length === 0)
    throw new Error("Specify at least one package type with --type.");
  if (types?.includes("apk") && !targets.includes("android"))
    throw new Error("APK packaging requires an Android target.");
  const desktop = targets.filter(
    (target) => target !== "android" && !isAppleTarget(target),
  );
  if (targets.every(isAppleTarget)) {
    const { config } = await readBuildConfig(
      project.root,
      options.configPath ?? plugin.configPath,
    );
    const selectionPlan = applePackPlan(
      config,
      targets,
      types,
      options.allTargets === true || !options.targets?.length,
    );
    for (const reason of selectionPlan.skipped)
      console.warn("Skipping " + reason);
    if (selectionPlan.ready.length)
      throw new Error(
        "Apple distribution signing and export require a release environment. Use build for local applications.",
      );
    const build = {
      root: project.root,
      appName: resolveAppName(packageJson, options.appName),
      appId: resolveAppId(packageJson, options.appId),
      targets: [],
    };
    return {
      ...build,
      packageName: project.metadata.packageName,
      version: project.metadata.version,
      build,
      artifacts: [],
    };
  }
  const formats = types?.filter((type) => type !== "apk");
  if (desktop.length === 0 && formats?.length)
    throw new Error("Android supports --type apk only.");
  const plan = formats?.length === 0 ? [] : desktopPackPlan(formats, desktop);
  let apk: MuonPackResult | undefined;
  if (targets.includes("android") && (!types || types.includes("apk"))) {
    const config = await readBuildConfig(
      project.root,
      options.configPath ?? plugin.configPath,
    );
    if (
      await includeAndroidTarget({
        root: project.root,
        config: config.config,
        configDirectory: config.directory,
        android: { ...plugin.android, ...options.android },
        environment: options.environment ?? process.env,
        hasDesktop: plan.length > 0,
        progress: undefined,
        optionalSigning:
          !types &&
          (selection.allTargets === true || !selection.targets?.length),
      })
    ) {
      // Complete the APK before generating the desktop bundle in Vite's output directory.
      apk = await packAndroidMuonApp(options, project);
    }
  }
  if (plan.length === 0) {
    if (apk) return apk;
    throw new Error("No valid muon pack target and type combinations.");
  }
  const result = await packDesktopMuonApp(options, project, plan);
  if (!apk) return result;
  const combined = [...result.targets, ...apk.targets];
  return {
    ...result,
    build: { ...result.build, targets: combined },
    targets: combined,
    artifacts: [...result.artifacts, ...apk.artifacts],
  };
};
