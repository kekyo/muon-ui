// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import {
  lstat,
  cp,
  mkdir,
  writeFile,
  mkdtemp,
  rename,
  rm,
  access,
} from "node:fs/promises";
import { join, resolve, relative } from "node:path";
import { spawn } from "node:child_process";
import type { ViteDevServer } from "vite";
import {
  isAppleTarget,
  selectHostTargets,
  type AppleTarget,
} from "../common/targets.ts";
import {
  resolvePackageDirectory,
  readPackageJson,
  resolveAppId,
  resolveAppName,
  readBuildConfig,
  resolveAssetInput,
  type JsonObject,
} from "../common/build-config.ts";
import type {
  MuonBuildOptions,
  MuonBuildResult,
} from "../common/build-types.ts";
import type { MuonRuntimePluginConfig } from "../common/capability.ts";
import { appleMetadata, packagedAssets } from "./config.ts";
import { stageAppleServices } from "./services.ts";
import { stageApplePlugins } from "./plugins.ts";
import type { InternalMuonBuildOptions } from "../common/build-types.ts";
import { buildIos, prepareIos, validateNetwork } from "./ios.ts";
import {
  buildMac,
  macDevelopmentBrowser,
  macLaunchArguments,
  prepareMac,
} from "./mac.ts";

/** Paths produced by the native Apple build. */
export interface AppleResult {
  /** Public platform. */ target: AppleTarget;
  /** Effective application configuration. */ embeddedConfig: JsonObject;
  /** Built .app bundle. */ outputPath: string;
  /** Main executable. */ launcherPath: string;
  /** Installation identifier. */ runtimeAppId: string;
}

/** Verify platform eligibility and prime the Apple build tools. */
export const prepareApple = async (
  target: AppleTarget,
  pkg = resolvePackageDirectory(undefined),
) => {
  selectHostTargets([target], false);
  if (target === "ios") return await prepareIos(pkg);
  await access(join(pkg, "runtime", target, "muon-core"));
  return { target, path: await prepareMac(pkg, target) };
};

const record = (value: unknown, name: string): JsonObject => {
  if (value === undefined) return {};
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error(`Expected ${name} to be an object`);
  return value as JsonObject;
};

