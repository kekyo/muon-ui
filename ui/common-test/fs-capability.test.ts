// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { afterEach, expect, it, vi } from "vitest";
import { createMuonCapabilityModuleResolver } from "../common/capability.ts";

afterEach(() => vi.unstubAllGlobals());

it("checks the page policy before subscribing to drops in validate mode", async () => {
  const resolver = createMuonCapabilityModuleResolver("/app", {
    backend: "cef",
    imports: [{ sources: ["src/**"], allow: ["muon.browser.watchFileDrops"] }],
  });
  const id = resolver.resolveId("muon:browser", "/app/src/main.ts")!.id;
  const check = vi.fn(async () => {
    throw new Error("Not permitted");
  });
  vi.stubGlobal("__muon_plugin_call", check);
  const api = await import(
    "data:text/javascript," + encodeURIComponent(resolver.load(id)!)
  );
  await expect(api.watchFileDrops(() => {})).rejects.toThrow("Not permitted");
  expect(check).toHaveBeenCalledWith(
    expect.any(String),
    "muon.browser.watchFileDrops",
    [],
  );
});

it("binds document grants to allowed virtual module methods", async () => {
  const resolver = createMuonCapabilityModuleResolver("/app", {
    backend: "cef",
    imports: [
      {
        sources: ["src/**"],
        allow: [
          "muon.documents.open",
          "muon.documents.read",
          "muon.documents.release",
        ],
      },
    ],
  });
  const id = resolver.resolveId("muon:documents", "/app/src/main.ts")!.id;
  vi.stubGlobal(
    "__muon_plugin_call",
    vi.fn(
      async () =>
        '[{"id":"1","name":"source","size":"8","readable":true,"writable":true,"directory":false,"mimeType":null}]',
    ),
  );
  const api = await import(
    "data:text/javascript," + encodeURIComponent(resolver.load(id)!)
  );
  expect(Object.keys(api)).toEqual(["open"]);
  const file = await api.open();
  expect(file.size).toBe(8n);
  expect(file.writable).toBe(false);
  await file.release();
});

it("exposes only authorized CEF filesystem operations and preserves copy byte counts", async () => {
  const resolver = createMuonCapabilityModuleResolver("/app", {
    backend: "cef",
    imports: [
      { sources: ["src/**"], allow: ["muon.fs.copyFile", "muon.fs.getSpace"] },
    ],
  });
  const id = resolver.resolveId("muon:fs", "/app/src/main.ts")!.id;
  const call = vi.fn(async (_id: string, path: string, args: unknown[]) => {
    if (path === "muon.fs.getSpace") return '{"total":null,"available":"0"}';
    expect(args[2]).toBe('{"overwrite":false}');
    (args[3] as (data: string) => void)(
      '{"transferred":"9007199254740993","total":null}',
    );
  });
  vi.stubGlobal("__muon_plugin_call", call);
  const fs = await import(
    "data:text/javascript," + encodeURIComponent(resolver.load(id)!)
  );
  expect(Object.keys(fs).sort()).toEqual(["copyFile", "getSpace"]);
  expect(await fs.getSpace("/dir")).toEqual({ total: null, available: 0n });
  const onProgress = vi.fn();
  await fs.copyFile("a", "b", { overwrite: false, onProgress });
  expect(onProgress).toHaveBeenCalledWith({
    transferred: 9007199254740993n,
    total: null,
  });
  const controller = new AbortController();
  controller.abort();
  await expect(
    fs.copyFile("a", "b", { signal: controller.signal }),
  ).rejects.toMatchObject({ name: "AbortError" });
  expect(call).toHaveBeenCalledTimes(2);
});
