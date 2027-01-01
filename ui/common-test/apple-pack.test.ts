// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { expect, it } from "vitest";
import { applePackPlan } from "../apple/pack.ts";
it("reports skipped formats and rejects explicit distribution targets with no credentials", () => {
  const plan = applePackPlan({}, ["macos-arm64", "ios"], undefined, true);
  expect(plan.skipped.join(" ")).toMatch(/identity.*teamId/);
  expect(() => applePackPlan({}, ["ios"], ["ipa"], true)).toThrow(/teamId/);
  expect(() => applePackPlan({}, ["macos-amd64"], ["dmg"], false)).toThrow(
    /identity/,
  );
  expect(() => applePackPlan({}, ["ios"], ["dmg"], false)).toThrow(/target/);
});
it("validates signing and export options before invoking the native toolchain", () => {
  const macos = {
    signing: {
      identity: "Developer ID Application: Example",
      notaryProfile: "notary",
    },
  };
  const ios = {
    signing: { teamId: "ABCDEFGHIJ", style: "automatic" },
    exportMethod: "app-store-connect",
  };
  expect(
    applePackPlan({ macos, ios }, ["macos-amd64", "ios"], undefined, true)
      .ready,
  ).toHaveLength(2);
  expect(() =>
    applePackPlan(
      { ios: { ...ios, exportMethod: "broken" } },
      ["ios"],
      ["ipa"],
      false,
    ),
  ).toThrow(/exportMethod/);
  expect(() =>
    applePackPlan(
      { ios: { signing: { teamId: "bad" } } },
      ["ios"],
      undefined,
      true,
    ),
  ).toThrow(/teamId/);
});

it("fails when --all has skipped every Apple format and reports each missing input", async () => {
  const { packMuonApp } = await import("../common/pack.ts");
  const { mkdtemp, rm, writeFile } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { vi } = await import("vitest");
  const dir = await mkdtemp(join(tmpdir(), "muon-apple-pack-"));
  const targetModule = await import("../common/targets.ts");
  const select = targetModule.selectHostTargets;
  const host = vi
    .spyOn(targetModule, "selectHostTargets")
    .mockImplementation((targets, all) =>
      select(targets, all, "darwin", "arm64"),
    );
  const warnings = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    await writeFile(
      join(dir, "package.json"),
      JSON.stringify({ name: "sample", version: "1.0.0" }),
    );
    await writeFile(join(dir, "muon.json"), "{}");
    await expect(packMuonApp({ root: dir, allTargets: true })).rejects.toThrow(
      /No valid muon pack/,
    );
    expect(warnings.mock.calls.flat().join(" ")).toMatch(/identity.*teamId/);
  } finally {
    host.mockRestore();
    warnings.mockRestore();
    await rm(dir, { recursive: true, force: true });
  }
});