/** Render the same configuration for Vite development and installed applications. */
export const buildAppleApps = async (
  options: MuonBuildOptions,
  targets: AppleTarget[],
  url?: string,
): Promise<MuonBuildResult> => {
  const root = resolve(options.root ?? process.cwd());
  const pkg = resolvePackageDirectory(options.packageDirectory);
  const packageJson = await readPackageJson(root);
  const appName = resolveAppName(packageJson, options.appName);
  const appId = resolveAppId(packageJson, options.appId);
  const source = await readBuildConfig(root, options.configPath);
  const {
    macos,
    ios,
    services,
    android: _android,
    windows: _windows,
    linux: _linux,
    ...config
  } = source.config;
  const result: MuonBuildResult = { root, appName, appId, targets: [] };
  for (const target of targets) {
    const mobile = target === "ios";
    const settings = record(mobile ? ios : macos, target);
    const meta = appleMetadata(appId, settings, packageJson);
    const output = resolve(
      root,
      options.outputRoot ?? ".",
      url ? ".muon/development" : "dist-muon",
      target,
    );
    const settingsBrowser = record(config.browser, "browser");
    const browser: JsonObject =
      !mobile && url
        ? macDevelopmentBrowser(output, settingsBrowser)
        : settingsBrowser;
    const network = { ...record(config.network, "network") };
    if (mobile) validateNetwork(network);
    const startPage =
      url ??
      browser.startPage ??
      options.browserStartPage ??
      "asset://main/index.html";
    const plugin: JsonObject = {
      ...record(config.plugin, "plugin"),
      ...options.runtimePluginConfig,
    };
    if (url) {
      const origin = new URL(url).origin + "/**";
      plugin.pages = [origin];
      network.allow = [
        origin,
        origin.replace(/^http/, "ws"),
        ...(Array.isArray(network.allow) ? network.allow : []),
      ];
    }
    const generated = {
      ...config,
      plugin,
      network,
      asset: { sourcePath: "assets" },
      launcher: {
        ...record(config.launcher, "launcher"),
        appId: meta.bundleId,
      },
      browser: { titleBarType: "native", ...browser, startPage },
    };
    await mkdir(output, { recursive: true });
    const tmp = await mkdtemp(join(output, ".build-"));
    const dest = join(output, appName + ".app");
    try {
      const app = join(tmp, appName + ".app");
      const resources = join(app, "Contents/Resources");
      await mkdir(join(resources, "assets/main"), { recursive: true });
      if (!url) {
        const assets = resolveAssetInput(
          root,
          options.assetSourcePath,
          options.assetPrefix,
          source,
        );
        if (!relative(assets.sourcePath, output).startsWith(".."))
          throw new Error("Apple output overlaps source assets");
        await cp(
          assets.sourcePath,
          join(resources, "assets", packagedAssets(assets.prefix)),
          {
            recursive: true,
            dereference: false,
            filter: async (path) => {
              if ((await lstat(path)).isSymbolicLink())
                throw new Error(
                  `Unsupported symlink in application assets: ${path}`,
                );
              return true;
            },
          },
        );
      }
      const frameworks = join(tmp, "Frameworks");
      const native = (options as InternalMuonBuildOptions).nativePluginAccess;
      if (native?.nativeArtifacts?.size) {
        generated.plugin = (await stageApplePlugins(
          target,
          native,
          plugin as unknown as MuonRuntimePluginConfig,
          mobile ? frameworks : join(app, "Contents/Frameworks"),
        )) as unknown as JsonObject;
      }
      const staged = await stageAppleServices(
        services,
        root,
        source.directory,
        pkg,
        target,
        resources,
        frameworks,
        options,
        config.sqlite,
      );
      if (staged.registry)
        Object.assign(generated, {
          serviceHost: { registry: "./" + staged.registry },
          ...(mobile ? { serviceRevision: staged.revision } : {}),
        });
      await writeFile(join(resources, "muon.json"), JSON.stringify(generated));
      let exe: string;
      if (mobile) {
        await buildIos(
          root,
          pkg,
          meta,
          settings,
          resources,
          app,
          !!url,
          native?.nativeArtifacts?.size || staged.hasFrameworks
            ? frameworks
            : undefined,
        );
        if (url) continue;
        exe = join(app, "MuonApp");
      } else {
        if (options.includeCef === false)
          throw new Error("macOS requires the bundled CEF framework.");
        exe = await buildMac(
          pkg,
          target,
          appName,
          meta,
          app,
          !!staged.registry,
        );
      }
      try {
        await rename(dest, join(tmp, "previous.app"));
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
      }
      await rename(app, dest);
      result.targets.push({
        target,
        embeddedConfig: generated,
        outputPath: dest,
        launcherPath: join(dest, relative(app, exe)),
        runtimeAppId: meta.bundleId,
      });
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  }
  return result;
};

/** Launch after Vite has bound its port. A server shutdown owns only its own process. */
export const startAppleDevelopment = (
  server: ViteDevServer,
  target: AppleTarget,
  configPath: string | undefined,
  getPolicy: () => MuonRuntimePluginConfig,
  nativePluginAccess: InternalMuonBuildOptions["nativePluginAccess"],
) => {
  let closed = false;
  let child: ReturnType<typeof spawn> | undefined;
  server.httpServer?.once("close", () => {
    closed = true;
    child?.kill();
  });
  const launch = () =>
    setImmediate(async () => {
      if (closed) return;
      const logger = server.config.logger;
      try {
        const url = server.resolvedUrls?.local[0];
        if (!url) throw new Error("Missing Vite local URL");
        logger.info(`[muon] Preparing ${target} for ${url}`);
        const build = await buildAppleApps(
          {
            root: server.config.root,
            ...(configPath ? { configPath } : {}),
            runtimePluginConfig: getPolicy(),
            ...(nativePluginAccess ? { nativePluginAccess } : {}),
          },
          [target],
          url,
        );
        const app = build.targets[0] as AppleResult;
        if (closed) return;
        if (target === "ios") {
          logger.info("[muon] Launched on iOS Simulator");
          return;
        }
        child = spawn(app.launcherPath, macLaunchArguments(), {
          stdio: "inherit",
        });
        child.once("spawn", () =>
          logger.info(`[muon] Launched ${target} (pid ${child?.pid})`),
        );
        child.once("error", (err) => logger.error(err.message));
        child.once("exit", (code, signal) => {
          if (!closed && (code || signal))
            logger.error(`Muon exited with ${signal ?? "status " + code}`);
        });
      } catch (error) {
        server.config.logger.error(String(error));
        await server.close();
        process.exitCode = 1;
      }
    });
  if (server.httpServer?.listening) launch();
  else server.httpServer?.once("listening", launch);
};
