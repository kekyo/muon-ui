// muon - Multi-platform GUI application framework that uses CEF as its backend
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { expect, it } from "vitest";
import { createMuonCapabilityModuleResolver } from "../common/capability.ts";

it("rejects build policies that select the removed accelerometer operation", () => {
  expect(() =>
    createMuonCapabilityModuleResolver("/app", {
      backend: "android",
      imports: [
        { sources: ["src/**"], allow: ["muon.android.accelerometer.getState"] },
      ],
    }),
  ).toThrow(/unavailable for Android/);
});
