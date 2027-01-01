// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { buildMuonApp, normalizeMuonBuildTarget } from "../common/build.js";
import { allMuonTargets } from "../common/targets.js";

const buildAndroid = vi.hoisted(() =>
  vi.fn(async (input) => ({
    target: "android",
    packagePath: join(input.outputDirectory, "application.apk"),
    projectDirectory: input.projectDirectory,
    variant: input.variant,
    applicationId: input.applicationId,
    versionCode: input.versionCode,
    versionName: input.versionName,
    abis: input.abis,
    signing: "debug",
  })),
);
vi.mock("../android/build.js", () => ({
  buildAndroidApplication: buildAndroid,
}));
vi.mock("../android/toolchain.ts", () => ({
  hasAndroidSdk: async () => true,
}));

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots
      .splice(0)
      .map(async (root) => await rm(root, { recursive: true, force: true })),
  );
  buildAndroid.mockClear();
});
const project = async (config: unknown): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), "muon-android-config-"));
  roots.push(root);
  await mkdir(join(root, "assets"));
  await writeFile(join(root, "assets/index.html"), "<h1>Application</h1>");
  await writeFile(
    join(root, "package.json"),
    JSON.stringify({ name: "my-application", version: "2.3.4" }),
  );
  await writeFile(join(root, "muon.json"), JSON.stringify(config));
  await writeFile(
    join(root, "notification.png"),
    await sharp(
      Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle cx="12" cy="12" r="8" fill="white"/></svg>',
      ),
    )
      .png()
      .toBuffer(),
  );
  return root;
};

