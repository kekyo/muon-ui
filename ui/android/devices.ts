// muon - Multi-platform GUI application framework that uses CEF as its backend
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { runAndroidCommand } from "./command.ts";

interface Device {
  serial: string;
  model: string;
  state: string;
}

const chooseDevice = async (
  devices: Device[],
  serial: string | undefined,
): Promise<Device> => {
  const ready = devices.filter((d) => d.state === "device");
  let chosen =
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
  if (!serial && ready.length > 1) {
    const list = ready
      .map(({ serial, model }, i) => `${i + 1}. ${model} (${serial})`)
      .join("\n");
    if (!process.stdin.isTTY)
      throw new Error(
        "Multiple Android devices. Set ANDROID_SERIAL or dev.android.serial.\n" +
          list,
      );
    const prompt = createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    try {
      chosen =
        ready[
          Number(await prompt.question(list + "\nSelect an Android device: ")) -
            1
        ];
      if (!chosen) throw new Error("Invalid Android device selection.");
    } finally {
      prompt.close();
    }
  }
  return chosen;
};

/**
 * Resolves the selected devices and scopes each command runner to its serial.
 * @param sdkPath Validated SDK directory.
 * @param root Application directory.
 * @param serial Optional explicit serial or list, ahead of ANDROID_SERIAL.
 * @returns Devices in selection order with bound command runners.
 */
export const selectAndroidDevices = async (
  sdkPath: string,
  root: string,
  serial: string | readonly string[] | undefined,
) => {
  const executable = join(sdkPath, "platform-tools", "adb");
  const run = (...args: string[]) =>
    runAndroidCommand(executable, args, root, process.env, undefined);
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
  const requested = serial ?? process.env.ANDROID_SERIAL;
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
    serials.map(async (id) => {
      const device = await chooseDevice(devices, id);
      return {
        ...device,
        executable,
        adb: (...args: string[]) => run("-s", device.serial, ...args),
      };
    }),
  );
};

/** One selected Android transport with a serial-bound command runner. */
export type AndroidDevelopmentDevice = Awaited<
  ReturnType<typeof selectAndroidDevices>
>[number];
