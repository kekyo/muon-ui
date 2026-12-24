// muon - Multi-platform GUI application framework that uses CEF as its backend
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { expect, it } from "vitest";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stageAppleServices } from "../apple/services.ts";
it("rejects unavailable service options and stages a bundled QuickJS service", async () => {
  const root = await mkdtemp(join(tmpdir(), "muon-services-"));
  try {
    const stage = (worker: object) =>
      stageAppleServices({ worker }, root, root, root, "ios", root, root, {});
    await expect(
      stage({ runtime: "node", entry: "worker.js" }),
    ).rejects.toThrow(/services.worker.*node/);
    await expect(
      stage({ runtime: "quickjs", autostart: true }),
    ).rejects.toThrow(/autostart/);
    await writeFile(
      join(root, "worker.js"),
      'export default {interface:{schemaVersion:1,methods:{processValue:{parameters:["int32"],returns:"int32",errors:[]}},events:{}},start:()=>({methods:{processValue:(_call,x)=>x+1}})};',
    );
    const result = await stage({ runtime: "quickjs", entry: "worker.js" });
    expect(result.registry).toBe("muon-services.json");
    expect(
      await readFile(join(root, "services/quickjs/worker.mjs"), "utf8"),
    ).toContain("processValue");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
