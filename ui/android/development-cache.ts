// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import type { MuonServiceInputObserver } from "../common/service-inputs.ts";
import {
  createMuonCapabilityModuleResolver,
  type MuonCapabilityOptions,
} from "../common/capability.ts";
import {
  buildAndroidApplication,
  type MuonAndroidApplicationInput,
  type MuonAndroidApplicationResult,
} from "./build.ts";

const digest = (value: Buffer | string) =>
  createHash("sha256").update(value).digest("hex");
const readMetadata = async (path: string) => {
  try {
    return JSON.parse(await readFile(path, "utf8")) as Record<string, unknown>;
  } catch {
    // A missing or interrupted write is a cache miss.
    return undefined;
  }
};

/**
 * Keeps the virtual modules and a reused APK on the same random capability IDs.
 * @param root Application root.
 * @param options Resolved Android imports and catalog including importer restrictions.
 * @returns A resolver with fresh IDs whenever the policy changes.
 */
export const androidDevelopmentResolver = async (
  root: string,
  options: MuonCapabilityOptions,
) => {
  const path = join(root, ".muon/development/android/capabilities.json");
  const policy = digest(JSON.stringify(options));
  const cache = await readMetadata(path);
  const ids = cache?.ids;
  if (
    cache?.policy === policy &&
    Array.isArray(ids) &&
    ids.length === (options.imports?.length ?? 0) &&
    new Set(ids).size === ids.length &&
    ids.every(
      (value) => typeof value === "string" && /^cap-[0-9a-f]{32}$/u.test(value),
    )
  )
    return createMuonCapabilityModuleResolver(root, options, ids);
  const resolver = createMuonCapabilityModuleResolver(root, options);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(
    path,
    JSON.stringify({
      policy,
      ids: resolver
        .getRuntimePluginConfig()
        .capabilities.map((entry) => entry.id),
    }),
    { mode: 0o600 },
  );
  return resolver;
};

const fingerprint = async (
  input: MuonAndroidApplicationInput,
  onInput: MuonServiceInputObserver,
) => {
  // Only packaged inputs belong to this key. In particular, never serialize the
  // process environment or hash Vite's HTML, scripts or other live assets.
  const {
    environment: _environment,
    output: _output,
    services,
    ...settings
  } = input;
  // Keep the asset extension in the key and hash the exact packaged bytes.
  // Serializing a Buffer as an array would expand a large service several times.
  const hash = createHash("sha256").update(
    JSON.stringify({
      ...settings,
      services: services.map((service) =>
        service.runtime === "quickjs"
          ? { ...service, bundle: digest(service.bundle) }
          : service,
      ),
    }),
  );
  const files = new Set(input.libraries);
  if (input.icon) files.add(input.icon);
  if (input.web?.documentStartScript) files.add(input.web.documentStartScript);
  for (const module of [
    ...input.plugins,
    ...input.services.filter((service) => service.runtime === "native"),
    ...input.services.flatMap((service) =>
      service.runtime === "quickjs" ? service.plugins : [],
    ),
  ]) {
    for (const abi of input.abis) {
      const file = module.libraries[abi];
      if (file) files.add(file);
      for (const dependency of module.dependencies?.[abi] ?? [])
        files.add(dependency);
    }
  }
  if (input.androidNotifications.smallIcon)
    files.add(input.androidNotifications.smallIcon);
  for (const path of files) onInput({ kind: "file", path });
  const components = async (path: string) => {
    for (const entry of await readdir(path, { withFileTypes: true })) {
      const child = join(path, entry.name);
      if (entry.isDirectory()) await components(child);
      else files.add(child);
    }
  };
  await components(input.componentsDirectory);
  for (const file of [...files].sort())
    hash.update(JSON.stringify([file, digest(await readFile(file))]));
  return hash.digest("hex");
};

/**
 * Builds the hosted debug APK only if its packaged inputs or APK bytes changed.
 * @param input Validated APK contents.
 * @param force Ignore any matching cached artifact for an explicit rebuild.
 * @param onInput Records native dependencies for the running development session.
 * @param beforeBuild Starts observing inputs before handing control to Gradle.
 * @returns An APK in this project's own development output directory.
 */
export const developmentApk = async (
  input: MuonAndroidApplicationInput,
  force: boolean,
  onInput: MuonServiceInputObserver,
  beforeBuild: () => Promise<void>,
): Promise<MuonAndroidApplicationResult> => {
  const key = await fingerprint(input, onInput);
  await beforeBuild();
  const path = join(dirname(input.outputDirectory), "metadata.json");
  const cache = await readMetadata(path);
  if (
    !force &&
    cache?.key === key &&
    typeof cache.apk === "string" &&
    cache.apk.endsWith(".apk") &&
    basename(cache.apk) === cache.apk
  ) {
    const packagePath = join(input.outputDirectory, cache.apk);
    try {
      if (digest(await readFile(packagePath)) === cache.sha256)
        return {
          target: "android",
          packagePath,
          projectDirectory: input.projectDirectory,
          variant: "debug",
          abis: input.abis,
          applicationId: input.applicationId,
          versionCode: input.versionCode,
          versionName: input.versionName,
          signing: "debug",
        };
    } catch {
      // A cleaned or incomplete artifact must be built again.
    }
  }
  const result = await buildAndroidApplication(input);
  await writeFile(
    path,
    JSON.stringify({
      key,
      apk: basename(result.packagePath),
      sha256: digest(await readFile(result.packagePath)),
    }),
  );
  return result;
};

/**
 * Compares the installed base APK with the host artifact without changing app data.
 * @param adb Device-scoped command runner.
 * @param result APK selected for deployment.
 * @returns False for missing packages or devices that cannot report a checksum.
 */
export const isInstalled = async (
  adb: (...args: string[]) => Promise<string>,
  result: MuonAndroidApplicationResult,
) => {
  try {
    const output = await adb("shell", "pm", "path", result.applicationId);
    const path = /^package:(\/data\/app\/[\w.~=+\/-]+\/base\.apk)\r?$/mu.exec(
      output,
    )?.[1];
    if (!path) return false;
    const installed = await adb("shell", "sha256sum", path);
    return (
      installed.trim().split(/\s+/u)[0] ===
      digest(await readFile(result.packagePath))
    );
  } catch {
    return false;
  }
};
