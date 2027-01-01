// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { spawn } from "node:child_process";
import { once } from "node:events";
import { access, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { runAndroidCommand } from "./command.ts";

const properties = async (path: string) => {
  const values = new Map<string, string>();
  for (const line of (await readFile(path, "utf8")).split(/\r?\n/u)) {
    const separator = line.indexOf("=");
    if (separator > 0)
      values.set(
        line.slice(0, separator).trim(),
        line.slice(separator + 1).trim(),
      );
  }
  return values;
};

const readAvd = async (sdkPath: string, directory: string, name: string) => {
  try {
    const location = await properties(join(directory, name + ".ini"));
    const path =
      location.get("path") ??
      resolve(directory, "..", location.get("path.rel") ?? "");
    const config = await properties(join(path, "config.ini"));
    const image = config.get("image.sysdir.1");
    if (!image) return undefined;
    const base = resolve(sdkPath, image);
    await access(join(base, "system.img"));
    const metadata = await properties(join(base, "source.properties"));
    const abi = metadata.get("SystemImage.Abi") ?? config.get("abi.type");
    const api = Number(
      metadata.get("AndroidVersion.ApiLevel") ??
        location.get("target")?.replace(/^android-/u, ""),
    );
    if (!abi || !Number.isFinite(api)) return undefined;
    const codeName = metadata.get("AndroidVersion.CodeName");
    const preview =
      Number(metadata.get("AndroidVersion.PreviewSdkInt")) > 0 ||
      Boolean(metadata.get("AndroidVersion.BetaVersion")) ||
      Boolean(codeName && codeName !== "REL");
    return { name, api, abi, preview };
  } catch {
    // -list-avds can still include entries after deleting an AVD or its image.
    return undefined;
  }
};

const executable = (sdkPath: string) => join(sdkPath, "emulator", "emulator");

/**
 * Finds installed AVDs compatible with this APK.
 * @param input SDK, working directory and installation requirements.
 * @returns Stable target matches, other stable images and previews, in preference order.
 */
export const listAndroidAvds = async (input: {
  sdkPath: string;
  root: string;
  abis: readonly string[];
  minSdk: number;
  targetSdk: number;
}) => {
  let output: string;
  try {
    output = await runAndroidCommand(
      executable(input.sdkPath),
      ["-list-avds"],
      input.root,
      process.env,
      undefined,
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  const home =
    process.env.ANDROID_EMULATOR_HOME ||
    process.env.ANDROID_USER_HOME ||
    join(homedir(), ".android");
  const directory = process.env.ANDROID_AVD_HOME || join(home, "avd");
  const names = output
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter((line) => /^[\w.-]+$/u.test(line));
  const candidates = await Promise.all(
    names.map((name) => readAvd(input.sdkPath, directory, name)),
  );
  // Newer images can have a minor API level (e.g. 37.2).
  const matches = (api: number) => Number(Math.floor(api) === input.targetSdk);
  return candidates
    .filter((avd) => avd !== undefined)
    .filter(({ abi, api }) => input.abis.includes(abi) && api >= input.minSdk)
    .sort(
      (a, b) =>
        Number(a.preview) - Number(b.preview) ||
        matches(b.api) - matches(a.api) ||
        b.api - a.api ||
        a.name.localeCompare(b.name, "en"),
    );
};

/**
 * Starts the emulator independently of Vite so a later dev session can reuse it.
 * @param sdkPath Validated Android SDK directory.
 * @param root Project working directory.
 * @param name Selected AVD name from the local catalog.
 * @returns The child process for early exit detection during boot.
 */
export const launchAndroidAvd = async (
  sdkPath: string,
  root: string,
  name: string,
) => {
  const child = spawn(executable(sdkPath), ["-avd", name], {
    cwd: root,
    detached: true,
    stdio: "ignore",
  });
  await once(child, "spawn");
  child.unref();
  return child;
};
