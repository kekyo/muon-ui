// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import {
  chmod,
  copyFile,
  cp,
  mkdir,
  readdir,
  rm,
  stat,
} from "node:fs/promises";
import { dirname, resolve } from "node:path";

const targetDescriptors = {
  "linux-amd64": {
    prepareExecutableName: "muon-builder",
    launcherExecutableName: "muon-launcher",
    runtimeHelperExecutableName: "muon-runtime-helper",
    pluginInspectorExecutableName: "muon-plugin-inspector",
    quickJsCompilerExecutableName: "muon-quickjs-compiler",
    devSourceDirectory: ".run/dev-linux-amd64-debug",
    distSourceDirectory: "dist-linux-amd64",
    runtimeSourceDirectory: "dist-linux-amd64",
    runtimePayload: [
      "muon-core",
      "muon-executor-supervisor",
      "muon-service-host",
      "libmuon-ui.so",
      "libcardio.so",
      "node-service-bridge.mjs",
      "CREDITS.md",
    ],
  },
  "linux-armhf": {
    prepareExecutableName: "muon-builder",
    launcherExecutableName: "muon-launcher",
    runtimeHelperExecutableName: "muon-runtime-helper",
    pluginInspectorExecutableName: "muon-plugin-inspector",
    quickJsCompilerExecutableName: "muon-quickjs-compiler",
    devSourceDirectory: ".run/dev-linux-armhf-debug",
    distSourceDirectory: "dist-linux-armhf",
    runtimeSourceDirectory: "dist-linux-armhf",
    runtimePayload: [
      "muon-core",
      "muon-executor-supervisor",
      "muon-service-host",
      "libmuon-ui.so",
      "libcardio.so",
      "node-service-bridge.mjs",
      "CREDITS.md",
    ],
  },
  "linux-arm64": {
    prepareExecutableName: "muon-builder",
    launcherExecutableName: "muon-launcher",
    runtimeHelperExecutableName: "muon-runtime-helper",
    pluginInspectorExecutableName: "muon-plugin-inspector",
    quickJsCompilerExecutableName: "muon-quickjs-compiler",
    devSourceDirectory: ".run/dev-linux-arm64-debug",
    distSourceDirectory: "dist-linux-arm64",
    runtimeSourceDirectory: "dist-linux-arm64",
    runtimePayload: [
      "muon-core",
      "muon-executor-supervisor",
      "muon-service-host",
      "libmuon-ui.so",
      "libcardio.so",
      "node-service-bridge.mjs",
      "CREDITS.md",
    ],
  },
  "windows-i686": {
    prepareExecutableName: "muon-builder.exe",
    launcherExecutableName: "muon-launcher.exe",
    runtimeHelperExecutableName: undefined,
    pluginInspectorExecutableName: "muon-plugin-inspector.exe",
    quickJsCompilerExecutableName: "muon-quickjs-compiler.exe",
    devSourceDirectory: ".run/dev-windows-i686-debug",
    distSourceDirectory: "dist-windows-i686",
    runtimeSourceDirectory: "dist-windows-i686",
    runtimePayload: [
      "muon-core.exe",
      "muon-service-host.exe",
      "libmuon-ui.dll",
      "libcardio.dll",
      "node-service-bridge.mjs",
      "CREDITS.md",
    ],
    runtimeOptionalPayloadPatterns: [
      /^libgcc_s_.*-1\.dll$/,
      /^libstdc\+\+-6\.dll$/,
      /^libwinpthread-1\.dll$/,
    ],
  },
  "windows-amd64": {
    prepareExecutableName: "muon-builder.exe",
    launcherExecutableName: "muon-launcher.exe",
    runtimeHelperExecutableName: undefined,
    pluginInspectorExecutableName: "muon-plugin-inspector.exe",
    quickJsCompilerExecutableName: "muon-quickjs-compiler.exe",
    devSourceDirectory: ".run/dev-windows-amd64-debug",
    distSourceDirectory: "dist-windows-amd64",
    runtimeSourceDirectory: "dist-windows-amd64",
    runtimePayload: [
      "muon-core.exe",
      "muon-service-host.exe",
      "libmuon-ui.dll",
      "libcardio.dll",
      "node-service-bridge.mjs",
      "CREDITS.md",
    ],
    runtimeOptionalPayloadPatterns: [
      /^libgcc_s_.*-1\.dll$/,
      /^libstdc\+\+-6\.dll$/,
      /^libwinpthread-1\.dll$/,
    ],
  },
};

const allTargets = [
  "linux-amd64",
  "linux-armhf",
  "linux-arm64",
  "windows-i686",
  "windows-amd64",
];

const normalizeTarget = (target) => {
  const normalized = target.trim().toLowerCase();
  if (allTargets.includes(normalized)) {
    return normalized;
  }
  throw new Error(`Unsupported muon-builder stage target: ${target}`);
};

