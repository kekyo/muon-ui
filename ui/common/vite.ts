// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import type { MuonAndroidOptions } from "../android.js";
export type {
  MuonAndroidOptions,
  MuonAndroidAbi,
  MuonAndroidPluginOptions,
  MuonAndroidSigningOptions,
} from "../android.js";

import type {
  Plugin,
  ResolvedConfig,
  UserConfig,
  ViteDevServer,
  WatchOptions,
} from "vite";
import { startAppleDevelopment } from "../apple/build.ts";
import {
  appleDestination,
  isAppleTarget,
  selectHostTargets,
} from "./targets.ts";
import { isAbsolute, join, resolve } from "node:path";
import {
  readBuildConfig,
  resolveBuildTargets,
  getDefaultMuonBuildTarget,
} from "./build-config.js";
import {
  applyMuonNativePluginCatalogs,
  resolveMuonNativePlugins,
  stageMuonNativePlugins,
} from "./native-plugins.js";
import type { MuonPluginTarget } from "muon-plugin-sdk";

import {
  buildMuonApp,
  resolveMuonNodeServiceProjectsForBuildConfig,
  type MuonBuildOptions,
} from "./build.ts";
import {
  createMuonCapabilityModuleResolver,
  type MuonCapabilityModuleResolver,
  type MuonRuntimePluginConfig,
} from "./capability.js";
import {
  resolveMuonPluginAccessOptions,
  type MuonPluginAccessEntryOptions,
  type MuonPluginAccessImportOptions,
  type MuonPluginAccessOptions,
  type MuonResolvedPluginAccessOptions,
} from "./plugin-access.js";
import { collectMuonPluginFunctionPathsForAccess } from "../cef/plugin-inspector.js";
import { resolveMuonCefNotificationFunctionPaths } from "../cef/notifications.js";
import { collectMuonAndroidPluginAccess } from "../android/plugin-catalog.js";
import { startMuonViteBrowserBridge } from "../cef/vite-internals.js";
import { startAndroidCompanion } from "./development-servers.ts";
import { startAndroidDevelopment } from "../android/development.ts";
import { androidDevelopmentTls } from "../android/development-tls.ts";
import { androidDevelopmentResolver } from "../android/development-cache.ts";
import type { MuonServiceInput } from "./service-inputs.ts";
import {
  attachMuonVitePluginOptions,
  attachMuonVitePluginRuntimeState,
} from "./vite-options.js";
import {
  androidViteBundle,
  muonBuildSequenceSuppressViteBuildEnvironmentKey,
  muonBuildSequenceTargetsEnvironmentKey,
} from "./build-sequence.js";
import { createVitePackagedAssetOptions } from "./vite-assets.js";
import { createMuonProgressRenderer } from "./progress.js";
import type { InternalMuonBuildOptions } from "./build-types.ts";
import type { MuonWindowsCodeSigningOptions } from "../cef/windows-code-signing.js";
import {
  assertMuonNodeProjectViteBuildIsSafe,
  assertMuonNodeProjectVitePublicDirectoryIsSafe,
  type ResolvedMuonNodeProject,
} from "../cef/node-project.js";

export type {
  MuonWindowsCodeSigningOptions,
  MuonWindowsCodeSigningTarget,
} from "../cef/windows-code-signing.js";

type MuonWatchIgnored = NonNullable<WatchOptions["ignored"]>;

const getErrorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const developmentArguments = (argv: readonly string[]): readonly string[] => {
  const separatorIndex = argv.indexOf("--");
  return separatorIndex < 0 ? [] : argv.slice(separatorIndex + 1);
};

const androidDeviceArguments = (args: readonly string[]) => {
  const avd = args
    .find((arg) => arg.startsWith("--muon-avd="))
    ?.slice("--muon-avd=".length);
  const selectDevice = args.includes("--muon-select-device");
  if (avd !== undefined && (!avd.trim() || selectDevice))
    throw new Error(
      "Specify either --muon-avd=<name> or --muon-select-device.",
    );
  return { avd, selectDevice };
};

