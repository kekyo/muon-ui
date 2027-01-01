// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { EventEmitter, once } from "node:events";
import { PassThrough } from "node:stream";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  createServer,
  type ViteDevServer,
  type InlineConfig,
  type CLIShortcut,
} from "vite";
import { createHash, X509Certificate } from "node:crypto";
import { get } from "node:https";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WebSocket, WebSocketServer } from "ws";
import muon, {
  type MuonViteDevOptions,
  type MuonVitePluginOptions,
} from "../common/vite.ts";
import type { MuonAndroidApplicationInput } from "../android/build.ts";
import { getMuonVitePluginRuntimeState } from "../common/vite-options.ts";

const openFiles = vi.hoisted(() =>
  vi.fn<typeof import("../android/file-window.ts").openAndroidFiles>(),
);
vi.mock("../android/file-window.ts", () => ({ openAndroidFiles: openFiles }));
const logcat = vi.hoisted(() => vi.fn());

const { build, adb, prepare, desktop, stage, launch } = vi.hoisted(() => ({
  stage: vi.fn(),
  launch: vi.fn(),
  desktop: vi.fn(),
  prepare: vi.fn(async (_options: { prepareGradle: boolean }) => ({
    sdkPath: "/sdk",
    toolchain: { targetSdk: 37, minSdk: 24 },
  })),
  build: vi.fn(async (input: MuonAndroidApplicationInput) => {
    await mkdir(input.outputDirectory, { recursive: true });
    const packagePath = join(input.outputDirectory, "app.apk");
    await writeFile(packagePath, "apk");
    return { packagePath, applicationId: input.applicationId };
  }),
  adb: vi.fn(
    async (_command: string, args: readonly string[]): Promise<string> =>
      args.includes("pidof")
        ? "3245"
        : args.includes("tcp:0")
          ? "38501"
          : args[0] === "devices"
            ? "List of devices attached\npixel\tdevice model:Pixel_6\nemulator-5554\tdevice model:emu\n"
            : "Success",
  ),
}));
vi.mock("../android/build.ts", () => ({ buildAndroidApplication: build }));
vi.mock("../cef/vite-internals.ts", async () => ({
  ...(await vi.importActual<typeof import("../cef/vite-internals.ts")>(
    "../cef/vite-internals.ts",
  )),
  startMuonViteBrowserBridge: desktop,
}));
vi.mock("../cef/prepare.ts", async () => ({
  ...(await vi.importActual<typeof import("../cef/prepare.ts")>(
    "../cef/prepare.ts",
  )),
  runMuonPrepare: stage,
}));
vi.mock("node:child_process", async () => {
  const api =
    await vi.importActual<typeof import("node:child_process")>(
      "node:child_process",
    );
  return {
    ...api,
    spawn: (
      file: string,
      args: string[],
      options: import("node:child_process").SpawnOptions,
    ) =>
      args.includes("logcat")
        ? (logcat() ?? api.spawn(file, args, options))
        : launch(file, args, options),
  };
});
vi.mock("../android/command.ts", () => ({ runAndroidCommand: adb }));
vi.mock("../android/toolchain.ts", () => ({
  prepareAndroid: prepare,
}));

let root: string;
let server: ViteDevServer | undefined;
let keys: CLIShortcut<ViteDevServer>[];
let servers: ViteDevServer[];
const start = async (
  options: MuonVitePluginOptions,
  config: InlineConfig = {},
) => {
  server = await createServer({
    root,
    configFile: false,
    logLevel: "silent",
    ...config,
    server: { host: "127.0.0.1", port: 0, watch: null, ...config.server },
    plugins: [
      {
        name: "shortcuts",
        enforce: "pre",
        configureServer(vite) {
          servers.push(vite);
          vite.bindCLIShortcuts = (options) => {
            keys = options?.customShortcuts ?? [];
          };
        },
      },
      muon({
        ...options,
        build: {
          packageDirectory: join(root, "runtime"),
          ...(typeof options.build === "object" ? options.build : {}),
        },
      }),
    ],
  });
  await server.listen();
  return server;
};
beforeEach(async () => {
  servers = [];
  keys = [];
  vi.stubEnv("ANDROID_SERIAL", "pixel");
  root = await mkdtemp(join(tmpdir(), "muon-android-dev-"));
  vi.stubEnv("XDG_CACHE_HOME", join(root, ".test-cache"));
  await mkdir(join(root, "dist"));
  await mkdir(join(root, "runtime/android"), { recursive: true });
  await writeFile(join(root, "runtime/android/runtime.aar"), "one");
  await writeFile(
    join(root, "package.json"),
    JSON.stringify({ name: "foobar" }),
  );
  await writeFile(join(root, "index.html"), "<main>foobar</main>");
});
afterEach(async () => {
  await server?.close();
  server = undefined;
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  await rm(root, { force: true, recursive: true });
});