describe("public Android builds", () => {
  it("packages only the public certificate from a configured HTTPS deployment CA", async () => {
    const certificateAuthority = fileURLToPath(
      new URL(
        "../../core/service-host/test-assets/localhost-cert.pem",
        import.meta.url,
      ),
    );
    const root = await project({
      browser: { startPage: "https://demo.example/start" },
      android: { web: { certificateAuthority } },
    });
    await buildMuonApp({ root, targets: ["android"] });
    const bytes = buildAndroid.mock.calls[0]![0].web.certificate;
    expect(bytes[0]).toBe(0x30);
    expect(bytes.includes("PRIVATE KEY")).toBe(false);
  });
  it("opens a hosted HTTPS main page with separate resource origins and a packaged page adapter", async () => {
    const root = await project({
      browser: { startPage: "https://APP.example:443/screen?mode=demo" },
      plugin: {
        mode: "simple",
        pages: ["https://app.example/**"],
        plugins: [],
      },
      android: {
        web: {
          resourceOrigins: [
            "https://STATIC.example:443/",
            "https://static.example",
          ],
          loopbackResourcePaths: ["/media/"],
          documentStartScript: "adapter.js",
        },
      },
    });
    await writeFile(join(root, "adapter.js"), "window.fixture = true;");
    await buildMuonApp({ root, targets: ["android"] });
    expect(buildAndroid.mock.calls[0]![0]).toMatchObject({
      startPage: "https://app.example/screen?mode=demo",
      web: {
        resourceOrigins: ["https://static.example"],
        loopbackResourcePaths: ["/media/"],
        documentStartScript: join(root, "adapter.js"),
      },
      pluginAccess: { enabled: true },
    });
  });

  it.each([
    { resourceOrigins: ["https://static.example/path"] },
    { resourceOrigins: ["http://static.example"] },
    { resourceOrigins: ["https://*.example"] },
    { loopbackResourcePaths: ["/a/../"] },
  ])(
    "rejects invalid Android resource scopes before packaging",
    async (web) => {
      const root = await project({ android: { web } });
      await expect(
        buildMuonApp({ root, targets: ["android"] }),
      ).rejects.toThrow(/android.web/);
    },
  );
  it("packages declared Android libraries for Java classes and manifest components", async () => {
    const root = await project({
      android: { libraries: ["camera.aar", "codec.jar"] },
    });
    await writeFile(join(root, "camera.aar"), "fixture");
    await writeFile(join(root, "codec.jar"), "fixture");
    await buildMuonApp({ root, targets: ["android"] });
    expect(buildAndroid.mock.calls[0]![0].libraries).toEqual([
      join(root, "camera.aar"),
      join(root, "codec.jar"),
    ]);
  });
  it("rejects an Android library with an unsupported file type", async () => {
    const root = await project({ android: { libraries: ["camera.dex"] } });
    await expect(buildMuonApp({ root, targets: ["android"] })).rejects.toThrow(
      /libraries/,
    );
  });
  it("builds for the requested minimum API and required or optional hardware", async () => {
    const features = {
      "android.hardware.usb.host": true,
      "android.hardware.camera": false,
    };
    const root = await project({ android: { minSdk: 33, features } });
    await buildMuonApp({ root, targets: ["android"] });
    expect(buildAndroid.mock.calls[0]![0]).toMatchObject({
      minSdk: 33,
      features,
    });
  });

  it.each([
    { minSdk: "33" },
    { minSdk: 32.5 },
    { features: { "android.hardware.camera": "false" } },
    { features: { "": true } },
  ])("rejects invalid Android device requirements %j", async (android) => {
    const root = await project({ android });
    await expect(buildMuonApp({ root, targets: ["android"] })).rejects.toThrow(
      /minSdk|features/,
    );
  });

  it("allows release through an acquire capability without exposing unrelated operations", async () => {
    const root = await project({
      plugin: {
        mode: "simple",
        plugins: [{ name: "internal", allow: ["muon.services.acquire"] }],
      },
    });
    await buildMuonApp({ root, targets: ["android"] });
    expect(buildAndroid.mock.calls[0]![0].pluginAccess.internalAllow).toEqual([
      "muon.services.acquire",
      "muon.services.release",
      "muon.services.rpc",
    ]);
  });
  it("rejects Node.js services before invoking the APK builder", async () => {
    const root = await project({
      services: { worker: { runtime: "node", entry: "worker.ts" } },
    });
    await expect(buildMuonApp({ root, targets: ["android"] })).rejects.toThrow(
      /services\.worker: node services are not supported for android-arm64-v8a/,
    );
    expect(buildAndroid).not.toHaveBeenCalled();
  });
  it("packages static notification categories and a separately validated small icon", async () => {
    const root = await project({
      notifications: { enabled: true, defaultCategory: "orders" },
      android: {
        notifications: {
          smallIcon: "notification.png",
          channels: [{ id: "orders", name: "Orders", importance: "default" }],
        },
      },
    });
    await buildMuonApp({ root, targets: ["android"] });
    const input = buildAndroid.mock.calls[0]![0];
    expect(input.androidNotifications).toEqual({
      channels: [
        {
          id: "orders",
          name: "Orders",
          description: "",
          importance: "default",
        },
      ],
      smallIcon: join(root, "notification.png"),
    });
    expect(input.notifications).toEqual({
      enabled: true,
      defaultCategory: "orders",
    });
    expect(input.pluginAccess.internalAllow).toContain(
      "muon.notifications.post",
    );
    expect(input.notificationIcons).toHaveLength(5);
  });
  it("rejects a missing small icon or unresolved default category before packaging", async () => {
    for (const android of [
      { notifications: {} },
      { notifications: { smallIcon: "notification.png", channels: [] } },
    ]) {
      const root = await project({
        notifications: { enabled: true, defaultCategory: "missing" },
        android,
      });
      await expect(
        buildMuonApp({ root, targets: ["android"] }),
      ).rejects.toThrow(/smallIcon|defaultCategory/);
    }
    expect(buildAndroid).not.toHaveBeenCalled();
  });
  it("packages declared permission targets as independently authorized operations", async () => {
    const root = await project({
      android: {
        permissionTargets: {
          camera: "android.permission.CAMERA",
          mic: "android.permission.RECORD_AUDIO",
        },
      },
      plugin: {
        plugins: [{ name: "internal", allow: ["muon.permissions.mic.*"] }],
      },
    });
    await buildMuonApp({ root, targets: ["android"] });
    const input = buildAndroid.mock.calls[0]![0];
    expect(input.permissions).toEqual(
      expect.arrayContaining([
        "android.permission.CAMERA",
        "android.permission.RECORD_AUDIO",
      ]),
    );
    expect(input.pluginAccess.internalAllow).toEqual([
      "muon.permissions.mic.getState",
      "muon.permissions.mic.request",
    ]);
    expect(input.permissionTargets.mic).toBe("android.permission.RECORD_AUDIO");
  });
  it.each([true, false])(
    "respects explicit boot permission on an app without services: %s",
    async (requested) => {
      const permission = "android.permission.RECEIVE_BOOT_COMPLETED";
      const root = await project({
        android: { permissions: requested ? [permission] : [] },
      });
      await buildMuonApp({ root, targets: ["android"] });
      expect(
        buildAndroid.mock.calls[0]![0].permissions.includes(permission),
      ).toBe(requested);
    },
  );
  it.each([true, false, undefined])(
    "enables notification permissions and functions only when configured: %s",
    async (enabled) => {
      const root = await project(
        enabled === undefined
          ? {}
          : {
              notifications: { enabled },
              android: { notifications: { smallIcon: "notification.png" } },
            },
      );
      await buildMuonApp({ root, targets: ["android"] });
      const input = buildAndroid.mock.calls[0]![0];
      expect(input.notifications).toEqual({ enabled: enabled === true });
      expect(
        input.permissions.includes("android.permission.POST_NOTIFICATIONS"),
      ).toBe(enabled === true);
      expect(
        input.pluginAccess.internalAllow.includes(
          "muon.permissions.notifications.request",
        ),
      ).toBe(enabled === true);
      expect(input.pluginAccess.internalAllow).toContain(
        "muon.android.settings.open",
      );
    },
  );
  it.each([null, true, { enabled: "true" }, { enabled: 1 }, { enable: true }])(
    "rejects malformed notification configuration: %j",
    async (notifications) => {
      const root = await project({ notifications });
      await expect(
        buildMuonApp({ root, targets: ["android"] }),
      ).rejects.toThrow(/notifications/);
      expect(buildAndroid).not.toHaveBeenCalled();
    },
  );
  it("normalizes initial system bars without treating an omitted window state as normal", async () => {
    const root = await project({
      android: {
        systemBars: {
          statusBar: { visible: false, icons: "light" },
          contentLayout: "edge-to-edge",
        },
      },
    });
    await buildMuonApp({ root, targets: ["android"] });
    expect(buildAndroid.mock.calls[0]![0].systemBars).toEqual({
      statusBar: { visible: false, icons: "light" },
      navigationBar: { visible: true },
      contentLayout: "edge-to-edge",
    });
  });
  it("applies fullscreen to both initial bars while retaining the requested layout and icon appearance", async () => {
    const root = await project({
      browser: { initialWindowState: "fullscreen" },
      android: { systemBars: { navigationBar: { icons: "dark" } } },
    });
    await buildMuonApp({ root, targets: ["android"] });
    expect(buildAndroid.mock.calls[0]![0].systemBars).toEqual({
      statusBar: { visible: false },
      navigationBar: { visible: false, icons: "dark" },
      contentLayout: "safe-area",
    });
  });
  it.each([
    {
      browser: { initialWindowState: "normal" },
      android: { systemBars: { statusBar: { visible: false } } },
    },
    {
      browser: { initialWindowState: "fullscreen" },
      android: { systemBars: { navigationBar: { visible: true } } },
    },
    { android: { systemBars: { contentLayout: "fit" } } },
    { android: { systemBars: { statusBar: { visible: "false" } } } },
    { android: { systemBars: { statusBar: { icons: "automatic" } } } },
    { android: { systemBars: { navigationBar: { color: "black" } } } },
    { android: { systemBars: null } },
  ])(
    "rejects invalid or conflicting initial system bar settings before packaging: %j",
    async (config) => {
      const root = await project(config);
      await expect(
        buildMuonApp({ root, targets: ["android"] }),
      ).rejects.toThrow(
        /system.?bar|contentLayout|statusBar|navigationBar|icons/i,
      );
      expect(buildAndroid).not.toHaveBeenCalled();
    },
  );
  it("recognizes Android separately from the CEF target list", () => {
    expect(normalizeMuonBuildTarget("android")).toBe("android");
    expect(allMuonTargets).not.toContain("android");
  });
  it("resolves application settings and returns an APK result without desktop runtime fields", async () => {
    const root = await project({
      android: {
        applicationId: "dev.example.app",
        label: "From config",
        versionCode: 7,
      },
      config: { channel: "production" },
    });
    const result = await buildMuonApp({
      root,
      targets: ["android"],
      android: { label: "Explicit label", abis: ["arm64-v8a"] },
    });
    expect(result.targets).toEqual([
      expect.objectContaining({
        target: "android",
        applicationId: "dev.example.app",
        versionCode: 7,
        versionName: "2.3.4",
        signing: "debug",
        packagePath: expect.stringContaining(".apk"),
      }),
    ]);
    expect(result.targets[0]).not.toHaveProperty("launcherPath");
    expect(buildAndroid.mock.calls[0]![0].web).not.toHaveProperty(
      "developmentConsole",
    );
    expect(
      (({ environment, ...input }) => input)(buildAndroid.mock.calls[0]![0]),
    ).toEqual(
      expect.objectContaining({
        label: "Explicit label",
        values: { channel: "production" },
        abis: ["arm64-v8a"],
        plugins: [],
        startPage: "https://main.asset.muon.invalid/index.html",
      }),
    );
  });
  it("translates Vite asset paths to the trusted HTTPS host", async () => {
    const root = await project({});
    await buildMuonApp({
      root,
      targets: ["android"],
      assetPrefix: "main/nested",
      browserStartPage: "asset://main/nested/index.html",
    });
    expect(
      (({ environment, ...input }) => input)(buildAndroid.mock.calls[0]![0]),
    ).toEqual(
      expect.objectContaining({
        assetPath: "nested",
        startPage: "https://main.asset.muon.invalid/nested/index.html",
        applicationId: "dev.muon.my_application",
      }),
    );
  });
  it("packages the common simple-mode built-in policy", async () => {
    const root = await project({
      plugin: {
        mode: "simple",
        pages: ["asset://main/**"],
        plugins: [
          { name: "internal", allow: ["muon.environments.getConfigValues"] },
        ],
      },
    });
    await buildMuonApp({ root, targets: ["android"] });
    expect(buildAndroid.mock.calls[0]![0].pluginAccess).toEqual({
      mode: "simple",
      enabled: true,
      internalAllow: ["muon.environments.getConfigValues"],
    });
  });
  it("disables plugin exposure when no pages are allowed", async () => {
    const root = await project({
      plugin: { mode: "simple", pages: [], plugins: [] },
    });
    await buildMuonApp({ root, targets: ["android"] });
    expect(buildAndroid.mock.calls[0]![0].pluginAccess).toEqual({
      mode: "simple",
      enabled: false,
      internalAllow: [],
    });
  });
  it("packages generated validate capabilities with the matching built-in policy", async () => {
    const root = await project({});
    await buildMuonApp({
      root,
      targets: ["android"],
      runtimePluginConfig: {
        mode: "validate",
        plugins: [
          { name: "internal", allow: ["muon.environments.getConfigValues"] },
        ],
        capabilities: [
          { id: "cap-test", allow: ["muon.environments.getConfigValues"] },
        ],
      },
    });
    expect(buildAndroid.mock.calls[0]![0].pluginAccess).toEqual({
      mode: "validate",
      enabled: true,
      internalAllow: ["muon.environments.getConfigValues"],
      capabilities: [
        { id: "cap-test", allow: ["muon.environments.getConfigValues"] },
      ],
    });
  });
  it.each([
    ["https://main.asset.muon.invalid/allowed.html"],
    ["https://example.com/**"],
    ["*"],
  ])("rejects an unenforceable page policy: %s", async (page) => {
    const root = await project({ plugin: { mode: "simple", pages: [page] } });
    await expect(buildMuonApp({ root, targets: ["android"] })).rejects.toThrow(
      /plugin.pages/,
    );
    expect(buildAndroid).not.toHaveBeenCalled();
  });
  it("lets explicit common CLI metadata override configuration defaults", async () => {
    const root = await project({
      android: { applicationId: "dev.config.app", label: "Configured" },
    });
    const result = await buildMuonApp({
      root,
      targets: ["android"],
      appId: "dev.explicit.app",
      appName: "Explicit",
    });
    expect(result.targets[0]).toMatchObject({
      applicationId: "dev.explicit.app",
    });
    expect(buildAndroid.mock.calls[0]![0].label).toBe("Explicit");
  });
  it("refuses to package a copy of the signing keystore with web assets", async () => {
    const root = await project({
      android: {
        signing: {
          keystore: "release.p12",
          keyAlias: "release",
          storePasswordEnv: "MUON_TEST_SIGN_PASSWORD",
        },
      },
    });
    await writeFile(join(root, "release.p12"), "private signing key bytes");
    await writeFile(
      join(root, "assets/renamed.bin"),
      "private signing key bytes",
    );
    const previous = process.env.MUON_TEST_SIGN_PASSWORD;
    process.env.MUON_TEST_SIGN_PASSWORD = "test password";
    try {
      await expect(
        buildMuonApp({ root, targets: ["android"], androidRelease: true }),
      ).rejects.toThrow(/keystore.*web assets/i);
      expect(buildAndroid).not.toHaveBeenCalled();
    } finally {
      if (previous === undefined) delete process.env.MUON_TEST_SIGN_PASSWORD;
      else process.env.MUON_TEST_SIGN_PASSWORD = previous;
    }
  });
  it.each([
    [{ android: { fcm: true } }, /FCM.*unavailable/i],
    [{ android: { quickjs: true } }, /QuickJS.*unavailable/i],
    [{ android: { applicationId: "invalid-id" } }, /applicationId/],
    [{ android: { versionCode: 0 } }, /versionCode/],
    [{ android: { abis: ["armeabi-v7a"] } }, /abis/],
    [{ android: { permissions: ["invalid permission"] } }, /permissions/],
    [{ browser: { startPage: "http://example.com" } }, /startPage/],
    [{ config: { notAString: 1 } }, /config.*string/],
    [{ plugin: { mode: "validate" } }, /plugin.mode/],
  ])(
    "rejects unsupported or invalid configuration before running Gradle: %j",
    async (config, diagnostic) => {
      const root = await project(config);
      await expect(
        buildMuonApp({ root, targets: ["android"] }),
      ).rejects.toThrow(diagnostic);
      expect(buildAndroid).not.toHaveBeenCalled();
    },
  );
});
