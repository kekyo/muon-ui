// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { afterEach, expect, it, vi } from "vitest";
import { createMuonCapabilityModuleResolver } from "../common/capability.ts";

afterEach(() => vi.unstubAllGlobals());

it("exposes only permitted launcher functions and preserves native argument types", async () => {
  const state = { phase: "ready", mode: "manual", currentVersion: "147" };
  const call = vi.fn(async (_id: string, path: string, args: string[]) => {
    if (path.endsWith(".scheduleCefUpdate")) return "false";
    if (path.endsWith(".watchCefUpdate")) {
      if (args[0] === "open")
        return JSON.stringify({ id: "1", revision: 1, state });
      if (args[0] === "close 1") return "null";
      return new Promise<string>(() => {});
    }
    return JSON.stringify(state);
  });
  vi.stubGlobal("__muon_plugin_call", call);
  const resolver = createMuonCapabilityModuleResolver("/app", {
    backend: "cef",
    imports: [
      {
        sources: ["main.ts"],
        allow: [
          "muon.launcher.getCefUpdateState",
          "muon.launcher.watchCefUpdate",
          "muon.launcher.scheduleCefUpdate",
          "muon.launcher.setSettings",
        ],
      },
    ],
  });
  const id = resolver.resolveId("muon:launcher", "/app/main.ts")!.id;
  const api = await import(
    "data:text/javascript," + encodeURIComponent(resolver.load(id)!)
  );
  expect(api.prepareCefUpdate).toBeUndefined();
  expect(await api.getCefUpdateState()).toEqual(state);
  expect(await api.scheduleCefUpdate("id")).toBe(false);
  await expect(api.scheduleCefUpdate("")).rejects.toThrow();
  await api.setSettings({ cefUpdateMode: "manual" });
  expect(call.mock.calls.at(-1)![2]).toEqual([
    '{"cefUpdateMode":"manual"}',
    "",
  ]);
  const listener = vi.fn();
  const subscription = await api.watchCefUpdate(listener);
  expect(listener).toHaveBeenCalledWith(state);
  await subscription.close();
  await subscription.close();
  expect(
    call.mock.calls.filter(([, , args]) => args[0] === "close 1"),
  ).toHaveLength(1);
});
