// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { basename, join, relative } from "node:path";
import type { MuonPluginTarget } from "muon-plugin-sdk";
import type { MuonResolvedService } from "../common/service-config.ts";
import { mergeMuonServicePlugins } from "../common/service-plugins.ts";
import { stageMuonNativePlugins } from "../common/native-plugins.ts";
import { stageMuonNodeService } from "./node-service.ts";
import type { MuonServiceInputObserver } from "../common/service-inputs.ts";

/** Normalized runtime settings stored beside a desktop application. */
export interface MuonDesktopServiceSettings {
  /** Portable service I/O grants. */ readonly io?: import("../common/service-io.ts").MuonServiceIoPolicy;
  /** Application default when no user override has been persisted. */
  readonly autostart: boolean;
  /** Immutable strings passed to this logical native instance. */
  readonly config: Readonly<Record<string, string>>;
}

/** Registry inputs selected for one runtime adapter. */
export type MuonDesktopServiceEntry = MuonDesktopServiceSettings &
  (
    | {
        /** Native factory adapter. */ readonly runtime: "native";
        /** Registry-relative shared library. */ readonly library: string;
      }
    | {
        /** Independent Node.js child adapter. */ readonly runtime: "node";
        /** Registry-relative service project directory. */ readonly project: string;
        /** Project-relative compiled entry module. */ readonly entry: string;
        /** Registry-relative prepared Node executable. */ readonly executable: string;
        /** Registry-relative service bridge. */ readonly bridge: string;
      }
    | {
        /** JavaScript engine adapter. */ readonly runtime: "quickjs";
        /** Registry-relative .mjs or .qbc service module. */ readonly script: string;
        /** Concrete native capabilities of this service. */ readonly plugins: readonly string[];
      }
  );

/**
 * Packages verified service libraries independently of page plugins.
 * @param definitions - Validated application declarations.
 * @param target - Desktop ABI to select.
 * @param output - Application distribution directory.
 * @param runtimeDirectory - Prepared runtime, when separate from the service snapshot.
 * @param onInput - Optional development observer for installed runtime dependencies.
 * @returns Registry filename, or undefined when no services are declared.
 * @remarks Services share one loader namespace. Conflicting library filenames
 * are rejected; identical factories/dependencies are copied only once.
 */
export const stageMuonDesktopServices = async (
  definitions: readonly MuonResolvedService[],
  target: MuonPluginTarget,
  output: string,
  runtimeDirectory: string = output,
  onInput?: MuonServiceInputObserver,
): Promise<string | undefined> => {
  if (definitions.length === 0) return undefined;
  const files = new Map<string, { name: string; bytes: Buffer }>();
  const services: Record<string, MuonDesktopServiceEntry> = {};
  const fold = (name: string): string =>
    target.startsWith("windows-") ? name.toLowerCase() : name;
  const reserved = new Set([
    "libcardio.so",
    "libcardio.dll",
    "cardio.dll",
    "libmuon-ui.so",
    "libmuon-ui.dll",
  ]);
  const scripts: {
    script: string;
    obsolete: string;
    bundle: string | Buffer;
  }[] = [];
  for (const definition of definitions) {
    if (definition.runtime === "node") {
      const project = "./services/node/" + definition.id;
      await stageMuonNodeService(
        definition.project,
        definition.build,
        join(output, project),
        onInput,
      );
      const runtimeFile = (path: string): string =>
        "./" +
        relative(output, join(runtimeDirectory, path)).replaceAll("\\", "/");
      services[definition.id] = {
        runtime: "node",
        project,
        entry: definition.build.entry,
        executable: runtimeFile(
          "runtimes/node/bin/" +
            (target.startsWith("windows-") ? "node.exe" : "node"),
        ),
        bridge: runtimeFile("node-service-bridge.mjs"),
        autostart: definition.autostart,
        config: definition.config,
        ...(definition.io ? { io: definition.io } : {}),
      };
      continue;
    }
    if (definition.runtime === "quickjs") {
      const base = "./services/quickjs/" + definition.id;
      const source = typeof definition.bundle === "string";
      const script = base + (source ? ".mjs" : ".qbc");
      scripts.push({
        script,
        obsolete: base + (source ? ".qbc" : ".mjs"),
        bundle: definition.bundle,
      });
      services[definition.id] = {
        runtime: "quickjs",
        script,
        autostart: definition.autostart,
        config: definition.config,
        ...(definition.io ? { io: definition.io } : {}),
        plugins: definition.plugins.flatMap((plugin) => plugin.allow),
      };
      continue;
    }
    const artifact = definition.artifact.targets[target];
    if (!artifact)
      throw new Error(
        "Service " + definition.id + " is missing target " + target,
      );
    for (const path of [artifact.library, ...artifact.dependencies]) {
      const name = basename(path);
      const key = fold(name);
      if (reserved.has(key))
        throw new Error("Service library name is reserved: " + name);
      const bytes = await readFile(path);
      const previous = files.get(key);
      if (previous && !previous.bytes.equals(bytes))
        throw new Error("Conflicting service library: " + name);
      if (!previous) files.set(key, { name, bytes });
    }
    services[definition.id] = {
      runtime: "native",
      library: "./services/native/" + basename(artifact.library),
      autostart: definition.autostart,
      config: definition.config,
      ...(definition.io ? { io: definition.io } : {}),
    };
  }
  const directory = join(output, "services", "native");
  await mkdir(directory, { recursive: true });
  for (const { name, bytes } of files.values())
    await writeFile(join(directory, name), bytes, { mode: 0o755 });
  if (scripts.length) {
    await mkdir(join(output, "services", "quickjs"), { recursive: true });
    for (const { script, obsolete, bundle } of scripts) {
      await rm(join(output, obsolete), { force: true });
      await writeFile(join(output, script), bundle);
    }
  }
  const registry = "muon-services.json";
  const plugins = mergeMuonServicePlugins(
    definitions.flatMap((definition) =>
      definition.runtime === "quickjs" ? [definition.plugins] : [],
    ),
  );
  const paths = await stageMuonNativePlugins(
    new Map(plugins.map((plugin) => [plugin.name, plugin.artifact])),
    target,
    join(output, "services", "plugins"),
  );
  const pluginRegistry = plugins.map((plugin) => ({
    name: plugin.name,
    library: "./services/plugins/" + basename(paths.get(plugin.name)!),
    allow: plugin.allow,
    expectedFunctions: plugin.allow,
    config: plugin.config,
    signature: plugin.artifact.manifest.targets[target]!.library.sha256,
    salt: "",
  }));
  await writeFile(
    join(output, registry),
    JSON.stringify({ services, plugins: pluginRegistry }, null, 2) + "\n",
  );
  return registry;
};
