// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import type { AppleTarget } from "../common/targets.ts";
import type { JsonObject } from "../common/build-config.ts";

const object = (value: unknown, label: string): JsonObject => {
  if (value === undefined) return {};
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid " + label);
  return value as JsonObject;
};

/** Validate distribution inputs before any signing or publication. */
export const applePackPlan = (
  config: JsonObject,
  targets: readonly AppleTarget[],
  types: readonly string[] | undefined,
  all: boolean,
) => {
  const skipped: string[] = [];
  const ready: AppleTarget[] = [];
  const format = (target: AppleTarget) => (target === "ios" ? "ipa" : "dmg");
  for (const type of types ?? []) {
    if (!targets.some((t) => format(t) === type))
      throw new Error("No Apple target for package type " + type);
  }
  for (const target of targets) {
    if (types && !types.includes(format(target))) continue;
    const platform = target === "ios" ? "ios" : "macos";
    const settings = object(config[platform], platform);
    const signing = object(settings.signing, platform + ".signing");
    const required = (key: string, pattern?: RegExp) => {
      const value = signing[key];
      if (value === undefined) return false;
      if (
        typeof value !== "string" ||
        !value.trim() ||
        /[\r\n\0]/.test(value) ||
        (pattern && !pattern.test(value))
      )
        throw new Error("Invalid " + platform + ".signing." + key);
      return true;
    };
    let missing: string | undefined;
    if (target === "ios") {
      const method = settings.exportMethod ?? "app-store-connect";
      if (
        ![
          "app-store-connect",
          "release-testing",
          "debugging",
          "enterprise",
        ].includes(String(method))
      )
        throw new Error("Invalid ios.exportMethod");
      if (!required("teamId", /^[A-Z0-9]{10}$/)) missing = "teamId";
      if (!required("style", /^(automatic|manual)$/)) missing ??= "style";
      if (signing.style === "manual" && !required("provisioningProfile"))
        missing ??= "provisioningProfile";
    } else {
      if (!required("identity", /^Developer ID Application: .+$/))
        missing = "identity";
      if (!required("notaryProfile")) missing ??= "notaryProfile";
    }
    if (missing) {
      const reason =
        target +
        " " +
        format(target) +
        " requires " +
        platform +
        ".signing." +
        missing;
      if (!all || types) throw new Error(reason);
      skipped.push(reason);
    } else ready.push(target);
  }
  return { skipped, ready };
};
