// muon - Multi-platform GUI application framework that uses CEF as its backend
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { expect, it } from "vitest";
import { resolveMuonServices } from "../common/service-config.ts";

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