const developmentTarget = (
  options: MuonVitePluginOptions,
  args: readonly string[],
) => {
  const cli = args
    .find((arg) => arg.startsWith("--muon-target="))
    ?.slice("--muon-target=".length);
  const { avd, selectDevice } = androidDeviceArguments(args);
  if (avd !== undefined || selectDevice) {
    if (cli !== undefined && cli !== "android")
      throw new Error("Android device options require the Android target.");
    return "android";
  }
  if (cli === undefined && options.dev?.targets !== undefined) {
    if (options.dev.target !== undefined)
      throw new Error("Specify either dev.target or dev.targets.");
    const selected = options.dev.targets;
    if (
      !Array.isArray(selected) ||
      !selected.length ||
      selected.some((t) => t !== "android" && t !== "cef" && t !== "ios")
    )
      throw new Error("Expected dev.targets to contain android, cef, or both.");
    if (selected.includes("ios") && selected.includes("android"))
      throw new Error("Cannot combine iOS and Android on this host.");
    return selected.includes("cef")
      ? "cef"
      : selected.includes("ios")
        ? "ios"
        : "android";
  }
  const specified = cli ?? options.dev?.target;
  if (specified !== undefined) {
    if (specified !== "android" && specified !== "cef" && specified !== "ios")
      throw new Error("Expected --muon-target=android or --muon-target=cef.");
    return specified;
  }
  const targets =
    typeof options.build === "object"
      ? options.build.targets?.flatMap((value) => value.split(","))
      : undefined;
  if (targets?.length && targets.every((t) => t.trim().toLowerCase() === "ios"))
    return "ios";
  return targets?.length &&
    targets.every((target) => target.trim().toLowerCase() === "android")
    ? "android"
    : "cef";
};

/**
 * Windows PE and NSIS resource metadata options.
 */
export interface MuonWindowsResourceOptions {
  /**
   * Windows-specific icon PNG file path override.
   *
   * @remarks Only `.png` files are accepted as app inputs. muon generates the
   * required Windows `.ico` file automatically when updating PE resources or
   * creating NSIS installers. Use top-level `iconPath` for a shared static
   * application icon. Relative paths are resolved from the source that supplied
   * the option.
   * @defaultValue Uses top-level `iconPath`, then the packaged `muon-256.png`
   * icon.
   */
  iconPath?: string;

  /**
   * Product name written to the Windows version resource.
   *
   * @defaultValue Uses `windows.resource.productName`, `project.json`,
   * `package.json`, then the muon launcher name.
   */
  productName?: string;

  /**
   * File description written to the Windows version resource.
   *
   * @defaultValue Uses `windows.resource.fileDescription`, `project.json`,
   * `package.json.description`, then the product name.
   */
  fileDescription?: string;

  /**
   * Company name written to the Windows version resource.
   *
   * @defaultValue Uses `windows.resource.companyName`, `project.json`,
   * `package.json.author`, then `"Unknown"`.
   */
  companyName?: string;

  /**
   * Product and file version string.
   *
   * @remarks PE fixed version fields are normalized to four numeric parts, so
   * `1.2.3` becomes `1.2.3.0`. String fields keep the original value.
   * @defaultValue Uses `windows.resource.version`, `project.json.version`,
   * `package.json.version`, then `"0.0.0"`.
   */
  version?: string;

  /**
   * Legal copyright written to the Windows version resource.
   *
   * @defaultValue Uses `windows.resource.copyright`, `project.json`, then
   * `package.json.copyright` when available.
   */
  copyright?: string;

  /**
   * Windows resource language identifier.
   *
   * @defaultValue `1033` (`en-US`).
   */
  language?: number;

  /**
   * Windows version resource code page.
   *
   * @defaultValue `1200` (`UTF-16LE`).
   */
  codePage?: number;
}

/**
 * Linux desktop entry metadata options.
 */
export interface MuonLinuxDesktopOptions {
  /**
   * Desktop entry identifier without the `.desktop` suffix.
   *
   * @defaultValue Uses the resolved muon `appId` when it is a valid D-Bus
   * application ID, otherwise a stable ID derived from it.
   * @remarks An explicit identifier must be a valid D-Bus application ID when
   * notifications are enabled. The default remains stable when notifications
   * are disabled so the previous registration can be removed.
   */
  desktopId?: string;

  /**
   * Application display name.
   *
   * @defaultValue Uses `linux.desktop.name`, then `package.json` name.
   */
  name?: string;

  /**
   * Desktop entry comment.
   *
   * @defaultValue Uses `linux.desktop.comment`, then `package.json`
   * description.
   */
  comment?: string;

  /**
   * Linux-specific desktop icon PNG file path override.
   *
   * @remarks Only `.png` files are accepted as app inputs. Relative paths are
   * resolved from the source that supplied the option. Use top-level
   * `iconPath` for a shared static application icon.
   * @defaultValue Uses top-level `iconPath`, then the packaged `muon-256.png`
   * icon when available.
   */
  iconPath?: string;

  /**
   * Desktop menu categories.
   *
   * @defaultValue `["Utility"]`.
   */
  categories?: readonly string[];

  /**
   * Whether desktop startup notification is requested.
   *
   * @defaultValue `true`.
   */
  startupNotify?: boolean;
}

/**
 * Options for generating muon app distributions after Vite build.
 */
export interface MuonViteBuildOptions {
  /** Android metadata and prebuilt plugin inputs. Overrides muon.json android. */
  android?: MuonAndroidOptions;
  /**
   * Public target identifiers to build.
   *
   * @defaultValue Uses every supported target unless `allTargets` is `false`,
   * then the host target is used.
   */
  targets?: readonly string[];

