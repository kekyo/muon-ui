// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { value } from "muon:fixture";

// This comment must be stripped from the serialized module.
if (typeof __muonServiceLog !== "function") throw new Error("evaluated at build time");
const initial = await Promise.resolve(value);
let count;
globalThis.__muonServiceInterface = {
  schemaVersion: 1,
  methods: { next: { parameters: [], returns: "int32", errors: [] } },
  events: {},
};
globalThis.__muonServiceRuntime = {
  async start() { count = await Promise.resolve(initial); },
  async invoke() { return { status: "ok", value: ++count }; },
  async stop() { await 0; },
};