it("starts the selected device with a separate development APK for an Android-only project", async () => {
  const vite = await start({
    build: { targets: ["android"] },
    dev: { config: { channel: "development" } },
  });
  expect(vite.config.server.forwardConsole.enabled).toBe(false);
  await vi.waitFor(() =>
    expect(adb.mock.calls.some(([, args]) => args.includes("start"))).toBe(
      true,
    ),
  );
  expect(build.mock.calls[0]?.[0]).toMatchObject({
    applicationId: "dev.muon.foobar.dev",
    variant: "debug",
    web: { developmentConsole: true },
    values: { channel: "development" },
  });
  expect(adb.mock.calls.map(([command, args]) => [command, ...args])).toEqual(
    expect.arrayContaining([
      [
        "/sdk/platform-tools/adb",
        "-s",
        "pixel",
        "install",
        "-r",
        expect.stringContaining(".muon/development/android/"),
      ],
      [
        "/sdk/platform-tools/adb",
        "-s",
        "pixel",
        "shell",
        "am",
        "start",
        "-W",
        "-S",
        "-n",
        "dev.muon.foobar.dev/dev.muon.runtime.MuonAppActivity",
      ],
    ]),
  );
});
it("keeps explicit Vite console forwarding for Android development", async () => {
  const vite = await start(
    { dev: { target: "android" } },
    { server: { forwardConsole: { logLevels: ["warn"] } } },
  );
  expect(vite.config.server.forwardConsole.logLevels).toEqual(["warn"]);
});
it("selects Android for development independently of mixed build targets", async () => {
  await start({
    build: { targets: ["android", "linux-amd64"] },
    dev: {
      target: "android",
      android: { serial: "emulator-5554", applicationId: "org.example.test" },
    },
  });
  await expect
    .poll(
      () => adb.mock.calls.find(([, args]) => args.includes("install"))?.[1][1],
    )
    .toBe("emulator-5554");
  expect(build.mock.calls[0]![0].applicationId).toBe("org.example.test");
});
it("honors --no-muon without preparing a device", async () => {
  const n = process.argv.push("--", "--no-muon");
  try {
    await start({ build: { targets: ["android"] } });
    await server!.close();
    expect(adb).not.toHaveBeenCalled();
    expect(build).not.toHaveBeenCalled();
  } finally {
    process.argv.splice(n - 2);
  }
});

it("gives the CLI priority and uses the only online device", async () => {
  vi.stubEnv("ANDROID_SERIAL", undefined);
  adb.mockResolvedValueOnce(
    "List of devices attached\nphone device model:Pixel_6\n",
  );
  const n = process.argv.push("--", "--muon-target=android");
  try {
    await start({ dev: { target: "cef" } });
    await vi.waitFor(() =>
      expect(
        adb.mock.calls.find(([, args]) => args.includes("install"))?.[1][1],
      ).toBe("phone"),
    );
  } finally {
    process.argv.splice(n - 2);
  }
});

it("keeps all-target builds on CEF in development until Android is requested", async () => {
  await start({ build: { allTargets: true } });
  expect(desktop).toHaveBeenCalledOnce();
  expect(adb).not.toHaveBeenCalled();
});

it("selects a named AVD from the CLI ahead of the configured serial", async () => {
  const n = process.argv.push("--", "--muon-avd=Gone");
  try {
    await expect(
      start({ dev: { target: "cef", android: { serial: "pixel" } } }),
    ).rejects.toThrow(/Gone/);
    expect(build).not.toHaveBeenCalled();
    expect(desktop).not.toHaveBeenCalled();
  } finally {
    process.argv.splice(n - 2);
  }
});

it("allows the CLI to reselect a device independently of serial settings", async () => {
  const n = process.argv.push("--", "--muon-select-device");
  adb.mockResolvedValueOnce(
    "List of devices attached\nphone device model:Phone\n",
  );
  try {
    await start({ dev: { android: { serial: "pixel" } } });
    await vi.waitFor(() =>
      expect(
        adb.mock.calls.find(([, args]) => args.includes("install"))?.[1][1],
      ).toBe("phone"),
    );
  } finally {
    process.argv.splice(n - 2);
  }
});

it.each([
  ["no permissions (missing udev rules?)", "udev"],
  ["unauthorized", "Authorize USB debugging"],
  ["offline", "offline"],
])("reports %s without installing", async (state, message) => {
  adb.mockResolvedValueOnce("List of devices attached\npixel\t" + state + "\n");
  await expect(start({ dev: { target: "android" } })).rejects.toThrow(message);
  expect(build).not.toHaveBeenCalled();
});