  /**
   * Build all desktop targets and Android when the Android SDK is installed.
   *
   * @remarks Set false to build only the host target when `targets` is omitted.
   * @defaultValue `true` when `targets` is omitted.
   */
  allTargets?: boolean;

  /**
   * File name used for the app launcher.
   *
   * @remarks The .exe suffix is added automatically for Windows targets.
   * @defaultValue The sanitized package name, or `"muon-app"` when unavailable.
   */
  appName?: string;

  /**
   * Stable base application identifier used for runtime app identity.
   *
   * @remarks Windows target distributions embed `<appId>.<arch>` as their
   * runtime app identifier. Linux targets embed this value unchanged.
   *
   * @defaultValue The sanitized package name, or `"muon-app"` when unavailable.
   */
  appId?: string;

  /**
   * Parent directory that receives dist-muon/linux-amd64/ style outputs.
   *
   * @defaultValue The Vite project root.
   */
  outputRoot?: string;

  /**
   * muon config path to embed.
   *
   * @defaultValue Auto-detects `muon.json5`, `muon.jsonc`, then `muon.json`;
   * uses an empty config when none exists.
   */
  configPath?: string;

  /**
   * Static application icon PNG file path.
   *
   * @remarks The icon is used for Windows PE/NSIS resources, Linux desktop
   * entries, and the generated initial title bar icon asset. Target-specific
   * icon paths in `windowsResource` or `linuxDesktop` override this value for
   * that target.
   * @defaultValue Uses top-level `muon.json` `iconPath`, `project.json`, then
   * the packaged `muon-256.png` icon.
   */
  iconPath?: string;

  /**
   * Additional project files copied next to the generated app launcher.
   *
   * @remarks When omitted, `package.json` `files` is used as a candidate list.
   * Only regular files are copied. Asset input paths, `node_modules`, `.git`,
   * and generated target output directories are excluded. Set an empty array to
   * disable package.json files fallback.
   */
  distributionFiles?: readonly string[];

  /** Include the target's tested CEF runtime for offline startup. Defaults to false. */
  includeCef?: boolean;

  /**
   * Windows PE and NSIS resource metadata.
   *
   * @defaultValue Uses CLI options, `muon.json` `windows.resource`,
   * `project.json`, `package.json`, then muon defaults.
   */
  windowsResource?: MuonWindowsResourceOptions;

  /**
   * Windows code signing command for generated executable artifacts.
   *
   * @remarks Uses `muon.json` `windows.codeSigning` when omitted. Set false
   * to disable `muon.json` code signing.
   */
  windowsCodeSigning?: false | MuonWindowsCodeSigningOptions;

  /**
   * Linux desktop entry metadata.
   *
   * @defaultValue Uses CLI options, `muon.json` `linux.desktop`, package
   * metadata, then muon defaults.
   */
  linuxDesktop?: MuonLinuxDesktopOptions;

  /**
   * Directory containing package runtime/ and native/ folders.
   *
   * @defaultValue The installed muon package dist directory.
   */
  packageDirectory?: string;

  /**
   * Asset salt override for deterministic tests.
   *
   * @remarks Production builds should omit this option.
   * @defaultValue A random 16-byte salt.
   */
  assetSalt?: Uint8Array;
}

/**
 * Import-side capability rule for muon plugin virtual modules.
 */
export interface MuonVitePluginAccessImportOptions extends MuonPluginAccessImportOptions {}

/**
 * Plugin entry and capability import configuration for muon virtual modules.
 */
export interface MuonVitePluginAccessEntryOptions extends MuonPluginAccessEntryOptions {}

/**
 * Plugin access configuration for muon plugin virtual modules.
 */
export interface MuonVitePluginAccessOptions extends MuonPluginAccessOptions {
  /**
   * Runtime plugin entries and validate-mode import rules.
   */
  plugins?: readonly MuonVitePluginAccessEntryOptions[];
}

/**
 * Options applied only while the muon Vite development server is running.
 */
export interface MuonViteDevOptions {
  /** Application to launch. Android-only builds default to Android, others to host CEF. */
  readonly target?: "android" | "cef" | "ios";
  /** Development backends to run together on independent Vite servers. Mutually exclusive with target. */
  readonly targets?: readonly ("cef" | "android" | "ios")[];
  /** Android development options, ignored when packaging. */
  readonly android?: {
    /** One ADB serial or a list sharing the Android server. Defaults to ANDROID_SERIAL, then automatic or interactive selection. */
    readonly serial?: string | readonly string[];
    /** Name of an Android Virtual Device to reuse or launch. Mutually exclusive with serial. */
    readonly avd?: string;
    /** Development application ID. Defaults to the app's ID followed by .dev. */
    readonly applicationId?: string;
    /** DevTools frontend for the Android d shortcut. Defaults to the bundled CEF frontend. */
    readonly devtools?: "cef" | "external";
  };
  /**
   * Application config values appended to the generated Vite development config.
   *
   * @remarks These values override matching top-level `config` keys from the
   * project muon config because the generated config is loaded last. Vite build
   * and `muon run` ignore these values.
   * @defaultValue `{}`
   */
  config?: Readonly<Record<string, string>>;
}

