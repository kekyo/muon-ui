// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { createHash } from "node:crypto";
import { basename, dirname, join } from "node:path";
import {
  mkdir,
  readFile,
  readdir,
  writeFile,
  copyFile,
  rename,
  rm,
} from "node:fs/promises";
import { resolveMuonServices } from "../common/service-config.ts";
import { stageMuonDesktopServices } from "../cef/services.ts";
import type { MuonBuildOptions } from "../common/build-types.ts";
import { appleDestination, type AppleTarget } from "../common/targets.ts";
import { run } from "./config.ts";

/** Resolve before signing so all executable inputs belong to the same application. */
export const stageAppleServices = async (
  input: unknown,
  root: string,
  directory: string,
  pkg: string,
  target: AppleTarget,
  resources: string,
  frameworks: string,
  options: MuonBuildOptions,
  sqlite: unknown,
) => {
  const slice = appleDestination(target, process.arch, false);
  if (input && typeof input === "object")
    for (const [id, entry] of Object.entries(input)) {
      if (entry?.runtime === "node")
        throw new Error(
          "services." + id + ": node services are unavailable for " + target,
        );
      if (entry?.autostart)
        throw new Error(
          "services." + id + ".autostart is unavailable for " + target,
        );
      if (
        entry?.io?.http ||
        entry?.io?.notifications ||
        entry?.io?.server ||
        (target === "ios" && entry?.io?.fs)
      )
        throw new Error(
          "services." + id + ".io requests unsupported grants on " + target,
        );
    }
  const definitions = await resolveMuonServices(input, directory, [slice], {
    root,
    environment: process.env,
    packageDirectory: pkg,
    sqlite,
    ...(options.quickjsBytecode === false ? { quickjsBytecode: false } : {}),
  });
  for (const service of definitions)
    if (service.runtime === "quickjs" && service.plugins.length)
      throw new Error(
        "services." + service.id + ".plugins is not supported on " + target,
      );
  const registry = await stageMuonDesktopServices(
    definitions,
    slice,
    resources,
  );
  if (!registry) return {};
  const file = join(resources, registry);
  const manifest = JSON.parse(await readFile(file, "utf8"));
  const binary = join(resources, "services/native");
  const digest = createHash("sha256");
  let hasFrameworks = false;
  if (target === "ios") {
    const used = new Map<string, string>();
    for (const entry of definitions) {
      if (entry.runtime !== "native") continue;
      const artifact = entry.artifact.targets[slice]!;
      const name = basename(artifact.library);
      if (
        !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name) ||
        basename(dirname(artifact.library)) !== name + ".framework" ||
        artifact.dependencies.length
      )
        throw new Error(
          "Expected a self-contained service framework for " + entry.id,
        );
      const dest = join(frameworks, name + ".framework");
      if (!used.has(name)) {
        await mkdir(frameworks, { recursive: true });
        await mkdir(dest);
        await copyFile(
          join(dirname(artifact.library), "Info.plist"),
          join(dest, "Info.plist"),
        );
        await copyFile(join(binary, name), join(dest, name));
        await run("codesign", ["--force", "--sign", "-", dest]);
        used.set(name, artifact.library);
      } else if (used.get(name) !== artifact.library)
        throw new Error("Conflicting service framework " + name);
      manifest.services[entry.id].library = name;
      hasFrameworks = true;
    }
  } else {
    for (const name of await readdir(binary))
      await run("codesign", ["--force", "--sign", "-", join(binary, name)]);
  }
  for (const entry of Object.values(manifest.services) as {
    script?: string;
    library?: string;
  }[]) {
    if (entry.script)
      digest.update(await readFile(join(resources, entry.script)));
    if (entry.library)
      digest.update(await readFile(join(binary, basename(entry.library))));
  }
  if (target === "ios") {
    await rm(binary, { recursive: true, force: true });
  } else if ((await readdir(binary)).length) {
    const destination = join(resources, "../Frameworks/Services");
    await mkdir(dirname(destination), { recursive: true });
    await rename(binary, destination);
    for (const entry of Object.values(manifest.services) as {
      library?: string;
    }[]) {
      if (entry.library)
        entry.library = "../Frameworks/Services/" + basename(entry.library);
    }
  }
  const json = JSON.stringify(manifest);
  await writeFile(file, json);
  return {
    registry,
    hasFrameworks,
    revision: digest.update(json).digest("hex"),
  };
};