it("serves Vite over verified localhost TLS at the Vite base without any web build", async () => {
  await rm(join(root, "dist"), { recursive: true });
  await writeFile(
    join(root, "muon.json"),
    JSON.stringify({ plugin: { pages: ["asset://main/**"] } }),
  );
  const vite = await start({ dev: { target: "android" } }, { base: "/app/" });
  const address = vite.httpServer!.address() as AddressInfo;
  await expect
    .poll(() => adb.mock.calls.map(([, args]) => args))
    .toContainEqual([
      "-s",
      "pixel",
      "reverse",
      "--no-rebind",
      "tcp:5173",
      "tcp:" + address.port,
    ]);
  const input = build.mock.calls[0]![0];
  expect(input.startPage).toBe("https://localhost:5173/app/");
  expect(input.pluginAccess.enabled).toBe(true);
  const html = await new Promise<string>((resolve, reject) => {
    get(
      {
        hostname: "127.0.0.1",
        port: address.port,
        path: "/app/",
        servername: "localhost",
        ca: new X509Certificate(input.web!.certificate!).toString(),
      },
      (response) => {
        let data = "";
        response.on("data", (chunk) => {
          data += chunk;
        });
        response.on("end", () => resolve(data));
      },
    ).on("error", reject);
  });
  expect(html).toContain("/app/@vite/client");
});

it("keeps disabled RPC disabled and forwards a separate HMR socket", async () => {
  await writeFile(
    join(root, "muon.json"),
    JSON.stringify({ plugin: { pages: [] } }),
  );
  await start(
    { dev: { target: "android" } },
    { server: { ws: { port: 25965, clientPort: 23960 } } },
  );
  await expect
    .poll(() => adb.mock.calls.map(([, args]) => args))
    .toContainEqual([
      "-s",
      "pixel",
      "reverse",
      "--no-rebind",
      "tcp:23960",
      "tcp:25965",
    ]);
  expect(build.mock.calls[0]![0].pluginAccess.enabled).toBe(false);
});

it("skips Gradle and installation across Vite restarts and invalidates changed native inputs", async () => {
  const path = join(root, "muon.json");
  const policy = (source: string) =>
    JSON.stringify({
      plugin: {
        mode: "validate",
        plugins: [
          {
            name: "internal",
            imports: [
              {
                sources: [source],
                allow: ["muon.environments.getRuntimeInfo"],
              },
            ],
          },
        ],
      },
    });
  await writeFile(path, policy("app.ts"));
  await writeFile(join(root, "addon.jar"), "one");
  const launch = async (n: number) => {
    const vite = await start({
      dev: { target: "android" },
      build: { android: { libraries: ["addon.jar"] } },
    });
    await vi.waitFor(() =>
      expect(
        adb.mock.calls.filter(([, args]) => args.includes("start")),
      ).toHaveLength(n),
    );
    await vite.close();
  };
  await launch(1);
  const first = build.mock.calls[0]![0];
  await writeFile(join(root, "app.ts"), "export const text = 'updated'");
  adb.mockImplementation(async (_command, args) => {
    if (args[0] === "devices") return "pixel device model:Pixel_6";
    if (args.includes("pidof")) return "3245";
    if (args.includes("tcp:0")) return "38501";
    if (args.includes("path")) return "package:/data/app/foobar/base.apk\n";
    if (args.includes("sha256sum"))
      return (
        createHash("sha256").update("apk").digest("hex") +
        "  /data/app/foobar/base.apk"
      );
    return "Success";
  });
  try {
    await launch(2);
    expect(build).toHaveBeenCalledOnce();
    expect(prepare.mock.calls.some(([options]) => options.prepareGradle)).toBe(
      false,
    );
    expect(
      adb.mock.calls.filter(([, args]) => args.includes("install")),
    ).toHaveLength(1);
    await writeFile(join(root, "addon.jar"), "two");
    await launch(3);
    expect(build).toHaveBeenCalledTimes(2);
    expect(build.mock.calls[1]![0].pluginAccess).toEqual(first.pluginAccess);
    await writeFile(path, policy("other.ts"));
    await launch(4);
    expect(build.mock.calls[2]![0].pluginAccess).not.toEqual(
      first.pluginAccess,
    );
    await writeFile(join(root, "runtime/android/runtime.aar"), "two");
    await launch(5);
    expect(build).toHaveBeenCalledTimes(4);
    await writeFile(join(first.outputDirectory, "app.apk"), "broken");
    await launch(6);
    expect(build).toHaveBeenCalledTimes(5);
  } finally {
    adb.mockReset();
  }
});