/**
 * Options for the muon Vite development plugin.
 */
export interface MuonVitePluginOptions {
  /**
   * Directory containing muon-core runtime files such as muon-core and plugins.
   *
   * @remarks Relative paths are resolved from the Vite project root. When omitted,
   * the packaged runtime at dist/runtime/<public-target> is used.
   * @defaultValue The packaged runtime at `dist/runtime/<public-target>`.
   */
  muonPath?: string;

  /**
   * Directory containing CEF files, or a CEF archive root with Release/Resources.
   *
   * @remarks Relative paths are resolved from the Vite project root. When omitted,
   * muon-builder downloads and caches the tested CEF artifact from muonPath.
   * @defaultValue The tested CEF artifact downloaded and cached by muon-builder.
   */
  cefPath?: string;

  /**
   * Runtime staging directory used for development startup.
   *
   * @remarks Relative paths are resolved from the Vite project root.
   * @defaultValue `.muon/<public-target>`.
   */
  stagePath?: string;

  /**
   * Launch muon automatically during Vite dev startup.
   *
   * @remarks This is independent from Vite's server.open browser startup
   * option. Vite build ignores this option.
   * @defaultValue `true`
   */
  open?: boolean;

  /**
   * Enable the muon debugger defaults during Vite dev startup.
   *
   * @remarks When enabled, the generated development config enables CDP and
   * binds DevTools to F12. Vite build ignores this option.
   * @defaultValue `true`
   */
  enableDebugger?: boolean;

  /**
   * Override whether invalid HTTPS certificates for localhost are ignored
   * during development startup.
   *
   * @remarks When specified, this writes
   * `network.localAccess.allowInsecureLocalhost` to the generated development
   * config loaded after the project `muon.json`. The `muon run`
   * `--allow-insecure-localhost` flag overrides this option. Vite build ignores
   * this option, and distribution builds use `muon.json`.
   * @defaultValue The project `muon.json` value, or `false` when absent.
   */
  allowInsecureLocalhost?: boolean;

  /**
   * Close the Vite dev server when the launched UI and its services have exited.
   *
   * @remarks Vite build and `muon run` ignore this option. Recycle exits keep
   * the Vite dev server running so muon can restart. Resident services keep
   * the development session alive after the UI closes.
   * @defaultValue `true`
   */
  exitWithServer?: boolean;

  /**
   * Options used only for Vite development startup.
   *
   * @defaultValue `{}`
   */
  dev?: MuonViteDevOptions;

  /**
   * Plugin access mode and virtual module capability imports.
   *
   * @remarks Omit this option to use the `plugin` section from `muon.json`.
   * Pass plugin entries with import rules to override `muon.json` and allow
   * virtual modules such as `muon:executor`. Pass `false` to use simple
   * window-global exposure.
   * @defaultValue `muon.json` plugin config, or validate mode with no
   * capability imports.
   */
  pluginAccess?: false | MuonVitePluginAccessOptions;

  /**
   * Build app distributions from Vite output.
   *
   * @remarks Set false to disable the build hook while keeping the development
   * bridge enabled.
   * @defaultValue `true` during Vite build.
   */
  build?: boolean | MuonViteBuildOptions;
}

/**
 * Creates a Vite plugin that launches muon during Vite dev startup.
 *
 * @param options muon plugin options used for development startup and build.
 * @returns Vite plugin instance.
 * @defaultValue `options` defaults to `{}`.
 */
const muon = (options: MuonVitePluginOptions = {}): Plugin =>
  createMuonPlugin(options, undefined);
