// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import {
  expandMuonAndroidFunctionAllows,
  getMuonAndroidBuiltinFunctionPaths,
} from "../../core/android/function-paths.js";
import { validateMuonAndroidConfig } from "../../core/android/renderer/android-config.js";
import type { MuonRuntimePluginConfig } from "../common/capability.js";
import { expandMuonServicePermissions } from "../common/capability.ts";
import { readMuonPluginAccessOptions } from "../common/plugin-access.js";
import type { MuonAndroidPluginAccess } from "./build.js";
import { resolveMuonNotificationConfig } from "../common/notification-config.js";

/**
 * Connects common plugin policies to Android library definitions.
 * @param config - Merged application configuration.
 * @param runtime - Vite-generated policy override, or undefined for a CLI build.
 * @param libraries - ABI-specific library definitions from Android settings.
 * @param catalogs - Verified producer catalogs, required for external validate plugins.
 * @param permissionTargets - Declared permission target identifiers.
 * @returns Package-owned exposure settings and native plugin inputs.
 */
export const resolveMuonAndroidPluginAccess = (
  config: Record<string, unknown>,
  runtime: MuonRuntimePluginConfig | undefined,
  libraries: unknown,
  catalogs: ReadonlyMap<string, readonly string[]>,
  permissionTargets: readonly string[],
) => {
  const builtinPaths = getMuonAndroidBuiltinFunctionPaths(
    resolveMuonNotificationConfig(config.notifications).enabled,
    permissionTargets,
  );
  const merged =
    runtime === undefined
      ? config
      : {
          ...config,
          plugin: {
            ...(config.plugin as object | undefined),
            ...runtime,
            // Runtime entries already contain the allowlist derived from imports.
            ...(runtime.mode === "validate"
              ? { mode: "simple", plugins: runtime.plugins ?? [] }
              : {}),
          },
        };
  const plugin = readMuonPluginAccessOptions(merged, "simple");
  if ((plugin.mode ?? "simple") !== "simple") {
    throw new Error(
      "Android plugin.mode validate requires Vite-generated capabilities from the application build.",
    );
  }
  validateMuonAndroidConfig(merged);
  const entries = plugin.plugins ?? [{ name: "internal", allow: builtinPaths }];
  const names = new Set<string>();
  for (const entry of entries) {
    if (entry.signature !== undefined || entry.salt !== undefined)
      throw new Error(
        "Android plugin signature/salt is unsupported; use ABI-specific SHA-256 metadata.",
      );
    if (names.has(entry.name))
      throw new Error(`Duplicate plugin.plugins name: ${entry.name}`);
    names.add(entry.name);
  }
  if (!Array.isArray(libraries))
    throw new Error("android.plugins must be an array.");
  const definitions = libraries.map((value: unknown) => {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      throw new Error("android.plugins entries must be objects.");
    }
    const definition = value as Record<string, unknown>;
    if (
      !entries.some(
        (entry) => entry.name !== "internal" && entry.name === definition.name,
      )
    ) {
      throw new Error(
        `android.plugins entry ${String(definition.name)} requires a matching plugin.plugins policy.`,
      );
    }
    return definition;
  });
  const plugins = entries
    .filter((entry) => entry.name !== "internal")
    .map((entry) => {
      const matches = definitions.filter(
        (definition) => definition.name === entry.name,
      );
      if (matches.length !== 1)
        throw new Error(
          `plugin.plugins entry ${entry.name} requires exactly one android.plugins library definition.`,
        );
      return {
        ...matches[0],
        name: entry.name,
        allow: catalogs.has(entry.name)
          ? expandMuonAndroidFunctionAllows(
              entry.allow ?? [],
              catalogs.get(entry.name)!,
            )
          : entry.allow,
        ...(catalogs.has(entry.name)
          ? {
              expectedFunctions: expandMuonAndroidFunctionAllows(
                entry.allow ?? [],
                catalogs.get(entry.name)!,
              ),
            }
          : {}),
        config: entry.config,
      };
    });
  const internal = entries.find((entry) => entry.name === "internal");
  const base = {
    enabled: plugin.pages === undefined || plugin.pages.length > 0,
    internalAllow: expandMuonAndroidFunctionAllows(
      expandMuonServicePermissions(internal?.allow ?? []),
      builtinPaths,
    ),
  };
  const ids = new Set<string>();
  const pluginAccess: MuonAndroidPluginAccess =
    runtime?.mode === "validate"
      ? {
          ...base,
          mode: "validate",
          capabilities: runtime.capabilities.map((entry) => {
            if (!entry.id || ids.has(entry.id))
              throw new Error(
                "Android capability ids must be nonempty and unique.",
              );
            ids.add(entry.id);
            return {
              id: entry.id,
              allow: expandMuonAndroidFunctionAllows(entry.allow, [
                ...builtinPaths,
                ...[...catalogs.values()].flat(),
              ]),
            };
          }),
        }
      : { ...base, mode: "simple" };
  return {
    pluginAccess,
    plugins,
  };
};