it("binds the terminal to the selected WebView and rebuilds only for i", async () => {
  const vite = await start({ dev: { target: "android" } });
  await vi.waitFor(() =>
    expect(adb.mock.calls.some(([, args]) => args.includes("start"))).toBe(
      true,
    ),
  );
  expect(keys.map((k) => k.key).sort()).toEqual(["a", "d", "f", "i", "l"]);
  expect(adb.mock.calls.map(([, args]) => args)).toContainEqual([
    "-s",
    "pixel",
    "forward",
    "tcp:0",
    "localabstract:webview_devtools_remote_3245",
  ]);
  await keys.find((k) => k.key === "a")!.action!(vite);
  expect(build).toHaveBeenCalledOnce();
  expect(
    adb.mock.calls.filter(([, args]) => args.includes("install")),
  ).toHaveLength(1);
  await keys.find((k) => k.key === "i")!.action!(vite);
  expect(build).toHaveBeenCalledTimes(2);
  expect(
    adb.mock.calls.filter(([, args]) => args.includes("start")),
  ).toHaveLength(3);
  expect(
    adb.mock.calls.filter(([, args]) => args.includes("install")),
  ).toHaveLength(2);
});

const startDevTools = async (
  android: NonNullable<MuonViteDevOptions["android"]>,
) => {
  vi.stubEnv("BROWSER", "custom-browser");
  stage.mockResolvedValue({ stagePath: join(root, "cef") });
  launch.mockImplementation(() => {
    const child = Object.assign(new EventEmitter(), {
      unref: vi.fn(),
      kill: vi.fn(() => child.emit("close", null, "SIGTERM")),
    });
    queueMicrotask(() => child.emit("spawn"));
    return child;
  });
  const vite = await start({ dev: { target: "android", android } });
  await vi.waitFor(() =>
    expect(
      adb.mock.calls.filter(([, args]) => args.includes("tcp:0")),
    ).toHaveLength(Array.isArray(android.serial) ? android.serial.length : 1),
  );
  const target = {
    type: "page",
    id: "WebView-1",
    url: build.mock.calls[0]![0].startPage,
    devtoolsFrontendUrl: "https://untrusted.example/inspector.html",
    webSocketDebuggerUrl: "ws://untrusted.example/page",
  };
  vi.stubGlobal("fetch", async () => Response.json([target]));
  const press = async (key: string) =>
    await keys.find((k) => k.key === key)!.action!(vite);
  return { target, press };
};

it("opens an isolated bundled frontend per WebView on demand and closes it on restart", async () => {
  const { press } = await startDevTools({ serial: ["pixel", "emulator-5554"] });
  expect(stage).not.toHaveBeenCalled();
  await press("d");
  expect(stage).toHaveBeenCalledOnce();
  expect(launch).toHaveBeenCalledTimes(2);
  const profiles = new Set<string>();
  const pages = new Set<string>();
  for (const [file, [flag, path]] of launch.mock.calls) {
    expect(file).toBe(
      join(
        root,
        "cef",
        process.platform === "win32" ? "muon-core.exe" : "muon-core",
      ),
    );
    expect(flag).toBe("-c");
    const config = JSON.parse(await readFile(path, "utf8"));
    const page = config.browser.startPage;
    expect(page).toMatch(
      /^devtools:\/\/devtools\/bundled\/inspector\.html\?ws=127\.0\.0\.1:\d+\/cdp\/[a-f0-9-]+$/u,
    );
    expect(config.network.allow).toContain(
      "ws://" + new URL(page).searchParams.get("ws"),
    );
    expect(config.cdp?.enable).toBeFalsy();
    expect(config.plugin.plugins).toEqual([]);
    profiles.add(config.browser.profilePath);
    pages.add(page);
  }
  expect(profiles.size).toBe(2);
  expect(pages.size).toBe(2);
  await press("d");
  expect(launch).toHaveBeenCalledTimes(2);
  await press("a");
  for (const { value } of launch.mock.results)
    expect(value.kill).toHaveBeenCalledOnce();
  for (const [, [, path]] of launch.mock.calls)
    await expect(readFile(path)).rejects.toMatchObject({ code: "ENOENT" });
});

it("retries CEF preparation without falling back to the browser and permits reopening", async () => {
  const { press } = await startDevTools({ devtools: "cef" });
  stage.mockRejectedValueOnce(new Error("unavailable"));
  await press("d");
  expect(launch).not.toHaveBeenCalled();
  await press("d");
  expect(launch).toHaveBeenCalledOnce();
  launch.mock.results[0]!.value.emit("close", 0, null);
  await press("d");
  expect(launch).toHaveBeenCalledTimes(2);
  expect(stage).toHaveBeenCalledTimes(2);
});

