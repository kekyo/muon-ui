// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo/mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { defineService, defineServiceInterface } from "muon-plugin-sdk/services";

/** Post before the first browser connects to the resident service host. */
export default defineService({
  interface: defineServiceInterface({
    schemaVersion: 1,
    methods: { ready: { parameters: [], returns: "void", errors: [] } },
    events: {},
  }),
  start: async (context) => {
    await context.notifications.post({
      id: "progress",
      title: "Starting",
      body: "",
    });
    await context.notifications.cancel("progress");
    await context.notifications.post({
      id: "done",
      title: "Background result",
      body: "Complete",
      data: { job: 1 },
    });
    return { methods: { ready: () => {} }, stop: () => {} };
  },
});
