// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import {
  getDefaultMuonTarget,
  allMuonTargets,
  type MuonDesktopTarget,
} from "../cef/targets.js";
export * from "../cef/targets.js";

/** Apple platforms supported by the native Xcode build. */
export type AppleTarget = "macos-arm64" | "macos-amd64" | "ios";
/** Public build target. Android participates in all-target builds when the SDK is installed. */
export type MuonTarget = MuonDesktopTarget | AppleTarget | "android";

/**
 * Normalizes a user supplied public muon target.
 *
 * @param target Target value supplied by the user.
 * @param label Error label used in diagnostics.
 * @returns Public muon target.
 */
export const normalizeMuonTarget = (
  target: string,
  label = "muon target",
): MuonTarget => {
  const normalized = target.trim().toLowerCase();
  if (
    isAppleTarget(normalized) ||
    normalized === "android" ||
    allMuonTargets.includes(normalized as MuonDesktopTarget)
  ) {
    return normalized as MuonTarget;
  }
  throw new Error(`Unsupported ${label}: ${target}`);
};

/** Identifies targets built from the Apple runtime package. */
export const isAppleTarget = (name: string): name is AppleTarget =>
  name === "ios" || name === "macos-arm64" || name === "macos-amd64";

/** Resolves the native SDK slice. A device is never a simulator, even on arm64 hosts. */
export const appleDestination = (
  target: AppleTarget,
  arch: NodeJS.Architecture,
  device: boolean,
) => {
  if (target !== "ios") return target;
  if (device) return "ios-arm64";
  if (arch === "arm64") return "ios-simulator-arm64";
  if (arch === "x64") return "ios-simulator-amd64";
  throw new Error(`Unsupported Simulator CPU: ${arch}`);
};

/** Resolve host eligibility before discovering SDKs or loading plugin catalogs. */
export const selectHostTargets = (
  targets: readonly string[] | undefined,
  all: boolean | undefined,
  platform = process.platform,
  arch = process.arch,
): MuonTarget[] => {
  const mac = platform === "darwin";
  const android = platform === "linux" && arch === "x64";
  if (all !== true && targets?.length) {
    const selected = [
      ...new Set(
        targets
          .flatMap((t) => t.split(","))
          .map((target) => normalizeMuonTarget(target, "muon build target")),
      ),
    ];
    for (const target of selected) {
      if (isAppleTarget(target) && !mac)
        throw new Error(`${target} requires a macOS host with Xcode.`);
      if (target === "android" && !android)
        throw new Error("Android builds currently support Linux x64 hosts.");
      if (mac && !isAppleTarget(target))
        throw new Error(`Unsupported build host macOS for ${target}`);
    }
    return selected;
  }
  if (mac) {
    if (arch !== "arm64" && arch !== "x64")
      throw new Error(`Unsupported macOS CPU: ${arch}`);
    return all === false
      ? [arch === "arm64" ? "macos-arm64" : "macos-amd64"]
      : ["macos-arm64", "macos-amd64", "ios"];
  }
  return all === false
    ? [getDefaultMuonTarget(platform, arch)]
    : [...allMuonTargets, ...(android ? ["android" as const] : [])];
};