const createMuonPlugin = (
  options: MuonVitePluginOptions,
  terminal: ViteDevServer | undefined,
): Plugin => {
  let resolvedConfig: ResolvedConfig | undefined = undefined;
  let capabilityResolver: MuonCapabilityModuleResolver | undefined = undefined;
  let resolvedPluginAccess: MuonResolvedPluginAccessOptions | undefined =
    undefined;
  let loadedCapabilityRuntimePluginConfig: MuonRuntimePluginConfig | undefined =
    undefined;
  let developmentNativeTarget: MuonPluginTarget | undefined;
  let launchTarget: "android" | "cef" | "ios" = "cef";
  let closeAndroid: (() => Promise<void>) | undefined;
  let developmentCa: string | undefined;
  let developmentInputs: MuonServiceInput[] = [];

  const getRuntimePluginConfig = (): MuonRuntimePluginConfig => {
    const policy = resolveMuonRuntimePluginConfig(
      capabilityResolver,
      resolvedPluginAccess,
    );
    const artifacts = resolvedPluginAccess?.nativeArtifacts;
    return developmentNativeTarget === undefined ||
      artifacts === undefined ||
      artifacts.size === 0
      ? policy
      : applyMuonNativePluginCatalogs(
          policy,
          artifacts,
          developmentNativeTarget,
          resolvedPluginAccess!.runtimeOverlay.path!,
        );
  };

  const refreshPluginAccess = async (config: ResolvedConfig): Promise<void> => {
    const targetOverride = process.env[muonBuildSequenceTargetsEnvironmentKey];
    const targets: readonly string[] =
      targetOverride === undefined
        ? typeof options.build === "object" && !options.build.allTargets
          ? (options.build.targets ?? [])
          : []
        : JSON.parse(targetOverride);
    const normalizedTargets = targets.flatMap((target) =>
      target.split(",").map((part) => part.trim().toLowerCase()),
    );
    if (config.command === "build" && normalizedTargets.length)
      selectHostTargets(normalizedTargets, false);
    const backend =
      config.command === "serve"
        ? launchTarget
        : normalizedTargets.length &&
            normalizedTargets.every((target) => target === "android")
          ? "android"
          : normalizedTargets.length &&
              normalizedTargets.every((t) => t === "ios")
            ? "ios"
            : "cef";
    // A mixed build starts with CEF. The Android pass uses its own module IDs.
    const desktopTargets = () =>
      resolveBuildTargets({
        ...(typeof options.build === "object" ? options.build : {}),
        ...(normalizedTargets.length
          ? { targets: normalizedTargets, allTargets: false }
          : {}),
      }).filter((target) => target !== "android" && !isAppleTarget(target));
    let projectConfigIgnored = false;
    developmentInputs = [];
    resolvedPluginAccess = await resolveMuonPluginAccessOptions({
      root: config.root,
      configPath: resolveMuonConfigPathForViteCommand(config, options),
      pluginAccess: options.pluginAccess,
      ...(config.command === "serve"
        ? {
            onConfigReadError: (error: unknown): void => {
              projectConfigIgnored = true;
              config.logger.warn(
                `muon project config will be ignored because it could not be read or parsed: ${getErrorMessage(error)}`,
              );
            },
          }
        : {}),
    });
    if (
      resolvedPluginAccess.plugins.some((plugin) => plugin.native !== undefined)
    ) {
      const build = typeof options.build === "object" ? options.build : {};
      const sourceConfig = await readBuildConfig(
        config.root,
        resolveMuonConfigPathForViteCommand(config, options),
      );
      const android = {
        ...(sourceConfig.config.android as MuonAndroidOptions | undefined),
        ...build.android,
      };
      const nativeTargets: MuonPluginTarget[] =
        backend === "android"
          ? (android.abis ?? ["arm64-v8a", "x86_64"]).map(
              (abi) => `android-${abi}` as MuonPluginTarget,
            )
          : process.platform === "darwin"
            ? backend === "ios"
              ? [
                  appleDestination(
                    "ios",
                    process.arch,
                    false,
                  ) as MuonPluginTarget,
                ]
              : (selectHostTargets(
                  config.command === "serve" ? undefined : normalizedTargets,
                  config.command === "serve"
                    ? false
                    : normalizedTargets.length
                      ? false
                      : undefined,
                ).filter((t) => t.startsWith("macos-")) as MuonPluginTarget[])
            : config.command === "serve"
              ? [getDefaultMuonBuildTarget() as MuonPluginTarget]
              : desktopTargets();
      const sdkPath =
        android.sdkPath === undefined
          ? undefined
          : resolve(
              build.android?.sdkPath === undefined
                ? sourceConfig.directory
                : config.root,
              android.sdkPath,
            );
      const artifacts = await resolveMuonNativePlugins({
        root: config.root,
        directory: resolvedPluginAccess.nativeDirectory ?? config.root,
        plugins: resolvedPluginAccess.plugins,
        targets: nativeTargets,
        environment: process.env,
        ...(config.command === "serve" && backend === "android"
          ? {
              onInput: (input: MuonServiceInput) => {
                developmentInputs.push(input);
              },
            }
          : {}),
        ...(sdkPath === undefined ? {} : { androidSdkPath: sdkPath }),
      });
      resolvedPluginAccess.nativeArtifacts = artifacts;
      if (
        config.command === "serve" &&
        backend === "cef" &&
        process.platform !== "darwin"
      ) {
        const target = nativeTargets[0]!;
        developmentNativeTarget = target;
        const directory = join(config.root, ".muon/plugins/runtime", target);
        await stageMuonNativePlugins(artifacts, target, directory);
        resolvedPluginAccess.runtimeOverlay = {
          ...resolvedPluginAccess.runtimeOverlay,
          path: directory,
          plugins:
            resolvedPluginAccess.runtimeOverlay.plugins ??
            resolvedPluginAccess.plugins.map(
              ({ native: _native, imports: _imports, ...entry }) => ({
                ...entry,
                allow: entry.allow ?? [],
              }),
            ),
        };
      }
    }
    const androidAccess =
      backend === "android" && resolvedPluginAccess.mode === "validate"
        ? await collectMuonAndroidPluginAccess(
            config.root,
            resolveMuonConfigPathForViteCommand(config, options),
            typeof options.build === "object"
              ? options.build.android
              : undefined,
            resolvedPluginAccess,
          )
        : undefined;
    const notificationFunctionPaths: readonly string[] =
      backend === "cef" &&
      !projectConfigIgnored &&
      process.platform !== "darwin"
        ? resolveMuonCefNotificationFunctionPaths(
            (
              await readBuildConfig(
                config.root,
                resolveMuonConfigPathForViteCommand(config, options),
              )
            ).config.notifications,
            config.command === "serve"
              ? [getDefaultMuonBuildTarget()]
              : desktopTargets(),
          )
        : [];
    const pluginFunctionPaths =
      backend === "android"
        ? (androidAccess?.functionPaths ?? [])
        : [
            ...notificationFunctionPaths,
            ...(await collectMuonPluginFunctionPathsForAccess(
              resolvedPluginAccess,
            )),
          ];
    const resolver =
      config.command === "serve" &&
      backend === "android" &&
      options.open !== false &&
      !developmentArguments(process.argv).includes("--no-muon")
        ? androidDevelopmentResolver
        : createMuonCapabilityModuleResolver;
    capabilityResolver =
      resolvedPluginAccess.mode === "validate"
        ? await resolver(config.root, {
            ...resolvedPluginAccess.capabilityOptions,
            ...(androidAccess === undefined
              ? {}
              : { imports: androidAccess.imports }),
            backend,
            functionPaths: pluginFunctionPaths,
          })
        : undefined;
    loadedCapabilityRuntimePluginConfig = undefined;
  };

  const refreshRuntimePluginConfig =
    async (): Promise<MuonRuntimePluginConfig> => {
      if (resolvedConfig === undefined) {
        throw new Error("muon Vite plugin config was not resolved.");
      }
      await refreshPluginAccess(resolvedConfig);
      return getRuntimePluginConfig();
    };

  const plugin: Plugin = {
    name: "muon",
    config: async (
      config,
      env,
    ): Promise<Omit<UserConfig, "plugins"> | null> => {
      const args = developmentArguments(process.argv);
      const server: NonNullable<UserConfig["server"]> = {};
      developmentCa = undefined;
      if (config.server?.watch !== null)
        server.watch = createMuonWatchOptions(config.server?.watch);
      if (
        env.command === "serve" &&
        !env.isPreview &&
        options.open !== false &&
        !args.includes("--no-muon") &&
        developmentTarget(options, args) === "android"
      ) {
        if (!config.server?.https) {
          const tls = await androidDevelopmentTls(config.root ?? process.cwd());
          server.https = tls.https;
          developmentCa = tls.certificateAuthority;
        }
        if (config.server?.host === undefined) server.host = "127.0.0.1";
        // Android already forwards the WebView console through logcat.
        if (config.server?.forwardConsole === undefined)
          server.forwardConsole = false;
      }
      return { server };
    },
    configResolved: async (config): Promise<void> => {
      resolvedConfig = config;
      if (config.command === "serve")
        launchTarget = developmentTarget(
          options,
          developmentArguments(process.argv),
        );
      await refreshPluginAccess(config);
      let serviceProjects: readonly ResolvedMuonNodeProject[] = [];
      try {
        serviceProjects = await resolveMuonNodeServiceProjectsForBuildConfig(
          config.root,
          resolveMuonConfigPathForViteCommand(config, options),
        );
      } catch (error) {
        if (config.command !== "serve") {
          throw error;
        }
        config.logger.warn(
          `muon Node project preflight will be ignored because the project config could not be read or parsed: ${getErrorMessage(error)}`,
        );
      }
      if (
        process.env[muonBuildSequenceSuppressViteBuildEnvironmentKey] !== "1"
      ) {
        if (config.command === "build") {
          const outputDirectory = isAbsolute(config.build.outDir)
            ? config.build.outDir
            : resolve(config.root, config.build.outDir);
          await assertMuonNodeProjectViteBuildIsSafe(
            serviceProjects,
            outputDirectory,
            config.publicDir,
          );
        } else {
          await assertMuonNodeProjectVitePublicDirectoryIsSafe(
            serviceProjects,
            config.publicDir,
          );
        }
      }
    },
    resolveId: (source, importer) => {
      return capabilityResolver?.resolveId(source, importer)?.id;
    },
    load: (id) => {
      const source = capabilityResolver?.load(id);
      if (source !== undefined) {
        loadedCapabilityRuntimePluginConfig = getRuntimePluginConfig();
      }
      return source;
    },
    transformIndexHtml: {
      order: "pre",
      handler: (_html, context) => {
        if (
          !context.server ||
          launchTarget !== "android" ||
          !closeAndroid ||
          context.server.config.server.hmr === false
        )
          return;
        // Acknowledgements come from the running WebView, after Vite applies
        // an update. A server-side file change alone does not imply delivery.
        return [
          {
            tag: "script",
            attrs: { type: "module" },
            injectTo: "head",
            children: `if (import.meta.hot && navigator.userAgent.includes("; wv)")) {
  import.meta.hot.send("muon:android:connected");
  import.meta.hot.on("vite:afterUpdate", () => import.meta.hot.send("muon:android:updated"));
}`,
          },
        ];
      },
    },
    configureServer: async (server) => {
      const args = developmentArguments(process.argv);
      const pluginOptions = args.includes("--no-muon")
        ? { ...options, open: false }
        : options;
      if (launchTarget === "ios") selectHostTargets(["ios"], false);
      if (process.platform === "darwin" && launchTarget !== "android") {
        if (
          launchTarget === "cef" &&
          pluginOptions.open !== false &&
          options.dev?.targets?.includes("ios") &&
          !args.some((arg) => arg.startsWith("--muon-target="))
        )
          closeAndroid = startAndroidCompanion(
            server,
            (child) => createMuonPlugin(child, server),
            "ios",
          );
        if (pluginOptions.open !== false)
          startAppleDevelopment(
            server,
            launchTarget === "ios"
              ? "ios"
              : process.arch === "arm64"
                ? "macos-arm64"
                : "macos-amd64",
            typeof options.build === "object"
              ? options.build.configPath
              : undefined,
            getRuntimePluginConfig,
            resolvedPluginAccess,
          );
        return;
      }
      if (launchTarget === "android") {
        const cleanup = await startAndroidDevelopment(
          server,
          terminal ?? server,
          pluginOptions,
          androidDeviceArguments(args),
          getRuntimePluginConfig(),
          resolvedPluginAccess,
          developmentCa,
          developmentInputs,
        );
        // Vite can configure the replacement server before closing the old
        // one, including when the same inline plugin instance is reused.
        server.httpServer?.once("listening", () => {
          closeAndroid = cleanup;
        });
        return;
      }
      const together =
        pluginOptions.open !== false &&
        options.dev?.targets?.includes("android") &&
        !args.some((arg) => arg.startsWith("--muon-target="));
      if (together) {
        const cleanup = startAndroidCompanion(server, (child) =>
          createMuonPlugin(child, server),
        );
        server.httpServer?.once("listening", () => {
          closeAndroid = cleanup;
        });
      }
      await startMuonViteBrowserBridge({
        server,
        pluginOptions: together
          ? { ...pluginOptions, exitWithServer: false }
          : pluginOptions,
        refreshRuntimePluginConfig,
        platform: process.platform,
        architecture: process.arch,
        environment: process.env,
      });
    },
    closeServer: async () => {
      const close = closeAndroid;
      closeAndroid = undefined;
      await close?.();
    },
    closeBundle: async () => {
      if (resolvedConfig === undefined || resolvedConfig.command !== "build") {
        return;
      }
      if (
        process.env[muonBuildSequenceSuppressViteBuildEnvironmentKey] === "1"
      ) {
        return;
      }
      if (options.build === false) {
        return;
      }

      const buildOptions =
        typeof options.build === "object" ? options.build : {};
      const muonBuildOptions = createMuonBuildOptions(
        resolvedConfig,
        buildOptions,
        getRuntimePluginConfig(),
      );
      const progressRenderer = createMuonProgressRenderer();
      (muonBuildOptions as InternalMuonBuildOptions).androidBundle =
        androidViteBundle(resolvedConfig.inlineConfig);
      (muonBuildOptions as InternalMuonBuildOptions).iosBundle =
        androidViteBundle(resolvedConfig.inlineConfig, "ios");
      (muonBuildOptions as InternalMuonBuildOptions).progress =
        progressRenderer.report;
      if (resolvedPluginAccess !== undefined)
        (muonBuildOptions as InternalMuonBuildOptions).nativePluginAccess =
          resolvedPluginAccess;
      try {
        await buildMuonApp(muonBuildOptions);
      } finally {
        progressRenderer.flush();
      }
    },
  };

  return attachMuonVitePluginRuntimeState(
    attachMuonVitePluginOptions(plugin, options),
    {
      getResolvedConfig: () => resolvedConfig,
      getNativePluginAccess: () => resolvedPluginAccess,
      getRuntimePluginConfig: () =>
        resolvedConfig === undefined
          ? undefined
          : (loadedCapabilityRuntimePluginConfig ?? getRuntimePluginConfig()),
    },
  );
};

