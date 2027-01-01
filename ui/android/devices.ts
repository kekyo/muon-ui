// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { setTimeout as delay } from "node:timers/promises";
import { launchAndroidAvd, listAndroidAvds } from "./avd.ts";
import { runAndroidCommand } from "./command.ts";

interface Device {
  serial: string;
  model: string;
  state: string;
}

interface Selection {
  sdkPath: string;
  root: string;
  serial: string | readonly string[] | undefined;
  avd: string | undefined;
  selectDevice: boolean;
  minSdk: number;
  targetSdk: number;
  abis: readonly string[];
  info: (message: string) => void;
}

type Adb = (...args: string[]) => Promise<string>;

const listDevices = async (run: Adb): Promise<Device[]> => {
  const devices: Device[] = [];
  for (const row of (await run("devices", "-l")).split(/\r?\n/u)) {
    const match =
      /^(\S+)\s+(device|offline|unauthorized|no\s+permissions|recovery|bootloader)\b/u.exec(
        row,
      );
    if (match)
      devices.push({
        serial: match[1]!,
        state: match[2]!.split(" ")[0]!,
        model: /model:(\S+)/u.exec(row)?.[1]?.replaceAll("_", " ") ?? match[1]!,
      });
  }
  return devices;
};

const describe = ({ model, serial }: Device) => `${model} (${serial})`;

const chooseIndex = async (labels: string[], includeAvds: boolean) => {
  if (labels.length === 1) return 0;
  const list = labels.map((label, i) => `${i + 1}. ${label}`).join("\n");
  if (!process.stdin.isTTY)
    throw new Error(
      (includeAvds
        ? "Multiple Android devices or AVDs. Set dev.android.avd or dev.android.serial."
        : "Multiple Android devices. Set ANDROID_SERIAL or dev.android.serial.") +
        "\n" +
        list,
    );
  const prompt = createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  try {
    const answer = await prompt.question(
      list + "\nSelect an Android device" + (includeAvds ? " [1]" : "") + ": ",
    );
    const index = Number(answer.trim() || (includeAvds ? "1" : "")) - 1;
    if (!labels[index]) throw new Error("Invalid Android device selection.");
    return index;
  } finally {
    prompt.close();
  }
};

const chooseDevice = async (
  devices: Device[],
  serial: string | undefined,
): Promise<Device> => {
  const ready = devices.filter((d) => d.state === "device");
  const chosen =
    serial === undefined
      ? (ready[0] ?? devices[0])
      : devices.find((d) => d.serial === serial);
  if (!chosen)
    throw new Error(
      `No Android device${serial ? " " + serial : ""} connected. Enable USB debugging and check adb devices.`,
    );
  if (chosen.state === "unauthorized")
    throw new Error(`Authorize USB debugging on ${chosen.serial} and retry.`);
  if (chosen.state === "no")
    throw new Error(
      `ADB: no permissions for ${chosen.serial}. Check udev rules (Ubuntu: android-sdk-platform-tools-common) and reconnect.`,
    );
  if (chosen.state !== "device")
    throw new Error(`Android device ${chosen.serial} is ${chosen.state}.`);
  if (!serial && ready.length > 1)
    return ready[await chooseIndex(ready.map(describe), false)]!;
  return chosen;
};

const runningAvds = async (devices: Device[], run: Adb) => {
  const running = new Map<string, Device>();
  for (const device of devices) {
    if (device.state !== "device" || !/^emulator-\d+$/u.test(device.serial))
      continue;
    try {
      const output = await run("-s", device.serial, "emu", "avd", "name");
      const name = output.trim().split(/\r?\n/u)[0];
      if (name) running.set(name, device);
    } catch {
      // ADB can discover a booting emulator before its console responds.
    }
  }
  return running;
};

