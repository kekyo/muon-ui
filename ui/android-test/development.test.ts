// muon - Multi-platform GUI application framework that uses CEF as its backend
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer, type ViteDevServer, type InlineConfig } from "vite";
import { X509Certificate } from "node:crypto";
import { get } from "node:https";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import muon, { type MuonVitePluginOptions } from "../common/vite.ts";
import type { MuonAndroidApplicationInput } from "../android/build.ts";

const { build, adb } = vi.hoisted(() => ({
  build: vi.fn(async (input: MuonAndroidApplicationInput) => {
    await mkdir(input.outputDirectory, { recursive: true });
    const packagePath = join(input.outputDirectory, "app.apk");
    await writeFile(packagePath, "apk");
    return { packagePath, applicationId: input.applicationId };
  }),
  adb: vi.fn(
    async (_command: string, args: readonly string[]): Promise<string> =>
      args[0] === "devices"
        ? "List of devices attached\npixel\tdevice model:Pixel_6\nemulator-5554\tdevice model:emu\n"
        : "Success",
  ),
}));
vi.mock("../android/build.ts", () => ({ buildAndroidApplication: build }));
vi.mock("../android/command.ts", () => ({ runAndroidCommand: adb }));
vi.mock("../android/toolchain.ts", () => ({
  prepareAndroid: async () => ({ sdkPath: "/sdk" }),
}));

let root: string;
let server: ViteDevServer | undefined;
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
    plugins: [muon(options)],
  });
  await server.listen();
  return server;
};
beforeEach(async () => {
  vi.stubEnv("ANDROID_SERIAL", "pixel");
  root = await mkdtemp(join(tmpdir(), "muon-android-dev-"));
  vi.stubEnv("XDG_CACHE_HOME", join(root, ".test-cache"));
  await mkdir(join(root, "dist"));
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
  vi.clearAllMocks();
  await rm(root, { force: true, recursive: true });
});

it("starts the selected device with a separate development APK for an Android-only project", async () => {
  await start({
    build: { targets: ["android"] },
    dev: { config: { channel: "development" } },
  });
  await vi.waitFor(() =>
    expect(adb.mock.calls.some(([, args]) => args.includes("start"))).toBe(
      true,
    ),
  );
  expect(build.mock.calls[0]?.[0]).toMatchObject({
    applicationId: "dev.muon.foobar.dev",
    variant: "debug",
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
it("selects Android for development independently of mixed build targets", async () => {
  await start({
    build: { targets: ["android", "linux-amd64"] },
    dev: {
      target: "android",
      android: { serial: "emulator-5554", applicationId: "org.example.test" },
    },
  });
  await vi.waitFor(() => expect(build).toHaveBeenCalledOnce());
  expect(build.mock.calls[0]![0].applicationId).toBe("org.example.test");
  expect(
    adb.mock.calls.find(([, args]) => args.includes("install"))?.[1][1],
  ).toBe("emulator-5554");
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
  await vi.waitFor(() => expect(build).toHaveBeenCalledOnce());
  const input = build.mock.calls[0]![0];
  expect(input.startPage).toBe("https://localhost:5173/app/");
  expect(input.pluginAccess.enabled).toBe(true);
  const address = vite.httpServer!.address() as AddressInfo;
  expect(adb).toHaveBeenCalledWith(
    expect.anything(),
    [
      "-s",
      "pixel",
      "reverse",
      "--no-rebind",
      "tcp:5173",
      "tcp:" + address.port,
    ],
    root,
    expect.anything(),
    undefined,
  );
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
  await vi.waitFor(() => expect(build).toHaveBeenCalledOnce());
  expect(build.mock.calls[0]![0].pluginAccess.enabled).toBe(false);
  expect(adb.mock.calls.map(([, args]) => args)).toContainEqual([
    "-s",
    "pixel",
    "reverse",
    "--no-rebind",
    "tcp:23960",
    "tcp:25965",
  ]);
});
