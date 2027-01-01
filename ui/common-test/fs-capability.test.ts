// muon - Multi-platform GUI application framework that uses CEF as its backend
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { afterEach, expect, it, vi } from "vitest";
import { createMuonCapabilityModuleResolver } from "../common/capability.ts";

afterEach(() => vi.unstubAllGlobals());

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
