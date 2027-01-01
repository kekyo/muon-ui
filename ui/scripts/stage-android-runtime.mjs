// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { access, chmod, copyFile, cp, mkdir, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { prepareAndroid } from "../.build/android-host/index.mjs";
import quickjs from "../../core/common/quickjs-source.json" with { type: "json" };

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repository = resolve(root, "..");
const runtimeRoot = join(repository, "core/android");
if (process.argv[2] === undefined)
  throw new Error("The package destination is required.");
const destination = resolve(process.argv[2]);
for (const artifact of [
  "dist/maven/dev/muon/runtime/0.1.0/runtime-0.1.0.aar",
  "dist/renderer/renderer.js",
]) {
  await access(join(runtimeRoot, artifact));
}
await access(join(root, ".build/android-host/index.mjs"));
await rm(destination, { recursive: true, force: true });
await mkdir(destination, { recursive: true });
for (const directory of ["maven", "renderer"]) {
  await cp(join(runtimeRoot, "dist", directory), join(destination, directory), {
    recursive: true,
  });
}
await cp(join(root, ".build/android-host"), join(destination, "lib"), {
  recursive: true,
});
await cp(join(root, "android/templates"), join(destination, "templates"), {
  recursive: true,
});
for (const entry of ["gradlew", "gradlew.bat", "gradle"]) {
  await cp(join(runtimeRoot, entry), join(destination, "templates", entry), {
    recursive: true,
  });
}
await chmod(join(destination, "templates/gradlew"), 0o755);
await copyFile(
  join(runtimeRoot, "toolchain.json"),
  join(destination, "toolchain.json"),
);
await mkdir(join(destination, "licenses"));
for (const [name, source] of [
  ["muon", "LICENSE"],
  ["cardio", "deps/cardio/LICENSE"],
  ["tra-ffic", "deps/tra-ffic/LICENSE"],
  ["libffi", "deps/tra-ffic/deps/libffi/LICENSE"],
  ["sha2", "deps/sha2/sha2.h"],
  [
    "quickjs",
    `core/android/.native-dependencies/quickjs/quickjs-${quickjs.version}/LICENSE`,
  ],
]) {
  await copyFile(
    join(repository, source),
    join(destination, "licenses", `${name}.txt`),
  );
}
const tools = await prepareAndroid({
  componentsDirectory: runtimeRoot,
  sdkPath: undefined,
  environment: process.env,
  prepareGradle: false,
});
await copyFile(
  join(tools.sdkPath, "ndk/29.0.14206865/NOTICE.toolchain"),
  join(destination, "licenses/libcxx.txt"),
);
console.log(`Staged Muon Android runtime at ${destination}`);
