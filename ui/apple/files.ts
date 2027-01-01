// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { spawn } from "node:child_process";
import { once } from "node:events";
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { startFileServer } from "../android/file-server.ts";
import type { FileCommandOptions } from "../android/file-command.ts";
import { loadViteMuonOptions } from "../cef/dev.ts";
import {
  readBuildConfig,
  readPackageJson,
  resolveAppId,
  resolvePackageDirectory,
} from "../common/build-config.ts";
import { selectHostTargets } from "../common/targets.ts";
import { appleMetadata, run } from "./config.ts";
import { selectSimulator } from "./ios.ts";
import { buildMac, macLaunchArguments } from "./mac.ts";

/** CDP can control both panes. Leave it disabled unless the caller opts in. */
export const filesDebugOptions = (port?: string) => {
  if (port === undefined) return {};
  if (!/^[1-9][0-9]{0,4}$/.test(port) || Number(port) > 65535)
    throw new Error("Invalid Files CDP port");
  return { cdp: { enable: true, port: Number(port) } };
};

/** Launch the packaged Files UI on macOS, bound to one Simulator installation. */
export const runSimulatorFiles = async (options: FileCommandOptions) => {
  const debug = filesDebugOptions(options.cdpPort);
  selectHostTargets(["ios"], false);
  if (options.muonAvd || options.muonSelectDevice)
    throw new Error("For iOS set MUON_SIMULATOR to the device UDID.");
  const { root, pluginOptions } = await loadViteMuonOptions(process.cwd());
  const build =
    typeof pluginOptions?.build === "object" ? pluginOptions.build : {};
  const pkg = resolvePackageDirectory(build.packageDirectory);
  const { config } = await readBuildConfig(root, build.configPath);
  const info = await readPackageJson(root);
  const applicationId = appleMetadata(
    resolveAppId(info, build.appId),
    {
      ...(config.ios as object),
      ...(options.appId ? { bundleId: options.appId } : {}),
    },
    info,
  ).bundleId;
  let preferred = process.env.MUON_SIMULATOR;
  if (!preferred) {
    try {
      preferred = await readFile(
        join(root, ".muon/ios/development/device"),
        "utf8",
      );
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    }
  }
  const { stdout } = await run("xcrun", [
    "simctl",
    "list",
    "devices",
    "available",
    "--json",
  ]);
  const device = selectSimulator(JSON.parse(stdout).devices, preferred);
  const serial = device.udid;
  if (process.env.MUON_SIMULATOR && preferred !== serial)
    throw new Error("Selected Simulator unavailable.");
  await run("xcrun", ["simctl", "bootstatus", serial, "-b"]);
  const locate = async () => {
    const result = await run("xcrun", [
      "simctl",
      "get_app_container",
      serial,
      applicationId,
      "data",
    ]);
    const container = await realpath(result.stdout.trim());
    const documents = join(container, "Documents");
    if ((await realpath(documents)) !== documents)
      throw new Error("Unsafe Documents directory.");
    return documents;
  };
  const documents = await locate();
  const folder = await mkdtemp(join(tmpdir(), "muon-files-"));
  const app = join(folder, "Files.app");
  const server = await startFileServer({
    target: { serial, documents, applicationId },
    model: device.name,
    root: await realpath(root),
    warn: console.warn,
    control: async (action) => {
      if (action !== "status")
        throw new Error("Manage the app process in Simulator.");
      try {
        return (await locate()) === documents ? "available" : "disconnected";
      } catch {
        return "disconnected";
      }
    },
  });
  try {
    const resources = join(app, "Contents/Resources");
    await mkdir(resources, { recursive: true });
    await cp(join(pkg, "android-files"), join(resources, "assets"), {
      recursive: true,
    });
    await writeFile(
      join(resources, "muon.json"),
      JSON.stringify({
        ...debug,
        launcher: { appId: "org.muon.files" },
        asset: { sourcePath: "assets" },
        browser: {
          startPage: "asset://main/index.html#" + server.url,
          titleBarType: "native",
          profilePath: join(folder, "profile"),
        },
        network: {
          allow: ["asset://main/**", server.url, "data:image/**"],
          localAccess: {
            loopbackOrigins: [{ scheme: "asset", domain: "main" }],
          },
        },
        plugin: { mode: "simple", plugins: [] },
      }),
    );
    const exe = await buildMac(
      pkg,
      process.arch === "arm64" ? "macos-arm64" : "macos-amd64",
      "Files",
      appleMetadata("org.muon.files", {}, {}),
      app,
    );
    const child = spawn(exe, macLaunchArguments(), { stdio: "inherit" });
    const stop = () => {
      child.kill();
    };
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
    try {
      const [code] = await once(child, "exit");
      if (code) throw new Error("Files exited with code " + code);
    } finally {
      process.off("SIGINT", stop);
      process.off("SIGTERM", stop);
    }
  } finally {
    await server.close();
    await rm(folder, { recursive: true, force: true });
  }
};
