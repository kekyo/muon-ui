// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { once } from "node:events";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { WebSocket } from "ws";
import { expect, it, vi } from "vitest";
import { startFileServer } from "../android/file-server.ts";
import { resolveFileLaunch } from "../android/file-command.ts";

it("allows only the bundled file browser with its own session secret", async () => {
  const root = await mkdtemp(join(tmpdir(), "muon-files-server-"));
  await writeFile(join(root, "one"), "ok");
  const control = vi.fn(async () => "stopped" as const);
  const server = await startFileServer({
    root,
    model: "Pixel",
    target: {
      serial: "one",
      executable: "unused",
      applicationId: "org.example.dev",
      user: 0,
    },
    control,
    warn: vi.fn(),
  });
  const connect = async (url: string, origin: string) => {
    const ws = new WebSocket(url, { origin });
    await once(ws, "open");
    return ws;
  };
  try {
    await expect(
      connect(server.url, "https://localhost:5173"),
    ).rejects.toThrow();
    await expect(connect(server.url + "x", "asset://main")).rejects.toThrow();
    const ws = await connect(server.url, "asset://main");
    const request = async (message: object) => {
      ws.send(JSON.stringify({ id: 1, ...message }));
      return JSON.parse(String((await once(ws, "message"))[0]));
    };
    expect((await request({ action: "info" })).value).toMatchObject({
      root,
      model: "Pixel",
      serial: "one",
      applicationId: "org.example.dev",
    });
    expect(
      (await request({ action: "list", side: "local", path: root })).value,
    ).toEqual([expect.objectContaining({ name: "one", size: 2 })]);
    expect(
      (await request({ action: "shell", command: "pwd" })).error,
    ).toBeTruthy();
    expect(
      (await request({ action: "remove", side: "bogus", path: root })).error,
    ).toBeTruthy();
    expect(control).not.toHaveBeenCalled();
    await expect(connect(server.url, "asset://main")).rejects.toThrow();
    ws.close();
  } finally {
    await server.close();
    await rm(root, { recursive: true, force: true });
  }
});

it("selects a configured development app or a named debug app without Gradle or installing", async () => {
  const root = await mkdtemp(join(tmpdir(), "muon-files-options-"));
  try {
    await writeFile(
      join(root, "package.json"),
      JSON.stringify({ name: "test-app" }),
    );
    await writeFile(
      join(root, "muon.json"),
      JSON.stringify({
        android: {
          applicationId: "test.files",
          sdkPath: "tools",
          minSdk: 30,
          abis: ["x86_64"],
        },
      }),
    );
    const options = {
      target: "android",
      appId: undefined,
      muonAvd: undefined,
      muonSelectDevice: false,
    };
    const build = { packageDirectory: resolve("../core") };
    const project = {
      root,
      pluginOptions: { build, dev: { android: { serial: "phone" } } },
    };
    expect(await resolveFileLaunch(project, options)).toMatchObject({
      applicationId: "test.files.dev",
      selection: {
        serial: "phone",
        minSdk: 30,
        abis: ["x86_64"],
        sdkPath: join(root, "tools"),
      },
    });
    const custom = {
      root,
      pluginOptions: {
        build,
        dev: { android: { applicationId: "test.custom", avd: "virtual" } },
      },
    };
    expect((await resolveFileLaunch(custom, options)).applicationId).toBe(
      "test.custom",
    );
    expect(
      await resolveFileLaunch(project, {
        ...options,
        appId: "test.files",
        muonAvd: "specific",
      }),
    ).toMatchObject({
      applicationId: "test.files",
      selection: { avd: "specific", serial: undefined },
    });
    await expect(
      resolveFileLaunch(project, { ...options, target: "cef" }),
    ).rejects.toThrow(/android/i);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("keeps reporting status while offline and cleans up a partial upload on reconnect", async () => {
  const root = await mkdtemp(join(tmpdir(), "muon-files-disconnect-"));
  const remote = join(root, "phone");
  const adb = join(root, "adb");
  const offline = join(root, "offline");
  await mkdir(remote);
  await writeFile(join(root, "empty"), "");
  await writeFile(join(remote, "empty"), "original");
  // Simulate losing the device after creating the temporary file.
  await writeFile(
    adb,
    `#!/bin/sh
set -eu
[ ! -f "${offline}" ] || exit 1
cd "${remote}"
shift 4
run_as() { shift; "$@"; }
eval "run_as \${*#run-as }"
case "$*" in
  *'set -C; cat'*) touch "${offline}"; exit 1;;
esac
`,
    { mode: 0o700 },
  );
  let connected = false;
  const server = await startFileServer({
    root,
    model: "emu",
    target: {
      executable: adb,
      user: 0,
      serial: "phone",
      applicationId: "example.app",
    },
    control: async () => (connected ? "stopped" : "disconnected"),
    warn: vi.fn(),
  });
  try {
    const ws = new WebSocket(server.url, { origin: "asset://main" });
    await once(ws, "open");
    const request = async (message: object) => {
      ws.send(JSON.stringify({ id: 1, ...message }));
      return JSON.parse(String((await once(ws, "message"))[0]));
    };
    const result = await request({
      action: "transfer",
      transfer: {
        from: "local",
        source: root,
        destination: "/",
        names: ["empty"],
        overwrite: true,
      },
    });
    expect(result.error).toBeTruthy();
    expect(await readdir(remote)).toHaveLength(2);
    expect(await request({ action: "status" })).toMatchObject({
      value: "disconnected",
    });
    await rm(offline);
    connected = true;
    expect(await request({ action: "status" })).toMatchObject({
      value: "stopped",
    });
    expect(await readdir(remote)).toEqual(["empty"]);
    expect(await readFile(join(remote, "empty"), "utf8")).toBe("original");
    ws.close();
  } finally {
    await server.close();
    await rm(root, { recursive: true, force: true });
  }
});