it("uses the selected browser and the WebView revision only in external mode", async () => {
  const webview = new WebSocketServer({ host: "127.0.0.1", port: 0 });
  await once(webview, "listening");
  const address = webview.address();
  if (!address || typeof address === "string") throw new Error("Expected TCP");
  const original = adb.getMockImplementation()!;
  adb.mockImplementation(async (command, args) =>
    args.includes("tcp:0")
      ? String(address.port)
      : await original(command, args),
  );
  try {
    const { target, press } = await startDevTools({ devtools: "external" });
    await press("d");
    expect(launch).not.toHaveBeenCalled();
    const origin = "https://chrome-devtools-frontend.appspot.com";
    const frontend = origin + "/serve_rev/@abcdef/inspector.html";
    target.devtoolsFrontendUrl = frontend + "?ws=untrusted.example";
    await press("d");
    expect(stage).not.toHaveBeenCalled();
    expect(launch).toHaveBeenCalledWith(
      "custom-browser",
      [
        expect.stringMatching(
          /^https:\/\/chrome-devtools-frontend\.appspot\.com\/serve_rev\/@abcdef\/inspector\.html\?ws=127\.0\.0\.1:\d+\/cdp\/[a-f0-9-]+$/u,
        ),
      ],
      expect.objectContaining({ detached: true }),
    );
    const socket =
      "ws://" + new URL(launch.mock.calls[0]![1][0]).searchParams.get("ws");
    await expect(
      once(new WebSocket(socket, { origin: "devtools://devtools" }), "open"),
    ).rejects.toThrow();
    webview.on("connection", (peer, request) => {
      peer.send(JSON.stringify([request.url, request.headers.origin]));
    });
    const client = new WebSocket(socket, { origin });
    const [data] = await once(client, "message");
    expect(JSON.parse(data.toString())).toEqual([
      "/devtools/page/WebView-1",
      null,
    ]);
    const closed = once(client, "close");
    await press("a");
    await closed;
    await expect(
      once(new WebSocket(socket, { origin }), "open"),
    ).rejects.toThrow();
  } finally {
    adb.mockReset();
    webview.close();
  }
});

it("ignores unrelated pages and invalid page IDs before preparing CEF", async () => {
  const { target, press } = await startDevTools({});
  const url = target.url;
  target.url = "https://untrusted.example/";
  await press("d");
  target.url = url;
  target.id = "page?ws=other";
  await press("d");
  expect(stage).not.toHaveBeenCalled();
  expect(launch).not.toHaveBeenCalled();
});

it("does not forward a debugger when enableDebugger is false", async () => {
  await start({ dev: { target: "android" }, enableDebugger: false });
  await vi.waitFor(() =>
    expect(adb.mock.calls.some(([, args]) => args.includes("start"))).toBe(
      true,
    ),
  );
  expect(keys.map((k) => k.key).sort()).toEqual(["a", "f", "i", "l"]);
  expect(build.mock.calls[0]![0].web).toMatchObject({
    developmentConsole: true,
  });
  expect(adb.mock.calls.some(([, args]) => args.includes("forward"))).toBe(
    false,
  );
});

it("finishes deployment when the selected device reconnects after the first build", async () => {
  const original = adb.getMockImplementation()!;
  let online = false;
  let reverse = "";
  adb.mockImplementation(async (command, args) => {
    if (args.includes("reverse")) {
      if (!online) throw new Error("device offline");
      if (args.includes("--list")) return reverse;
      if (args.includes("--no-rebind"))
        reverse = "usb " + args.slice(-2).join(" ");
    }
    return await original(command, args);
  });
  try {
    await start({ dev: { target: "android" } });
    await expect
      .poll(() =>
        adb.mock.calls.some(([, args]) => args.includes("--no-rebind")),
      )
      .toBe(true);
    online = true;
    await expect
      .poll(() => adb.mock.calls.filter(([, args]) => args.includes("start")), {
        timeout: 6000,
      })
      .toHaveLength(1);
    expect(reverse).toContain("tcp:5173");
    expect(build).toHaveBeenCalledOnce();
  } finally {
    adb.mockReset();
  }
}, 12000);

