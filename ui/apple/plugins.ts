// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { cp, readFile, readdir, mkdir } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { createHash } from "node:crypto";
import type { MuonPluginTarget } from "muon-plugin-sdk";
import type {
  MuonRuntimePluginConfig,
  MuonRuntimePluginEntryConfig,
} from "../common/capability.ts";
import type { MuonResolvedPluginAccessOptions } from "../common/plugin-access.ts";
import {
  stageMuonNativePlugins,
  applyMuonNativePluginCatalogs,
} from "../common/native-plugins.ts";
import { appleDestination, type AppleTarget } from "../common/targets.ts";
import { run } from "./config.ts";

const hash = async (path: string) =>
  createHash("sha256")
    .update(await readFile(path))
    .digest("hex");
const sign = async (path: string) => {
  await run("codesign", ["--force", "--sign", "-", path]);
};

/** Check every staged library against its producer before signing any plugin. */
export const signApplePlugins = async (
  entries: readonly MuonRuntimePluginEntryConfig[],
  files: ReadonlyMap<string, string>,
  signer = sign,
) => {
  for (const [name, file] of files) {
    if ((await hash(file)) !== entries.find((p) => p.name === name)?.signature)
      throw new Error("Native library changed before signing: " + name);
  }
  for (const file of files.values()) await signer(file);
  return await Promise.all(
    entries.map(async (entry) => {
      const file = files.get(entry.name);
      return file ? { ...entry, signature: await hash(file) } : entry;
    }),
  );
};

/** Copy only SDK-selected slices and commit their runtime catalog to the configuration. */
export const stageApplePlugins = async (
  target: AppleTarget,
  access: MuonResolvedPluginAccessOptions | undefined,
  policy: MuonRuntimePluginConfig,
  frameworks: string,
) => {
  const artifacts = access?.nativeArtifacts;
  if (!access || !artifacts?.size) return policy;
  const slice = appleDestination(
    target,
    process.arch,
    false,
  ) as MuonPluginTarget;
  const plugins =
    policy.plugins ??
    access.plugins.map(({ native: _native, imports: _imports, ...entry }) => ({
      ...entry,
      allow: entry.allow ?? [],
    }));
  const catalog = applyMuonNativePluginCatalogs(
    { ...policy, plugins },
    artifacts,
    slice,
    "../Frameworks/Plugins",
  );
  if (target !== "ios") {
    const directory = join(frameworks, "Plugins");
    const files = await stageMuonNativePlugins(artifacts, slice, directory);
    const signed = await signApplePlugins(catalog.plugins!, files);
    const primary = new Set(files.values());
    for (const name of await readdir(directory)) {
      const file = join(directory, name);
      if (!primary.has(file)) await sign(file);
    }
    return { ...catalog, plugins: signed };
  }
  const { path: _path, ...mobile } = catalog;
  await mkdir(frameworks, { recursive: true });
  const names = new Set<string>();
  const staged = await Promise.all(
    mobile.plugins!.map(async (entry) => {
      const artifact = artifacts.get(entry.name)?.targets[slice];
      if (!artifact) return entry;
      const source = dirname(artifact.library);
      const name = basename(artifact.library);
      if (
        !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) ||
        basename(source) !== name + ".framework" ||
        names.has(name)
      )
        throw new Error("Invalid or duplicate iOS framework: " + name);
      names.add(name);
      if (artifact.dependencies.length)
        throw new Error(
          "iOS plugin dependencies must be linked into the framework: " + name,
        );
      const path = join(frameworks, basename(source));
      await cp(source, path, {
        recursive: true,
        filter: async (file) =>
          file === source || ["Info.plist", name].includes(basename(file)),
      });
      if ((await hash(join(path, name))) !== entry.signature)
        throw new Error("iOS framework changed before signing: " + name);
      return { ...entry, framework: name };
    }),
  );
  for (const name of names) await sign(join(frameworks, name + ".framework"));
  return { ...mobile, plugins: staged };
};
