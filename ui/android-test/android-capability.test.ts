// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { afterEach, describe, expect, it } from "vitest";
import { createMuonCapabilityModuleResolver } from "../common/capability.js";

const previous = Object.getOwnPropertyDescriptor(
  globalThis,
  "__muon_plugin_call",
);
afterEach(() => {
  if (previous === undefined)
    Reflect.deleteProperty(globalThis, "__muon_plugin_call");
  else Object.defineProperty(globalThis, "__muon_plugin_call", previous);
});

describe("Android capability modules", () => {
  it("binds each permission target to the capability granted by its producer", async () => {
    const paths = [
      "muon.permissions.mic.request",
      "muon.permissions.attachments.request",
      "muon.permissions.camera.request",
    ];
    const resolver = createMuonCapabilityModuleResolver("/app", {
      backend: "android",
      functionPaths: paths,
      imports: [
        { sources: ["src/**"], allow: [paths[0]!] },
        { sources: ["src/**"], allow: [paths[1]!] },
        { sources: ["private/**"], allow: [paths[2]!] },
      ],
    });
    const calls: unknown[][] = [];
    Reflect.set(
      globalThis,
      "__muon_plugin_call",
      async (...args: unknown[]) => {
        calls.push(args);
        return "granted";
      },
    );
    const id = resolver.resolveId("muon:permissions", "/app/src/main.ts")!.id;
    const module = await import(
      `data:text/javascript,${encodeURIComponent(resolver.load(id)!)}`
    );
    await module.request("mic");
    await module.request({
      id: "attachments",
      resourceId: "second-connection",
    });
    await expect(module.request("camera")).rejects.toThrow();
    const entries = resolver.getRuntimePluginConfig().capabilities;
    expect(calls).toEqual([
      [entries[0]!.id, paths[0], []],
      [entries[1]!.id, paths[1], ["second-connection"]],
    ]);
  });
  it("binds a generic permission import to the allowed target operation", async () => {
    const calls: unknown[][] = [];
    Reflect.set(
      globalThis,
      "__muon_plugin_call",
      async (...args: unknown[]) => {
        calls.push(args);
        return "granted";
      },
    );
    const resolver = createMuonCapabilityModuleResolver("/app", {
      backend: "android",
      functionPaths: [
        "muon.permissions.mic.request",
        "muon.permissions.camera.request",
      ],
      imports: [
        { sources: ["src/**"], allow: ["muon.permissions.mic.request"] },
      ],
    });
    const id = resolver.resolveId("muon:permissions", "/app/src/main.ts")!.id;
    const module = await import(
      `data:text/javascript,${encodeURIComponent(resolver.load(id)!)}`
    );
    expect(Object.keys(module)).toEqual(["request"]);
    await expect(module.request("camera")).rejects.toThrow();
    expect(await module.request("mic")).toBe("granted");
    expect(calls).toEqual([
      [expect.any(String), "muon.permissions.mic.request", []],
    ]);
  });
  it("imports nested system bars and forwards public arguments to the Android bridge", async () => {
    const calls: unknown[][] = [];
    Reflect.set(
      globalThis,
      "__muon_plugin_call",
      async (...args: unknown[]) => {
        calls.push(args);
      },
    );
    const resolver = createMuonCapabilityModuleResolver("/app", {
      backend: "android",
      imports: [
        { sources: ["src/**"], allow: ["muon.android.systemBars.configure"] },
      ],
    });
    const id = resolver.resolveId(
      "muon:android.systemBars",
      "/app/src/main.ts",
    )!.id;
    const module = await import(
      `data:text/javascript,${encodeURIComponent(resolver.load(id)!)}`
    );
    expect(Object.keys(module)).toEqual(["configure"]);
    const options = { statusBar: { visible: false } };
    await module.configure(options);
    expect(calls).toEqual([
      [expect.any(String), "muon.android.systemBars.configure", [options]],
    ]);
  });

  it("does not expose Android system bars in CEF builds", () => {
    expect(() =>
      createMuonCapabilityModuleResolver("/app", {
        backend: "cef",
        imports: [
          { sources: ["src/**"], allow: ["muon.android.systemBars.configure"] },
        ],
      }),
    ).toThrow(/CEF/);
  });

  it("exports only Android browser functions for a wildcard", async () => {
    const support = { state: "unsupported", reason: "Use document selection" };
    Reflect.set(
      globalThis,
      "__muon_plugin_call",
      async (_id: string, path: string) =>
        path === "muon.browser.getFileDragCapabilities"
          ? { send: support, receive: support }
          : undefined,
    );
    const resolver = createMuonCapabilityModuleResolver("/app", {
      backend: "android",
      imports: [{ sources: ["src/**"], allow: ["muon.browser.*"] }],
    });
    const id = resolver.resolveId("muon:browser", "/app/src/main.ts")!.id;
    const module = await import(
      `data:text/javascript,${encodeURIComponent(resolver.load(id)!)}`
    );
    expect(Object.keys(module).sort()).toEqual([
      "close",
      "enterFullscreen",
      "exitFullscreen",
      "getFileDragCapabilities",
      "reload",
      "resetZoom",
      "toggleFullscreen",
      "zoomIn",
      "zoomOut",
    ]);
    await module.reload();
    await expect(module.getFileDragCapabilities()).resolves.toEqual({
      receive: support,
      send: support,
    });
  });

  it("exposes only the requested activation query to the page", async () => {
    const resolver = createMuonCapabilityModuleResolver("/app", {
      backend: "android",
      imports: [
        { sources: ["src/**"], allow: ["muon.activation.getCapabilities"] },
      ],
    });
    const id = resolver.resolveId("muon:activation", "/app/src/main.ts")!.id;
    Reflect.set(
      globalThis,
      "__muon_plugin_call",
      async (_id: string, path: string) => {
        expect(path).toBe("muon.activation.getCapabilities");
        // The Android capability bridge converts native values to the public API.
        return {
          openFiles: { state: "supported", reason: null },
          openUrl: {
            state: "unsupported",
            reason: "No matching handler declared",
          },
        };
      },
    );
    const module = await import(
      `data:text/javascript,${encodeURIComponent(resolver.load(id)!)}`
    );
    expect(Object.keys(module)).toEqual(["getCapabilities"]);
    await expect(module.getCapabilities()).resolves.toMatchObject({
      openFiles: { state: "supported" },
      openUrl: { state: "unsupported" },
    });
  });

  it.each(["cef", "android"] as const)(
    "reports the backend through getRuntimeInfo in %s validate mode",
    async (backend) => {
      const info = { backend: backend === "cef" ? "cef" : "android-webview" };
      Reflect.set(globalThis, "__muon_plugin_call", async () =>
        backend === "cef" ? JSON.stringify(info) : info,
      );
      const resolver = createMuonCapabilityModuleResolver("/app", {
        backend,
        imports: [
          { sources: ["src/**"], allow: ["muon.environments.getRuntimeInfo"] },
        ],
      });
      const id = resolver.resolveId(
        "muon:environments",
        "/app/src/main.ts",
      )!.id;
      const module = await import(
        `data:text/javascript,${encodeURIComponent(resolver.load(id)!)}`
      );
      await expect(module.getRuntimeInfo()).resolves.toEqual(info);
    },
  );

  it("preserves the Android bridge result for environment calls", async () => {
    Reflect.set(globalThis, "__muon_plugin_call", async () => ({
      channel: "android",
    }));
    const resolver = createMuonCapabilityModuleResolver("/app", {
      backend: "android",
      imports: [
        { sources: ["src/**"], allow: ["muon.environments.getConfigValues"] },
      ],
    });
    const id = resolver.resolveId("muon:environments", "/app/src/main.ts")!.id;
    const module = await import(
      `data:text/javascript,${encodeURIComponent(resolver.load(id)!)}`
    );
    await expect(module.getConfigValues()).resolves.toEqual({
      channel: "android",
    });
  });

  it.each([
    "muon.browser.hardReload",
    "muon.fs.dialogs.*",
    "muon.executor.spawn",
  ])("rejects unavailable Android functions at build time: %s", (path) => {
    expect(() =>
      createMuonCapabilityModuleResolver("/app", {
        backend: "android",
        imports: [{ sources: ["src/**"], allow: [path] }],
      }),
    ).toThrow(/Android/);
  });
});
