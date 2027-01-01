// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { expect, test } from "vitest";
import {
  iosProject,
  selectSimulator,
  simulatorDestination,
  validateNetwork,
  matchesInstallation,
} from "../apple/ios.ts";
import { appleMetadata } from "../apple/config.ts";
test("targets the native Simulator CPU and rejects unsupported hosts", () => {
  expect(simulatorDestination("a", "arm64")).toEqual([
    "-destination",
    "platform=iOS Simulator,arch=arm64,id=a",
    "ARCHS=arm64",
  ]);
  expect(simulatorDestination("b", "x64")).toEqual([
    "-destination",
    "platform=iOS Simulator,arch=x86_64,id=b",
    "ARCHS=x86_64",
  ]);
  expect(() => simulatorDestination("b", "ia32")).toThrow(/CPU/);
});
test("reuses only the matching app still installed on the selected device", async () => {
  const read = async (path: string) =>
    path === "/app/MuonResources/development.sha256" ? "active" : undefined;
  expect(await matchesInstallation("/app", "active", read)).toBe(true);
  expect(await matchesInstallation("/app", "changed", read)).toBe(false);
  expect(await matchesInstallation("/other", "active", read)).toBe(false);
});
test("prefers the remembered device, then a booted iPhone", () => {
  const devices = {
    "com.apple.CoreSimulator.SimRuntime.iOS-26-0": [
      { udid: "a", state: "Shutdown", name: "iPhone 16", isAvailable: true },
      { udid: "b", state: "Booted", name: "iPhone 16 Pro", isAvailable: true },
    ],
  };
  expect(selectSimulator(devices, "a").udid).toBe("a");
  expect(selectSimulator(devices, "missing").udid).toBe("b");
  expect(() => selectSimulator({}, undefined)).toThrow(/Simulator/);
});
test("rejects policies WKWebView cannot enforce", () => {
  expect(() => validateNetwork({ allow: ["https://**"] })).toThrow(
    /network.allow/,
  );
  expect(() => validateNetwork({ localAccess: {} })).toThrow(/localAccess/);
});
test("produces a Simulator application target with local frameworks and resources", async () => {
  const project = await iosProject(
    appleMetadata(
      "com.example.notes",
      { buildNumber: 18 },
      { version: "3.2.1" },
    ),
    "15.0",
  );
  expect(project).toContain("PRODUCT_BUNDLE_IDENTIFIER = com.example.notes;");
  expect(project).toContain("CURRENT_PROJECT_VERSION = 18;");
  expect(project).toContain("MuonRuntime.xcframework");
  expect(project).toContain("path = MuonResources;");
  expect(project).not.toContain("path = Resources;");
  expect(project).toContain("CoreGraphics");
  expect(project).not.toContain("-lc++");
  expect(project).not.toContain("{{");
});

test("excludes a missing Simulator only in an implicit all-target build", async () => {
  const { availableAppleTargets } = await import("../apple/ios.ts");
  const warn = (reason: string) => reasons.push(reason);
  const reasons: string[] = [];
  const missing = async () => {
    throw new Error("No iPhone SDK");
  };
  await expect(
    availableAppleTargets(["macos-arm64", "ios"], true, missing, warn),
  ).resolves.toEqual(["macos-arm64"]);
  expect(reasons[0]).toMatch(/Skipping ios.*No iPhone SDK/);
  await expect(
    availableAppleTargets(["ios"], false, missing, warn),
  ).rejects.toThrow(/No iPhone SDK/);
});
