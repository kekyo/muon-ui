// muon - Multi-platform GUI application framework that uses CEF as its backend
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { expect, it } from "vitest";
import { resolveMuonServices } from "../common/service-config.ts";
import { createMuonCapabilityModuleResolver } from "../common/capability.ts";

it("authorizes only the SQLite capability requested by an iOS import", () => {
  const resolver = createMuonCapabilityModuleResolver("/app", {
    backend: "ios",
    imports: [{ sources: ["src/**"], allow: ["muon.sqlite.open"] }],
  });
  expect(resolver.resolveId("muon:sqlite", "/app/src/main.ts")).toBeDefined();
  expect(resolver.getRuntimePluginConfig().capabilities[0]!.allow).toEqual([
    "muon.sqlite.open",
  ]);
});

it.each([
  { databases: { "file:external": {} } },
  { databases: { "../external": {} } },
  { databases: { CON: {} } },
  { databases: { demo: {}, DEMO: {} } },
  { databases: { demo: { access: "read-write" } } },
  { databases: { demo: { pageAccess: "write" } } },
])(
  "rejects ambiguous or invalid database permissions even without services %j",
  async (sqlite) => {
    await expect(
      resolveMuonServices(undefined, ".", ["linux-amd64"], {
        root: ".",
        environment: {},
        sqlite,
      }),
    ).rejects.toThrow(/sqlite/);
  },
);

it("admits only registered exact service database names independently of pageAccess", async () => {
  const { resolveServiceIo } = await import("../common/service-io.ts");
  const names = new Set(["notes", "private"]);
  const io = { sqlite: { notes: "read", private: "read-write" } };
  expect(await resolveServiceIo(io, ".", undefined, "sync.io", names)).toEqual(
    io,
  );
  await expect(
    resolveServiceIo(
      { sqlite: { other: "read" } },
      ".",
      undefined,
      "sync.io",
      names,
    ),
  ).rejects.toThrow(/sqlite/);
});
