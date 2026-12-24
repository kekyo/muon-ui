// muon - Multi-platform GUI application framework that uses CEF as its backend
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { expect, it } from "vitest";
import {
  selectHostTargets,
  appleDestination,
  normalizeMuonTarget,
} from "../common/targets.ts";
import { resolveBuildTargets } from "../common/build-config.ts";

it("distinguishes the host CPU from a target and the device SDK", () => {
  expect(appleDestination("ios", "arm64", false)).toBe("ios-simulator-arm64");
  expect(appleDestination("ios", "arm64", true)).toBe("ios-arm64");
  expect(appleDestination("ios", "x64", false)).toBe("ios-simulator-amd64");
  expect(appleDestination("macos-amd64", "arm64", false)).toBe("macos-amd64");
  expect(normalizeMuonTarget(" IOS ")).toBe("ios");
});
it("selects eligible hosts before SDK discovery or bundling", () => {
  expect(selectHostTargets(undefined, false, "darwin", "x64")).toEqual([
    "macos-amd64",
  ]);
  expect(selectHostTargets(undefined, true, "darwin", "arm64")).toEqual([
    "macos-arm64",
    "macos-amd64",
    "ios",
  ]);
  expect(selectHostTargets(undefined, true, "linux", "x64")).toContain(
    "android",
  );
  expect(selectHostTargets(undefined, true, "win32", "x64")).not.toContain(
    "android",
  );
  expect(() =>
    selectHostTargets(["android"], false, "darwin", "arm64"),
  ).toThrow(/Linux x64/);
  expect(() => selectHostTargets(["ios"], false, "linux", "x64")).toThrow(
    /macOS/,
  );
  expect(() => resolveBuildTargets({ targets: ["macos-amd64"] })).toThrow(
    /macOS/,
  );
});