it("waits across disconnection and reattaches to a new PID without overwriting unrelated forwards", async () => {
  let online = true;
  let pid = "201";
  let reverse = "";
  let forward = "";
  let disconnected = false;
  const original = adb.getMockImplementation()!;
  adb.mockImplementation(async (command, args) => {
    if (!online) {
      disconnected = true;
      throw new Error("device offline");
    }
    if (args.includes("pidof")) {
      if (!pid) throw new Error("not running");
      return pid;
    }
    if (args.includes("reverse")) {
      if (args.includes("--list")) return reverse;
      if (args.includes("--no-rebind"))
        reverse = "usb " + args.slice(-2).join(" ");
    }
    if (args.includes("forward")) {
      if (args.includes("--list")) return forward;
      if (args.includes("tcp:0")) forward = "pixel tcp:38501 " + args.at(-1);
    }
    return await original(command, args);
  });
  try {
    const vite = await start({ dev: { target: "android" } });
    await expect.poll(() => forward).toContain("_201");
    pid = "";
    await expect
      .poll(
        () => adb.mock.calls.some(([, args]) => args.includes("--remove")),
        { timeout: 6000 },
      )
      .toBe(true);
    pid = "321";
    await expect.poll(() => forward, { timeout: 6000 }).toContain("_321");
    expect(
      adb.mock.calls.filter(([, args]) => args.includes("start")),
    ).toHaveLength(1);
    online = false;
    await expect.poll(() => disconnected, { timeout: 6000 }).toBe(true);
    reverse = "";
    pid = "427";
    online = true;
    await expect.poll(() => forward, { timeout: 6000 }).toContain("_427");
    expect(reverse).toContain("tcp:5173");
    expect(build).toHaveBeenCalledOnce();
    forward = "pixel tcp:38501 localabstract:other";
    reverse = "usb tcp:5173 tcp:9999";
    adb.mockClear();
    await vite.close();
    expect(adb.mock.calls.some(([, args]) => args.includes("--remove"))).toBe(
      false,
    );
  } finally {
    adb.mockReset();
  }
}, 30000);

it("restarts for project policy and QuickJS source changes while serving the same project", async () => {
  const path = join(root, "muon.json");
  const service = join(root, "service.js");
  await writeFile(service, "export default { name:'one' };");
  await start({ dev: { target: "android" } }, { server: { watch: {} } });
  await expect
    .poll(() => adb.mock.calls.filter(([, args]) => args.includes("start")))
    .toHaveLength(1);
  await writeFile(
    path,
    JSON.stringify({
      config: { channel: "new" },
      services: {
        worker: {
          runtime: "quickjs",
          entry: "service.js",
          android: {
            foregroundServiceType: "specialUse",
            specialUseSubtype: "worker",
            notification: {
              channelId: "worker",
              title: "Worker",
              text: "Working",
            },
          },
        },
      },
    }),
  );
  await expect
    .poll(() => adb.mock.calls.filter(([, args]) => args.includes("start")), {
      timeout: 5000,
    })
    .toHaveLength(2);
  expect(build.mock.calls[1]![0].values.channel).toBe("new");
  const initial = build.mock.calls[1]![0].services;
  await writeFile(service, "export default { name:'two' };");
  await expect
    .poll(() => adb.mock.calls.filter(([, args]) => args.includes("start")), {
      timeout: 5000,
    })
    .toHaveLength(3);
  expect(build.mock.calls[2]![0].services).not.toEqual(initial);
  await symlink(resolve("dist/native"), join(root, "runtime/native"), "dir");
  const config = JSON.parse(await readFile(path, "utf8"));
  config.services.worker.bytecode = true;
  await writeFile(path, JSON.stringify(config));
  await expect.poll(() => build.mock.calls.length, { timeout: 5000 }).toBe(4);
  const compiled = build.mock.calls[3]![0].services[0]!;
  expect(compiled).toMatchObject({ asset: "muon/services/worker.qbc" });
  await writeFile(service, "export default { name:'three' };");
  await expect.poll(() => build.mock.calls.length, { timeout: 5000 }).toBe(5);
  expect(build.mock.calls[4]![0].services[0]).not.toEqual(compiled);
}, 30000);

it("observes native edits made while Gradle is still assembling the APK", async () => {
  const path = join(root, "library.jar");
  await writeFile(path, "first");
  const assemble = build.getMockImplementation()!;
  build.mockImplementationOnce(async (input) => {
    await writeFile(path, "second");
    return await assemble(input);
  });
  await start(
    {
      dev: { target: "android" },
      build: { android: { libraries: ["library.jar"] } },
    },
    { server: { watch: {} } },
  );
  await expect.poll(() => build.mock.calls.length, { timeout: 4000 }).toBe(2);
});

