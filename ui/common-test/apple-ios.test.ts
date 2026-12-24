// muon - Multi-platform GUI application framework that uses CEF as its backend
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { expect, test } from "vitest";
import { iosProject, selectSimulator, validateNetwork } from "../apple/ios.ts";
import { appleMetadata } from "../apple/config.ts";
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
  expect(project).toContain("CoreGraphics");
  expect(project).not.toContain("-lc++");
  expect(project).not.toContain("{{");
});