const getDefaultTarget = () => {
  if (process.platform === "linux" && process.arch === "x64") {
    return "linux-amd64";
  }
  if (process.platform === "linux" && process.arch === "arm") {
    return "linux-armhf";
  }
  if (process.platform === "linux" && process.arch === "arm64") {
    return "linux-arm64";
  }
  if (process.platform === "win32" && process.arch === "ia32") {
    return "windows-i686";
  }
  if (process.platform === "win32" && process.arch === "x64") {
    return "windows-amd64";
  }
  throw new Error(
    `Unsupported muon-builder stage host: platform=${process.platform}, arch=${process.arch}`,
  );
};

const parseTargets = () => {
  const [, , ...args] = process.argv;
  const source = args.includes("--dist") ? "dist" : "dev";
  if (args.includes("--all")) {
    return {
      targets: allTargets,
      source: "dist",
    };
  }
  const targetIndex = args.indexOf("--target");
  if (targetIndex >= 0) {
    const target = args[targetIndex + 1];
    if (target === undefined) {
      throw new Error("--target requires a value.");
    }
    return {
      targets: [normalizeTarget(target)],
      source,
    };
  }
  return {
    targets: [getDefaultTarget()],
    source,
  };
};

const getSourceDirectory = (target, source) => {
  const descriptor = targetDescriptors[target];
  return source === "dist"
    ? descriptor.distSourceDirectory
    : descriptor.devSourceDirectory;
};

const stageTarget = async (target, source) => {
  const descriptor = targetDescriptors[target];
  const sourcePath = resolve(
    "..",
    "builder",
    getSourceDirectory(target, source),
  );
  const destinationPath = resolve("dist", "native", target);
  const names = [
    descriptor.prepareExecutableName,
    descriptor.launcherExecutableName,
    descriptor.pluginInspectorExecutableName,
    descriptor.quickJsCompilerExecutableName,
  ];
  if (descriptor.runtimeHelperExecutableName !== undefined)
    names.push(descriptor.runtimeHelperExecutableName);
  try {
    for (const name of names) await stat(resolve(sourcePath, name));
  } catch {
    const buildCommand =
      source === "dist"
        ? `npm run build:target --workspace muon-builder -- dist Release ${target}`
        : `npm run build:target --workspace muon-builder -- dev Debug ${target}`;
    throw new Error(
      `Missing native binaries for ${target}. Run "${buildCommand}" first.`,
    );
  }

  await rm(destinationPath, { recursive: true, force: true });
  await mkdir(destinationPath, { recursive: true });
  for (const name of names) {
    const destination = resolve(destinationPath, name);
    await copyFile(resolve(sourcePath, name), destination);
    if (process.platform !== "win32") await chmod(destination, 0o755);
  }
  // A standalone dev builder may be staged before muon-core is built.
  const reference = "cef-reference.json";
  try {
    await copyFile(
      resolve(sourcePath, reference),
      resolve(destinationPath, reference),
    );
  } catch (error) {
    if (source === "dist" || error.code !== "ENOENT") throw error;
  }
};

const stageDefaultWindowsIcon = async () => {
  const sourcePath = resolve("..", "images", "muon-256.png");
  const destinationPath = resolve("dist", "native", "muon-256.png");
  await mkdir(dirname(destinationPath), { recursive: true });
  await copyFile(sourcePath, destinationPath);
};

const stageRuntimeTarget = async (target) => {
  const descriptor = targetDescriptors[target];
  const sourcePath = resolve(
    "..",
    "core",
    "cef",
    descriptor.runtimeSourceDirectory,
  );
  try {
    await stat(sourcePath);
  } catch {
    throw new Error(
      `Missing ${sourcePath}. Run "npm run build:target --workspace muon-core -- dist Release ${target}" first.`,
    );
  }
  const destinationPath = resolve("dist", "runtime", target);
  await rm(destinationPath, { recursive: true, force: true });
  await mkdir(destinationPath, { recursive: true });
  const copyRuntimeItem = async (item) => {
    if (typeof item !== "string" || item === "" || item.includes("..")) {
      throw new Error(`Invalid runtime payload item for ${target}: ${item}`);
    }
    const destinationItemPath = resolve(destinationPath, item);
    await mkdir(dirname(destinationItemPath), { recursive: true });
    await cp(resolve(sourcePath, item), destinationItemPath, {
      recursive: true,
      preserveTimestamps: true,
    });
  };
  for (const item of descriptor.runtimePayload) {
    await copyRuntimeItem(item);
  }
  if (target.startsWith("linux-")) {
    for (const file of [
      "linux-dependencies.json",
      "linux-dependencies.json.txt",
    ])
      await copyRuntimeItem(file);
  }
  if (descriptor.runtimeOptionalPayloadPatterns !== undefined) {
    const entries = await readdir(sourcePath);
    for (const item of entries) {
      if (
        descriptor.runtimeOptionalPayloadPatterns.some((pattern) =>
          pattern.test(item),
        )
      ) {
        await copyRuntimeItem(item);
      }
    }
  }
};

const { targets, source } = parseTargets();
for (const target of targets) {
  await stageTarget(target, source);
  if (source === "dist") {
    await stageRuntimeTarget(target);
  }
}
await stageDefaultWindowsIcon();

if (process.platform !== "win32") {
  await chmod(resolve("dist", "cli.cjs"), 0o755);
}
