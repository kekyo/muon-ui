// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { access, readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";

const packageRuntimeTargets = {
  "linux-amd64": {
    nativePrepare: "muon-builder",
    nativeLauncher: "muon-launcher",
    nativePluginInspector: "muon-plugin-inspector",
    nativeQuickJsCompiler: "muon-quickjs-compiler",
    coreExecutable: "muon-core",
    serviceHost: "muon-service-host",
    uiLibrary: "libmuon-ui.so",
    cardioLibrary: "libcardio.so",
    executorSupervisor: "muon-executor-supervisor",
  },
  "linux-armhf": {
    nativePrepare: "muon-builder",
    nativeLauncher: "muon-launcher",
    nativePluginInspector: "muon-plugin-inspector",
    nativeQuickJsCompiler: "muon-quickjs-compiler",
    coreExecutable: "muon-core",
    serviceHost: "muon-service-host",
    uiLibrary: "libmuon-ui.so",
    cardioLibrary: "libcardio.so",
    executorSupervisor: "muon-executor-supervisor",
  },
  "linux-arm64": {
    nativePrepare: "muon-builder",
    nativeLauncher: "muon-launcher",
    nativePluginInspector: "muon-plugin-inspector",
    nativeQuickJsCompiler: "muon-quickjs-compiler",
    coreExecutable: "muon-core",
    serviceHost: "muon-service-host",
    uiLibrary: "libmuon-ui.so",
    cardioLibrary: "libcardio.so",
    executorSupervisor: "muon-executor-supervisor",
  },
  "windows-i686": {
    nativePrepare: "muon-builder.exe",
    nativeLauncher: "muon-launcher.exe",
    nativePluginInspector: "muon-plugin-inspector.exe",
    nativeQuickJsCompiler: "muon-quickjs-compiler.exe",
    coreExecutable: "muon-core.exe",
    serviceHost: "muon-service-host.exe",
    uiLibrary: "libmuon-ui.dll",
    cardioLibrary: "libcardio.dll",
  },
  "windows-amd64": {
    nativePrepare: "muon-builder.exe",
    nativeLauncher: "muon-launcher.exe",
    nativePluginInspector: "muon-plugin-inspector.exe",
    nativeQuickJsCompiler: "muon-quickjs-compiler.exe",
    coreExecutable: "muon-core.exe",
    serviceHost: "muon-service-host.exe",
    uiLibrary: "libmuon-ui.dll",
    cardioLibrary: "libcardio.dll",
  },
};

const assertExists = async (path) => {
  try {
    await access(path);
  } catch {
    throw new Error(`Expected package runtime file is missing: ${path}`);
  }
};

const assertMissing = async (path) => {
  try {
    await access(path);
  } catch {
    return;
  }
  throw new Error(`Unexpected package runtime file exists: ${path}`);
};

const assertExecutable = async (path) => {
  const metadata = await stat(path);
  if ((metadata.mode & 0o111) === 0) {
    throw new Error(`Expected package runtime file is not executable: ${path}`);
  }
};

const assertHasMatchingFile = async (directory, pattern) => {
  const entries = await readdir(directory);
  if (!entries.some((entry) => pattern.test(entry))) {
    throw new Error(
      `Expected package runtime file matching ${pattern} is missing in: ${directory}`,
    );
  }
};

const nodeArchivePattern =
  /^node(?:[-_.][^/]*)?\.(?:7z|tar|tar\.bz2|tar\.gz|tar\.xz|tgz|zip)$/i;

const assertOmitsBundledNodeRuntime = async (directory) => {
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    const entryPath = join(directory, entry.name);
    if (
      entry.name === "node" ||
      entry.name === "node.exe" ||
      nodeArchivePattern.test(entry.name)
    ) {
      throw new Error(
        `Unexpected bundled Node runtime file exists: ${entryPath}`,
      );
    }
    if (entry.isDirectory()) {
      await assertOmitsBundledNodeRuntime(entryPath);
    }
  }
};

await assertMissing(join("dist", "muon-builder"));
await assertMissing(join("dist", "muon-launcher"));
await assertMissing(join("dist", "muon-builder.exe"));
await assertMissing(join("dist", "muon-launcher.exe"));
await assertMissing(join("dist", ["muon", "prepare"].join("-")));
await assertMissing(join("dist", `${["muon", "prepare"].join("-")}.exe`));
await assertMissing(join("dist", "native", "linux32"));
await assertMissing(join("dist", "runtime", "linux32"));
await assertMissing(join("dist", "native", "muon-launcher.ico"));
await assertMissing(join("dist", "native", "muon-launcher.png"));
await assertExists(join("dist", "native", "muon-256.png"));

const requestedTargets = process.argv.slice(2);
const targets =
  requestedTargets.length === 0
    ? Object.keys(packageRuntimeTargets)
    : requestedTargets;
for (const target of targets) {
  const descriptor = packageRuntimeTargets[target];
  if (descriptor === undefined)
    throw new Error(`Unknown package target: ${target}`);
  const nativePath = join("dist", "native", target);
  const runtimePath = join("dist", "runtime", target);
  const expectedPayload = [
    descriptor.coreExecutable,
    descriptor.serviceHost,
    descriptor.uiLibrary,
    descriptor.cardioLibrary,
    "node-service-bridge.mjs",
    ...(descriptor.executorSupervisor === undefined
      ? []
      : [descriptor.executorSupervisor]),
    "CREDITS.md",
  ];

  await assertExists(join(nativePath, descriptor.nativePrepare));
  const reference = JSON.parse(
    await readFile(join(nativePath, "cef-reference.json"), "utf8"),
  );
  if (
    reference.target !== target ||
    !/^[a-f0-9]{64}$/u.test(reference.artifact?.sha256)
  )
    throw new Error(`Invalid CEF bundle reference for ${target}`);
  await assertMissing(join(nativePath, "cef-bundle"));
  await assertMissing(join(runtimePath, "cef-bundle"));
  await assertExists(join(nativePath, descriptor.nativeLauncher));
  await assertExists(join(nativePath, descriptor.nativePluginInspector));
  await assertExists(join(nativePath, descriptor.nativeQuickJsCompiler));
  for (const item of expectedPayload) {
    await assertExists(join(runtimePath, item));
  }
  await assertExecutable(join(runtimePath, descriptor.serviceHost));
  if (descriptor.executorSupervisor !== undefined) {
    await assertExecutable(join(runtimePath, descriptor.executorSupervisor));
  }
  if (target.startsWith("windows-")) {
    await assertHasMatchingFile(runtimePath, /^libgcc_s_.*-1\.dll$/);
    await assertExists(join(runtimePath, "libstdc++-6.dll"));
  } else {
    const manifest = JSON.parse(
      await readFile(join(runtimePath, "linux-dependencies.json"), "utf8"),
    );
    const libc = manifest.debian?.depends?.find((entry) =>
      /^libc6(?: |$)/.test(entry),
    );
    if (libc !== "libc6 (>= 2.34)")
      throw new Error(
        `${target}: expected libc6 (>= 2.34), found ${libc ?? "no libc6 dependency"}`,
      );
    await assertExists(join(runtimePath, "linux-dependencies.json.txt"));
    await assertMissing(join(runtimePath, "libcef.so"));
  }
  await assertMissing(join(runtimePath, "THIRD_PARTY_NOTICES.md"));
  await assertMissing(join(runtimePath, "muon-runtime.json"));
  await assertMissing(join(runtimePath, "muon.json"));
  await assertMissing(join(runtimePath, "assets"));
  await assertOmitsBundledNodeRuntime(runtimePath);
}
