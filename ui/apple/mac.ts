// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import {
  access,
  cp,
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { homedir } from "node:os";
import { join, dirname, relative, isAbsolute } from "node:path";
import { pipeline } from "node:stream/promises";
import { appleMetadata, appPlist, run } from "./config.ts";
import type { JsonObject } from "../common/build-config.ts";

/** Allow throwaway CI profiles to run without a Keychain permission dialog. */
export const macLaunchArguments = (
  environment: NodeJS.ProcessEnv = process.env,
) =>
  environment.GITHUB_ACTIONS === "true" &&
  environment.MUON_TEST_MAC_MOCK_KEYCHAIN === "1"
    ? ["--use-mock-keychain"]
    : [];

/** Keep the development browser independent of an installed application. */
export const macDevelopmentBrowser = (
  directory: string,
  browser: JsonObject,
) => ({
  profilePath: join(directory, "profile"),
  ...browser,
});

const frameworkName = "Chromium Embedded Framework";
const helperSuffixes = ["", " (Renderer)", " (GPU)", " (Plugin)", " (Alerts)"];

/** Return CEF's five executable names, including the unspecialized helper. */
export const helperNames = (name: string) =>
  helperSuffixes.map((s) => name + " Helper" + s);

/** Resolve every framework link before copying it into a signed app. */
export const verifyFramework = async (path: string) => {
  const root = await realpath(path);
  await access(join(root, frameworkName));
  for (const entry of await readdir(root, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!entry.isSymbolicLink()) continue;
    const rel = relative(
      root,
      await realpath(join(entry.parentPath, entry.name)),
    );
    if (rel === ".." || rel.startsWith("../") || isAbsolute(rel))
      throw new Error("CEF link outside framework");
  }
};

/** The Intel archive contains unsigned dylibs. Seal nested code first on either CPU. */
export const signFramework = async (
  path: string,
  sign: (file: string) => Promise<void> = async (file) => {
    await run("codesign", ["--force", "--sign", "-", file]);
  },
) => {
  const libs = join(path, "Libraries");
  for (const name of (await readdir(libs)).sort()) {
    if (name.endsWith(".dylib")) await sign(join(libs, name));
  }
  await sign(path);
};

const digest = async (file: string) => {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
};

/** Cache only the verified source archive. Extract a clean copy for signing. */
export const prepareMac = async (pkg: string, target: string) => {
  const ref = JSON.parse(
    await readFile(join(pkg, "native", target, "cef-reference.json"), "utf8"),
  );
  const { sha256, url, size, fileName } = ref.artifact;
  const expected = `cef_binary_${ref.version}_${target === "macos-arm64" ? "macosarm64" : "macosx64"}_minimal.tar.bz2`;
  if (
    ref.target !== target ||
    fileName !== expected ||
    !/^[a-f0-9]{64}$/i.test(sha256) ||
    new URL(url).origin !== "https://cef-builds.spotifycdn.com" ||
    decodeURIComponent(new URL(url).pathname) !== "/" + expected
  )
    throw new Error(`Invalid CEF reference for ${target}`);
  const dir = join(homedir(), "Library/Caches/muon/cef", sha256);
  await mkdir(dir, { recursive: true });
  const archive = join(dir, "cef.tar.bz2");
  const valid = async (file: string) =>
    (await stat(file)).size === Number(size) && (await digest(file)) === sha256;
  try {
    if (await valid(archive)) return archive;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
  const tmp = await mkdtemp(join(dir, "download-"));
  try {
    const file = join(tmp, "archive");
    const response = await fetch(url);
    if (!response.ok || !response.body)
      throw new Error(`CEF download failed: ${response.status}`);
    await pipeline(response.body, createWriteStream(file));
    if (!(await valid(file)))
      throw new Error("CEF archive failed SHA-256 verification");
    await rename(file, archive);
    return archive;
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
};

/** Assemble a local ad-hoc signed application. Distribution credentials are never used here. */
export const buildMac = async (
  pkg: string,
  target: string,
  name: string,
  meta: ReturnType<typeof appleMetadata>,
  app: string,
  services = false,
) => {
  const runtime = join(pkg, "runtime", target);
  const archive = await prepareMac(pkg, target);
  const contents = join(app, "Contents");
  const frameworks = join(contents, "Frameworks");
  const executable = join(contents, "MacOS", name);
  await mkdir(dirname(executable), { recursive: true });
  await mkdir(frameworks, { recursive: true });
  await writeFile(
    join(contents, "Info.plist"),
    await appPlist(name, meta, false),
  );
  await copyFile(join(runtime, "muon-core"), executable);
  if (services) {
    const host = join(contents, "MacOS/muon-service-host");
    await copyFile(join(runtime, "muon-service-host"), host);
    await run("codesign", ["--force", "--sign", "-", host]);
  }
  const temp = await mkdtemp(join(dirname(app), ".framework-"));
  try {
    await run("tar", ["-xjf", archive, "-C", temp]);
    const [folder] = await readdir(temp);
    const source = join(temp, folder!, "Release", frameworkName + ".framework");
    await verifyFramework(source);
    const framework = join(frameworks, frameworkName + ".framework");
    await rename(source, framework);
    await signFramework(framework);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
  for (const file of await readdir(runtime)) {
    if (!file.endsWith(".dylib")) continue;
    const path = join(frameworks, file);
    await cp(join(runtime, file), path);
    await run("codesign", ["--force", "--sign", "-", path]);
  }
  for (const [i, helper] of helperNames(name).entries()) {
    const child = join(frameworks, helper + ".app");
    const bin = join(child, "Contents/MacOS", helper);
    await mkdir(dirname(bin), { recursive: true });
    await copyFile(join(runtime, "muon-helper"), bin);
    await writeFile(
      join(child, "Contents/Info.plist"),
      await appPlist(
        helper,
        { ...meta, bundleId: meta.bundleId + ".helper" + i },
        true,
      ),
    );
    await run("codesign", ["--force", "--sign", "-", child]);
  }
  await run("codesign", ["--force", "--sign", "-", app]);
  await run("codesign", ["--verify", "--deep", "--strict", app]);
  return executable;
};
