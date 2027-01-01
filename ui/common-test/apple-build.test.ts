// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { test, expect } from "vitest";
import { appleMetadata, appPlist, packagedAssets } from "../apple/config.ts";
import { verifyFramework, helperNames } from "../apple/mac.ts";
import { mkdtemp, writeFile, mkdir, symlink, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
test("keeps Apple identity and build numbers separate", async () => {
  expect(() => appleMetadata("invalid_name", {}, {})).toThrow(/bundleId/);
  expect(() => appleMetadata("example", { buildNumber: 0 }, {})).toThrow(
    /buildNumber/,
  );
  const meta = appleMetadata(
    "example",
    { bundleId: "com.example.notes", buildNumber: 5 },
    { version: "1.2.3-beta.2" },
  );
  expect(await appPlist("Notes & Tips", meta, false)).toContain(
    "Notes &amp; Tips",
  );
  expect(meta.version).toBe("1.2.3");
  expect(helperNames("Note")).toContain("Note Helper (Renderer)");
  expect(packagedAssets("main/sample/")).toBe("main/sample");
  expect(() => packagedAssets("../escape")).toThrow();
});
test("follows framework links only inside the verified bundle", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "muon-cef-"));
  try {
    await mkdir(join(tmp, "Versions"));
    await writeFile(join(tmp, "Versions/lib"), "x");
    await symlink("Versions/lib", join(tmp, "Chromium Embedded Framework"));
    await verifyFramework(tmp);
    await symlink("..", join(tmp, "escape"));
    await expect(verifyFramework(tmp)).rejects.toThrow(/outside/);
  } finally {
    await rm(tmp, { force: true, recursive: true });
  }
});

test("signs nested CEF libraries before their enclosing framework", async () => {
  const { signFramework } = await import("../apple/mac.ts");
  const root = await mkdtemp(join(tmpdir(), "muon-cef-sign-"));
  try {
    await mkdir(join(root, "Libraries"));
    const libraries = ["libEGL.dylib", "libGLESv2.dylib"].map((name) =>
      join(root, "Libraries", name),
    );
    for (const file of [...libraries, join(root, "Libraries/vk.json")])
      await writeFile(file, "fixture");
    const signed: string[] = [];
    await signFramework(root, async (file: string) => {
      signed.push(file);
    });
    expect(signed).toEqual([...libraries, root]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("isolates the Mac development profile and respects an explicit profile", async () => {
  const { macDevelopmentBrowser } = await import("../apple/mac.ts");
  expect(macDevelopmentBrowser("/dev", {})).toEqual({
    profilePath: "/dev/profile",
  });
  expect(macDevelopmentBrowser("/dev", { profilePath: "/custom" })).toEqual({
    profilePath: "/custom",
  });
});

test("only opts isolated CI launches into Chromium's mock keychain", async () => {
  const { macLaunchArguments } = await import("../apple/mac.ts");
  expect(macLaunchArguments({})).toEqual([]);
  expect(macLaunchArguments({ GITHUB_ACTIONS: "true" })).toEqual([]);
  expect(macLaunchArguments({ MUON_TEST_MAC_MOCK_KEYCHAIN: "1" })).toEqual([]);
  expect(
    macLaunchArguments({
      GITHUB_ACTIONS: "true",
      MUON_TEST_MAC_MOCK_KEYCHAIN: "1",
    }),
  ).toEqual(["--use-mock-keychain"]);
});