it("shares one Android build across selected devices and isolates the CEF and Android module graphs", async () => {
  await writeFile(
    join(root, "muon.json"),
    JSON.stringify({
      plugin: {
        mode: "validate",
        plugins: [
          {
            name: "internal",
            imports: [
              {
                sources: ["main.ts"],
                allow: ["muon.environments.getRuntimeInfo"],
              },
            ],
          },
        ],
      },
    }),
  );
  const vite = await start({
    dev: {
      targets: ["cef", "android"],
      android: { serial: ["pixel", "emulator-5554"] },
    },
    build: { targets: ["android", "linux-amd64"] },
  });
  expect(desktop).toHaveBeenCalledOnce();
  await expect.poll(() => servers.length, { timeout: 5000 }).toBe(2);
  const android = servers[1]!;
  expect(android.moduleGraph).not.toBe(vite.moduleGraph);
  expect(android.config.server.https).toBeDefined();
  expect(vite.config.server.https).toBeUndefined();
  const policy = (v: ViteDevServer) =>
    getMuonVitePluginRuntimeState(
      v.config.plugins.find((p) => p.name === "muon"),
    )!.getRuntimePluginConfig();
  expect(policy(vite)).not.toEqual(policy(android));
  const permissions = policy(android);
  if (permissions?.mode !== "validate")
    throw new Error("Expected Android validate mode.");
  await expect
    .poll(() =>
      adb.mock.calls
        .filter(([, args]) => args.includes("start"))
        .map(([, args]) => args[1])
        .sort(),
    )
    .toEqual(["emulator-5554", "pixel"]);
  expect(build).toHaveBeenCalledOnce();
  expect(build.mock.calls[0]![0].pluginAccess).toMatchObject({
    mode: "validate",
    capabilities: permissions.capabilities.map(({ id }) =>
      expect.objectContaining({ id }),
    ),
  });
  expect(android.httpServer!.listening).toBe(true);
  await vite.close();
  expect(android.httpServer!.listening).toBe(false);
});
it("keeps mixed development on CEF unless Android is selected", async () => {
  await start({ build: { targets: ["linux-amd64", "android"] } });
  expect(desktop).toHaveBeenCalledOnce();
  expect(adb).not.toHaveBeenCalled();
});
it("overrides simultaneous development from the command line", async () => {
  const n = process.argv.push("--", "--muon-target=android");
  try {
    await start({ dev: { targets: ["cef", "android"] } });
    await vi.waitFor(() => expect(build).toHaveBeenCalledOnce());
    expect(desktop).not.toHaveBeenCalled();
    expect(servers).toHaveLength(1);
  } finally {
    process.argv.splice(n - 2);
  }
});

it("closes the Android Vite session and releases both transports on Ctrl+C", async () => {
  const original = adb.getMockImplementation()!;
  let reverse = "";
  let webViewRunning = false;
  let releasedWhileReconnecting = false;
  adb.mockImplementation(async (command, args) => {
    if (args.includes("start")) webViewRunning = true;
    if (args.includes("force-stop") && args.at(-1) === "dev.muon.foobar.dev")
      webViewRunning = false;
    if (args.includes("reverse") && args.includes("--remove"))
      releasedWhileReconnecting = webViewRunning;
    if (args.includes("--no-rebind"))
      reverse = "usb " + args.slice(-2).join(" ");
    if (args.includes("--list"))
      return args.includes("reverse")
        ? reverse
        : "pixel tcp:38501 localabstract:webview_devtools_remote_3245";
    return await original(command, args);
  });
  const before = process.listeners("SIGINT");
  try {
    const vite = await start({ dev: { target: "android" } });
    await expect
      .poll(() => adb.mock.calls.some(([, args]) => args.includes("tcp:0")))
      .toBe(true);
    // Deliver Ctrl+C only to this server, leaving the Vitest worker running.
    for (const notify of process.listeners("SIGINT"))
      if (!before.includes(notify)) await notify("SIGINT");
    expect(vite.httpServer!.listening).toBe(false);
    expect(releasedWhileReconnecting).toBe(false);
    expect(
      adb.mock.calls
        .filter(([, args]) => args.includes("--remove"))
        .map(([, args]) => args.at(-1))
        .sort(),
    ).toEqual(["tcp:38501", "tcp:5173"]);
    expect(process.listeners("SIGINT")).toEqual(before);
  } finally {
    adb.mockReset();
  }
});

it("does not stop a replacement process that was never attached to this session", async () => {
  const original = adb.getMockImplementation()!;
  let pid = "3245";
  adb.mockImplementation(async (command, args) =>
    args.includes("pidof") ? pid : await original(command, args),
  );
  try {
    const vite = await start({ dev: { target: "android" } });
    await expect
      .poll(() => adb.mock.calls.some(([, args]) => args.includes("tcp:0")))
      .toBe(true);
    pid = "5432";
    await vite.close();
    expect(adb.mock.calls.some(([, args]) => args.includes("force-stop"))).toBe(
      false,
    );
  } finally {
    adb.mockReset();
  }
});

