// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { EventEmitter } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { selectAndroidDevices } from "../android/devices.ts";

const { run, launch, question } = vi.hoisted(() => ({
  run: vi.fn(),
  launch: vi.fn(),
  question: vi.fn(),
}));
vi.mock("../android/command.ts", () => ({ runAndroidCommand: run }));
vi.mock("node:child_process", () => ({ spawn: launch }));
vi.mock("node:readline/promises", () => ({
  createInterface: () => ({ question, close: vi.fn() }),
}));

let root: string;
let connected: string;
let names: string[];
let running: string;
const tty = Object.getOwnPropertyDescriptor(process.stdin, "isTTY");
const interactive = (enabled: boolean) =>
  Object.defineProperty(process.stdin, "isTTY", {
    value: enabled,
    configurable: true,
  });

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "muon-avd-test-"));
  vi.stubEnv("ANDROID_AVD_HOME", root);
  vi.stubEnv("ANDROID_SERIAL", undefined);
  interactive(true);
  names = [];
  running = "";
  connected = "";
  run.mockImplementation(async (_file: string, args: string[]) => {
    if (args[0] === "-list-avds") return names.join("\n");
    if (args[0] === "devices") return "List of devices attached\n" + connected;
    if (args.includes("emu")) return running + "\nOK\n";
    if (args.includes("sys.boot_completed")) return "1";
    return "";
  });
  launch.mockImplementation((_file: string, args: string[]) => {
    running = args[1]!;
    connected = "pixel device model:Pixel\nemulator-5556 device model:emu";
    const child = Object.assign(new EventEmitter(), {
      exitCode: null,
      signalCode: null,
      unref: vi.fn(),
    });
    queueMicrotask(() => child.emit("spawn"));
    return child;
  });
});
afterEach(async () => {
  if (tty) Object.defineProperty(process.stdin, "isTTY", tty);
  else Reflect.deleteProperty(process.stdin, "isTTY");
  vi.unstubAllEnvs();
  vi.resetAllMocks();
  await rm(root, { recursive: true, force: true });
});

const avd = async (
  name: string,
  api: number,
  abi = "x86_64",
  preview = false,
) => {
  names.push(name);
  const directory = join(root, name + ".avd");
  const image = "system-images/" + name;
  await mkdir(directory);
  await mkdir(join(root, image), { recursive: true });
  await writeFile(
    join(root, name + ".ini"),
    "path=" + directory + "\ntarget=android-" + api,
  );
  await writeFile(
    join(directory, "config.ini"),
    "image.sysdir.1=" + image + "/\nabi.type=" + abi,
  );
  await writeFile(join(root, image, "system.img"), "image");
  await writeFile(
    join(root, image, "source.properties"),
    "AndroidVersion.ApiLevel=" +
      api +
      "\nAndroidVersion.PreviewSdkInt=" +
      Number(preview),
  );
};

const select = (
  options: Partial<Parameters<typeof selectAndroidDevices>[0]> = {},
) =>
  selectAndroidDevices({
    sdkPath: root,
    root,
    serial: undefined,
    avd: undefined,
    selectDevice: false,
    minSdk: 28,
    targetSdk: 35,
    abis: ["x86_64"],
    info: vi.fn(),
    ...options,
  });

it("filters incompatible, stale and missing images and waits for the chosen AVD, not a new USB device", async () => {
  names.push("stale");
  await avd("old", 26);
  await avd("phone", 35, "arm64-v8a");
  await avd("removed", 34);
  await rm(join(root, "system-images/removed/system.img"));
  await avd("ready", 35);
  interactive(false);
  const devices = await select();
  expect(launch).toHaveBeenCalledWith(
    join(root, "emulator/emulator"),
    ["-avd", "ready"],
    expect.objectContaining({ detached: true }),
  );
  expect(devices.map((d) => d.serial)).toEqual(["emulator-5556"]);
  expect(run.mock.calls.map(([, args]) => args)).toContainEqual([
    "-s",
    "emulator-5556",
    "shell",
    "getprop",
    "sys.boot_completed",
  ]);
  expect(question).not.toHaveBeenCalled();
});

it("ranks stable target matches first, remembers the choice per project, and offers reselection", async () => {
  await avd("preview", 38, "x86_64", true);
  await avd("older", 33);
  await avd("new", 37);
  await avd("zeta", 35);
  await avd("alpha", 35);
  question.mockResolvedValueOnce("3").mockResolvedValueOnce("");
  await select();
  expect(question.mock.calls[0]![0]).toMatch(
    /alpha.*zeta.*new.*older.*preview/s,
  );
  expect(running).toBe("new");
  connected = "";
  await select();
  expect(question).toHaveBeenCalledOnce();
  expect(running).toBe("new");
  await select({ selectDevice: true });
  expect(question).toHaveBeenCalledTimes(2);
  expect(running).toBe("alpha");
  connected = "";
  interactive(false);
  await expect(select({ root: join(root, "another-project") })).rejects.toThrow(
    /dev.android.avd/,
  );
  names = names.filter((name) => name !== "alpha");
  await expect(select()).rejects.toThrow(/dev.android.avd/);
});

it("reuses an explicitly named running AVD even when USB and ANDROID_SERIAL are present", async () => {
  vi.stubEnv("ANDROID_SERIAL", "pixel");
  await avd("ready", 35);
  connected = "pixel device model:Pixel\nemulator-5580 device model:emu";
  running = "ready";
  const devices = await select({ avd: "ready" });
  expect(devices[0]?.serial).toBe("emulator-5580");
  expect(launch).not.toHaveBeenCalled();
  await expect(select({ avd: "missing" })).rejects.toThrow(/missing/);
});

it("does not silently replace an unavailable or unauthorized device", async () => {
  await avd("ready", 35);
  await expect(select({ serial: "missing" })).rejects.toThrow(/missing/);
  connected = "pixel unauthorized";
  await expect(select()).rejects.toThrow(/Authorize/);
  connected = "pixel offline";
  await expect(select()).rejects.toThrow(/offline/);
  expect(launch).not.toHaveBeenCalled();
});

it("reports an empty catalog, non-interactive ambiguity and contradictory settings", async () => {
  await expect(select()).rejects.toThrow(/No compatible Android/);
  await avd("first", 35);
  await avd("second", 36);
  interactive(false);
  await expect(select()).rejects.toThrow(/dev.android.avd/);
  await expect(select({ serial: "pixel", avd: "first" })).rejects.toThrow(
    /serial.*avd/,
  );
  expect(launch).not.toHaveBeenCalled();
});