const bootAvd = async (
  input: Selection,
  name: string,
  active: Device | undefined,
  run: Adb,
) => {
  input.info(`muon Android: ${active ? "Reusing" : "Starting"} AVD ${name}`);
  const child = active
    ? undefined
    : await launchAndroidAvd(input.sdkPath, input.root, name);
  const deadline = Date.now() + 180_000;
  let device = active;
  do {
    if (child && (child.exitCode !== null || child.signalCode !== null))
      throw new Error(
        `Android Emulator exited before AVD ${name} booted (${child.signalCode ?? child.exitCode}). Check emulator -avd ${name}.`,
      );
    // Another device can appear while the emulator starts. Only use this AVD.
    device ??= (await runningAvds(await listDevices(run), run)).get(name);
    if (device) {
      try {
        if (
          (
            await run(
              "-s",
              device.serial,
              "shell",
              "getprop",
              "sys.boot_completed",
            )
          ).trim() === "1"
        )
          return device;
      } catch {
        // A transport can briefly disconnect during boot.
        device = undefined;
      }
    }
    await delay(1000);
  } while (Date.now() < deadline);
  throw new Error(`Timed out waiting for Android AVD ${name} to boot.`);
};

const chooseAvdOrDevice = async (
  input: Selection,
  devices: Device[],
  run: Adb,
) => {
  const avds = await listAndroidAvds(input);
  const running = await runningAvds(devices, run);
  if (input.avd !== undefined) {
    if (!avds.some(({ name }) => name === input.avd))
      throw new Error(
        `No compatible Android AVD named "${input.avd}". Check emulator -list-avds, API level and ABI.`,
      );
    return await bootAvd(input, input.avd, running.get(input.avd), run);
  }
  if (!avds.length) {
    if (devices.length) return await chooseDevice(devices, undefined);
    throw new Error(
      `No compatible Android device or AVD. Connect a device or install Android Emulator and create an AVD (API >= ${input.minSdk}, ${input.abis.join(" or ")}).`,
    );
  }
  const directory = join(input.root, ".muon/development/android");
  const history = join(directory, "last-avd");
  let selected: string | undefined;
  if (!input.selectDevice) {
    try {
      const last = (await readFile(history, "utf8")).trim();
      selected = avds.find(({ name }) => name === last)?.name;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  if (!selected) {
    const extra = devices.filter(
      (device) =>
        device.state === "device" &&
        !avds.some(({ name }) => running.get(name) === device),
    );
    const labels = avds.map(
      ({ name, api, abi, preview }, i) =>
        `${name} (API ${api}${preview ? " preview" : ""}, ${abi})` +
        (running.has(name) ? " (running)" : "") +
        (i === 0 ? " (recommended)" : ""),
    );
    const index = await chooseIndex([...labels, ...extra.map(describe)], true);
    if (index >= avds.length) return extra[index - avds.length]!;
    selected = avds[index]!.name;
  }
  const device = await bootAvd(input, selected, running.get(selected), run);
  await mkdir(directory, { recursive: true });
  await writeFile(history, selected + "\n");
  return device;
};

/**
 * Resolves the selected devices and scopes each command runner to its serial.
 * @param input Project, SDK, APK requirements and explicit device preferences.
 * @returns Devices in selection order with bound command runners.
 */
export const selectAndroidDevices = async (input: Selection) => {
  if (input.avd !== undefined && input.serial !== undefined)
    throw new Error("Specify either dev.android.serial or dev.android.avd.");
  const executable = join(input.sdkPath, "platform-tools", "adb");
  const run: Adb = (...args) =>
    runAndroidCommand(executable, args, input.root, process.env, undefined);
  const devices = await listDevices(run);
  const requested = input.serial ?? process.env.ANDROID_SERIAL;
  const bind = (device: Device) => ({
    ...device,
    executable,
    adb: (...args: string[]) => run("-s", device.serial, ...args),
  });
  if (
    input.avd !== undefined ||
    input.selectDevice ||
    (!devices.length && requested === undefined)
  )
    return [bind(await chooseAvdOrDevice(input, devices, run))];
  const serials =
    typeof requested === "string" || requested === undefined
      ? [requested]
      : [...new Set(requested)];
  if (
    !serials.length ||
    serials.some(
      (id) => id !== undefined && (typeof id !== "string" || !id.trim()),
    )
  )
    throw new Error("dev.android.serial requires at least one device serial.");
  return await Promise.all(
    serials.map(async (id) => bind(await chooseDevice(devices, id))),
  );
};

/** One selected Android transport with a serial-bound command runner. */
export type AndroidDevelopmentDevice = Awaited<
  ReturnType<typeof selectAndroidDevices>
>[number];
