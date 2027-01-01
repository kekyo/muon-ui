// muon - A multi-platform framework for building native applications with web technologies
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
      stageAppleServices(
        { worker },
        root,
        root,
        root,
        "ios",
        root,
        root,
        {},
        undefined,
      );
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

it.each(["macos-arm64", "macos-amd64", "ios"] as const)(
  "validates SQLite declarations with and without services on %s",
  async (target) => {
    const root = await mkdtemp(join(tmpdir(), "muon-sqlite-"));
    const stage = (input: unknown, sqlite: unknown) =>
      stageAppleServices(
        input,
        root,
        root,
        root,
        target,
        root,
        root,
        {},
        sqlite,
      );
    try {
      await expect(
        stage(undefined, { databases: { "../notes": {} } }),
      ).rejects.toThrow(/sqlite/);
      await writeFile(join(root, "worker.js"), "export default {};");
      const io = { sqlite: { notes: "read", sync: "read-write" } };
      const services = {
        worker: { runtime: "quickjs", entry: "worker.js", io },
      };
      const notes = { pageAccess: "read-write" };
      await expect(stage(services, { databases: { notes } })).rejects.toThrow(
        /unknown database sync/,
      );
      const result = await stage(services, { databases: { notes, sync: {} } });
      const registry = JSON.parse(
        await readFile(join(root, result.registry!), "utf8"),
      );
      expect(registry.services.worker.io).toEqual(io);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);
