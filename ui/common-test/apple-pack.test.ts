// muon - Multi-platform GUI application framework that uses CEF as its backend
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
