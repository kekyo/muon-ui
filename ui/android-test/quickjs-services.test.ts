// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { expect, it } from "vitest";
import {
  resolveAndroidServices,
  getAndroidServicePermissions,
} from "../android/services.ts";

it.each([
  { extension: "js", bundle: "globalThis.ready = true;" },
  { extension: "qbc", bundle: Buffer.from([0xff, 0, 0xc0, 0x80]) },
])(
  "preserves .$extension services for both Android ABIs without native artifacts",
  async ({ extension, bundle }) => {
    const services = await resolveAndroidServices(
      [
        {
          id: "worker.v1",
          runtime: "quickjs",
          plugins: [],
          bundle,
          autostart: true,
          config: { role: "background" },
          android: {
            foregroundServiceType: "specialUse",
            specialUseSubtype: "User selected work",
            notification: {
              channelId: "worker",
              title: "Worker",
              text: "Running",
            },
          },
        },
      ],
      ["arm64-v8a", "x86_64"],
      [],
    );
    expect(services).toHaveLength(1);
    expect(services[0]).toMatchObject({
      id: "worker.v1",
      runtime: "quickjs",
      autostart: true,
      bundle,
      asset: `muon/services/worker.v1.${extension}`,
      config: { role: "background" },
    });
    expect(getAndroidServicePermissions(services)).toContain(
      "android.permission.FOREGROUND_SERVICE_SPECIAL_USE",
    );
  },
);
