// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { expect, it } from "vitest";
import { installMuonWebViewCapabilityBridge } from "../../core/android/renderer/webview-rpc.ts";
import { createIosClient } from "../../core/apple/ios/transport.mts";
import type { MuonSqliteApi } from "../../sdk/src/sqlite.ts";
import { resolveMuonServices } from "../common/service-config.ts";
import { createMuonCapabilityModuleResolver } from "../common/capability.ts";

it("opens and releases an iOS database with just the imported SQLite capability", async () => {
  const resolver = createMuonCapabilityModuleResolver("/app", {
    backend: "ios",
    imports: [{ sources: ["src/**"], allow: ["muon.sqlite.open"] }],
  });
  const id = resolver.resolveId("muon:sqlite", "/app/src/main.ts")!.id;
  const grant = resolver.getRuntimePluginConfig().capabilities[0]!;
  expect(grant.allow).toEqual(["muon.sqlite.open"]);
  const requests: unknown[] = [];
  const client = createIosClient(async (message) => {
    expect(message).toMatchObject({
      capabilityId: grant.id,
      functionPath: "muon.sqlite.open",
      arguments: [expect.any(String)],
    });
    const request = JSON.parse(String(message.arguments[0]));
    requests.push(request);
    return request.operation === "open"
      ? '{"value":{"db":"7"}}'
      : '{"value":null}';
  });
  const remove = installMuonWebViewCapabilityBridge(client);
  try {
    const sqlite = (await import(
      "data:text/javascript," + encodeURIComponent(resolver.load(id)!)
    )) as MuonSqliteApi;
    const db = await sqlite.open("notes", { readOnly: true });
    await db.release();
    expect(requests).toMatchObject([
      {
        operation: "open",
        parameters: { name: "notes", options: { readOnly: true } },
      },
      { operation: "close", parameters: { db: "7" } },
    ]);
  } finally {
    remove();
    client.dispose();
  }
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