const isMuonStagingWatchPath = (path: string): boolean => {
  const normalized = path.replaceAll("\\", "/");
  return (
    normalized === ".muon" ||
    normalized.startsWith(".muon/") ||
    normalized.endsWith("/.muon") ||
    normalized.includes("/.muon/")
  );
};

const mergeMuonWatchIgnored = (
  ignored: WatchOptions["ignored"] | undefined,
): MuonWatchIgnored => {
  const muonIgnored = (path: string): boolean => isMuonStagingWatchPath(path);
  if (ignored === undefined) {
    return muonIgnored;
  }
  return Array.isArray(ignored)
    ? [...ignored, muonIgnored]
    : [ignored, muonIgnored];
};

const createMuonWatchOptions = (
  watch: WatchOptions | undefined,
): WatchOptions => ({
  ...(watch ?? {}),
  ignored: mergeMuonWatchIgnored(watch?.ignored),
});

const createMuonBuildOptions = (
  config: ResolvedConfig,
  buildOptions: MuonViteBuildOptions,
  runtimePluginConfig: MuonRuntimePluginConfig,
): MuonBuildOptions => {
  const outDir = isAbsolute(config.build.outDir)
    ? config.build.outDir
    : resolve(config.root, config.build.outDir);
  const packagedAssetOptions = createVitePackagedAssetOptions(config.base);
  const options: MuonBuildOptions = {
    root: config.root,
    assetSourcePath: outDir,
    assetPrefix: packagedAssetOptions.assetPrefix,
  };
  if (packagedAssetOptions.browserStartPage !== undefined) {
    options.browserStartPage = packagedAssetOptions.browserStartPage;
  }

  if (buildOptions.android !== undefined)
    options.android = buildOptions.android;
  if (buildOptions.allTargets !== undefined) {
    options.allTargets = buildOptions.allTargets;
  }
  if (buildOptions.targets !== undefined) {
    options.targets = buildOptions.targets;
  }
  if (buildOptions.appName !== undefined) {
    options.appName = buildOptions.appName;
  }
  if (buildOptions.appId !== undefined) {
    options.appId = buildOptions.appId;
  }
  if (buildOptions.outputRoot !== undefined) {
    options.outputRoot = buildOptions.outputRoot;
  }
  if (buildOptions.configPath !== undefined) {
    options.configPath = buildOptions.configPath;
  }
  if (buildOptions.iconPath !== undefined) {
    options.iconPath = buildOptions.iconPath;
  }
  if (buildOptions.includeCef !== undefined)
    options.includeCef = buildOptions.includeCef;
  if (buildOptions.distributionFiles !== undefined) {
    options.distributionFiles = buildOptions.distributionFiles;
  }
  if (buildOptions.windowsResource !== undefined) {
    options.windowsResource = buildOptions.windowsResource;
  }
  if (buildOptions.windowsCodeSigning !== undefined) {
    options.windowsCodeSigning = buildOptions.windowsCodeSigning;
  }
  if (buildOptions.linuxDesktop !== undefined) {
    options.linuxDesktop = buildOptions.linuxDesktop;
  }
  if (buildOptions.packageDirectory !== undefined) {
    options.packageDirectory = buildOptions.packageDirectory;
  }
  if (buildOptions.assetSalt !== undefined) {
    options.assetSalt = buildOptions.assetSalt;
  }
  options.runtimePluginConfig = runtimePluginConfig;

  return options;
};

const resolveMuonConfigPathForViteCommand = (
  config: ResolvedConfig,
  options: MuonVitePluginOptions,
): string | undefined => {
  if (
    typeof options.build !== "object" ||
    (config.command !== "build" &&
      process.platform !== "darwin" &&
      developmentTarget(options, developmentArguments(process.argv)) !==
        "android")
  ) {
    return undefined;
  }
  return options.build.configPath;
};

const resolveMuonRuntimePluginConfig = (
  capabilityResolver: MuonCapabilityModuleResolver | undefined,
  pluginAccess: MuonResolvedPluginAccessOptions | undefined,
): MuonRuntimePluginConfig =>
  pluginAccess?.mode === "simple"
    ? { mode: "simple", ...pluginAccess.runtimeOverlay }
    : {
        ...(capabilityResolver?.getRuntimePluginConfig() ?? {
          mode: "validate",
          capabilities: [],
        }),
        ...(pluginAccess?.runtimeOverlay ?? {}),
      };

export default muon;