it("signals only successfully started logcat processes when closing immediately after a restart", async () => {
  const failed = vi.fn();
  const started = vi.fn();
  const stream = (success: boolean) => {
    const child = Object.assign(new EventEmitter(), {
      stdout: new PassThrough(),
      stderr: new PassThrough(),
      kill: success ? started : failed,
    });
    process.nextTick(() => {
      if (success) child.emit("spawn");
      else child.emit("error", new Error("Cannot start adb"));
    });
    return child;
  };
  logcat
    .mockImplementationOnce(() => stream(true))
    .mockImplementationOnce(() => stream(false));
  const vite = await start({
    dev: { target: "android" },
    enableDebugger: false,
  });
  await vi.waitFor(() => expect(logcat).toHaveBeenCalledOnce());
  await keys.find((k) => k.key === "a")!.action!(vite);
  await vite.close();
  expect(started).toHaveBeenCalledOnce();
  expect(failed).not.toHaveBeenCalled();
});

it("keeps Files bound to the installed app and defers deployment only on a stopped device", async () => {
  const close = vi.fn(async () => {});
  openFiles.mockImplementation(async () => ({
    running: true,
    closed: Promise.resolve(),
    close,
  }));
  const android = {
    serial: ["pixel", "emulator-5554"],
    applicationId: "custom.test.dev",
  };
  const vite = await start({
    dev: { target: "android", android },
    enableDebugger: false,
  });
  const calls = (command: string, serial: string) =>
    adb.mock.calls.filter(
      ([, args]) => args[1] === serial && args.includes(command),
    );
  const press = async (key: string) =>
    await keys.find((k) => k.key === key)!.action!(vite);
  await vi.waitFor(() => expect(calls("start", "pixel")).toHaveLength(1));
  await press("f");
  await press("f");
  expect(openFiles).toHaveBeenCalledTimes(2);
  const pixel = openFiles.mock.calls.find(
    ([window]) => window.device.serial === "pixel",
  )![0];
  expect(pixel.applicationId).toBe(android.applicationId);
  await pixel.onAction!("stop", 10);
  expect(calls("force-stop", "pixel")[0]?.[1]).toEqual([
    "-s",
    "pixel",
    "shell",
    "am",
    "force-stop",
    "--user",
    "10",
    android.applicationId,
  ]);
  expect(close).not.toHaveBeenCalled();
  adb.mockClear();
  await press("i");
  expect(calls("install", "pixel")).toHaveLength(0);
  expect(calls("start", "pixel")).toHaveLength(0);
  expect(calls("install", "emulator-5554")).toHaveLength(1);
  await pixel.onAction!("start", 10);
  expect(calls("install", "pixel")).toHaveLength(1);
  expect(calls("start", "pixel")).toHaveLength(1);
  await pixel.onAction!("stop", 10);
  await press("a");
  expect(calls("start", "pixel")).toHaveLength(2);
  await vite.close();
  expect(close).toHaveBeenCalledTimes(2);
});

it("preserves a Files stop across route recovery and a Vite restart until an explicit restart", async () => {
  const original = adb.getMockImplementation()!;
  let stopped = false;
  adb.mockImplementation(async (command, args) => {
    if (args.includes("force-stop")) stopped = true;
    if (args.includes("start")) stopped = false;
    if (args.includes("pidof") && stopped)
      throw new Error("application stopped");
    return await original(command, args);
  });
  openFiles.mockImplementation(async () => ({
    running: true,
    closed: Promise.resolve(),
    close: async () => {},
  }));
  try {
    const vite = await start({
      dev: { target: "android", android: { devtools: "external" } },
    });
    const calls = (command: string) =>
      adb.mock.calls.filter(([, args]) => args.includes(command));
    await vi.waitFor(() => expect(calls("start")).toHaveLength(1));
    await keys.find((k) => k.key === "f")!.action!(vite);
    await openFiles.mock.calls[0]![0].onAction!("stop", 0);
    adb.mockClear();
    await expect
      .poll(() => calls("--no-rebind").length, { timeout: 6000 })
      .toBeGreaterThan(0);
    expect(calls("start")).toHaveLength(0);
    await vite.restart();
    await expect
      .poll(() => calls("--no-rebind").length, { timeout: 6000 })
      .toBeGreaterThan(1);
    await keys.find((k) => k.key === "f")!.action!(vite);
    expect(calls("install")).toHaveLength(0);
    expect(calls("start")).toHaveLength(0);
    await openFiles.mock.calls[1]![0].onAction!("restart", 0);
    expect(calls("start")).toHaveLength(1);
  } finally {
    adb.mockReset();
  }
}, 18000);
