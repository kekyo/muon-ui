// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { isAbsolute, resolve } from "node:path";

import type { InlineConfig, ResolvedConfig } from "vite";

import {
  buildMuonApp,
  resolveMuonNodeServiceProjectsForBuildConfig,
  type MuonBuildOptions,
  type MuonBuildResult,
} from "./build.js";
import {
  flattenVitePluginOptions,
  getMuonVitePluginOptions,
  getMuonVitePluginRuntimeState,
} from "./vite-options.js";
import type { MuonViteBuildOptions, MuonVitePluginOptions } from "./vite.js";
import { createVitePackagedAssetOptions } from "./vite-assets.js";
import { mergeMuonWindowsResourceOptions } from "../cef/windows-resource.js";
import { mergeMuonLinuxDesktopOptions } from "../cef/linux-desktop.js";
import type { MuonProgressCallback } from "./progress.js";
import { assertMuonNodeProjectViteBuildIsSafe } from "../cef/node-project.js";
import type { MuonRuntimePluginConfig } from "./capability.js";
import type { InternalMuonBuildOptions } from "./build-types.ts";
import { selectHostTargets } from "./targets.ts";

/**
 * Environment variable used to prevent the Vite plugin build hook from running
 * when a CLI command owns the muon build sequence.
 */
export const muonBuildSequenceSuppressViteBuildEnvironmentKey =
  "MUON_SUPPRESS_VITE_MUON_BUILD";

/** CLI target override shared with the Vite config loaded in this sequence. */
export const muonBuildSequenceTargetsEnvironmentKey = "MUON_VITE_BUILD_TARGETS";

/**
 * Resolved project metadata used by the CLI build sequence.
 */
export interface MuonBuildSequenceProject {
  /** Project root used for muon config and package metadata. */
  root: string;
  /** Root passed to Vite when the sequence must run `vite build`. */
  viteBuildRoot: string;
  /** Vite base URL used by the resolved Vite build. */
  viteBase: string | undefined;
  /** Absolute Vite output directory used as muon app assets. */
  viteOutputDirectory: string | undefined;
  /** Absolute Vite public directory copied into output, when enabled. */
  vitePublicDirectory: string | undefined;
  /** muon Vite plugin options if the project config contains the plugin. */
  pluginOptions: MuonVitePluginOptions | undefined;
  /** Whether the resolved Vite config contains server proxy entries. */
  viteServerProxyConfigured: boolean;
}

/**
 * Options for running the CLI-oriented muon build sequence.
 */
export interface MuonBuildSequenceOptions extends MuonBuildOptions {
  /** Target default used only when no muon Vite plugin defines build options. */
  defaultAllTargets?: boolean;
}

interface InternalMuonBuildSequenceOptions extends MuonBuildSequenceOptions {
  environment?: NodeJS.ProcessEnv;
  progress?: MuonProgressCallback;
}

const isMissingVitePackageError = (error: unknown): boolean => {
  const candidate = error as { code?: unknown; message?: unknown };
  return (
    candidate.code === "ERR_MODULE_NOT_FOUND" &&
    typeof candidate.message === "string" &&
    candidate.message.includes("vite")
  );
};

const resolveViteOutputDirectory = (config: ResolvedConfig): string => {
  return isAbsolute(config.build.outDir)
    ? config.build.outDir
    : resolve(config.root, config.build.outDir);
};

const hasViteServerProxyConfiguration = (proxy: unknown): boolean =>
  typeof proxy === "object" && proxy !== null && Object.keys(proxy).length > 0;

// The CLI and Vite plugin can be loaded from separate bundles. Their two
// environment variables must belong to one build until Vite has finished.
let viteEnvironmentAvailable = Promise.resolve();

const withSuppressedMuonViteBuild = async <T>(
  targets: readonly string[] | undefined,
  action: () => Promise<T>,
): Promise<T> => {
  const available = viteEnvironmentAvailable;
  let release!: () => void;
  viteEnvironmentAvailable = new Promise<void>((resolve) => {
    release = resolve;
  });
  await available;
  const previous =
    process.env[muonBuildSequenceSuppressViteBuildEnvironmentKey];
  const previousTargets = process.env[muonBuildSequenceTargetsEnvironmentKey];
  try {
    process.env[muonBuildSequenceSuppressViteBuildEnvironmentKey] = "1";
    if (targets !== undefined) {
      process.env[muonBuildSequenceTargetsEnvironmentKey] =
        JSON.stringify(targets);
    }
    return await action();
  } finally {
    if (previousTargets === undefined) {
      delete process.env[muonBuildSequenceTargetsEnvironmentKey];
    } else {
      process.env[muonBuildSequenceTargetsEnvironmentKey] = previousTargets;
    }
    if (previous === undefined) {
      delete process.env[muonBuildSequenceSuppressViteBuildEnvironmentKey];
    } else {
      process.env[muonBuildSequenceSuppressViteBuildEnvironmentKey] = previous;
    }
    release();
  }
};

const findMuonVitePluginOptions = async (
  plugins: unknown,
): Promise<MuonVitePluginOptions | undefined> => {
  const flattenedPlugins = await flattenVitePluginOptions(plugins);
  const muonPlugins = flattenedPlugins
    .map((plugin) => getMuonVitePluginOptions(plugin))
    .filter(
      (pluginOptions): pluginOptions is MuonVitePluginOptions =>
        pluginOptions !== undefined,
    );

  if (muonPlugins.length > 1) {
    throw new Error(
      "Multiple muon() plugin definitions were found in vite.config.*.",
    );
  }

  return muonPlugins[0];
};

/**
 * Loads Vite configuration only far enough to discover whether a muon plugin
 * controls the build sequence.
 */
export const loadMuonBuildSequenceProject = async (
  cwd: string,
  targets?: readonly string[],
): Promise<MuonBuildSequenceProject> => {
  const resolvedCwd = resolve(cwd);
  let vite: typeof import("vite");
  try {
    vite = await import("vite");
  } catch (error) {
    if (isMissingVitePackageError(error)) {
      return {
        root: resolvedCwd,
        viteBuildRoot: resolvedCwd,
        viteBase: undefined,
        viteOutputDirectory: undefined,
        vitePublicDirectory: undefined,
        pluginOptions: undefined,
        viteServerProxyConfigured: false,
      };
    }
    throw error;
  }

  const resolvedConfig = await withSuppressedMuonViteBuild(
    targets,
    async () =>
      await vite.resolveConfig(
        { root: resolvedCwd, logLevel: "silent" } satisfies InlineConfig,
        "build",
        "production",
        "production",
      ),
  );
  const pluginOptions = await findMuonVitePluginOptions(resolvedConfig.plugins);
  if (pluginOptions === undefined) {
    return {
      root: resolvedCwd,
      viteBuildRoot: resolvedCwd,
      viteBase: undefined,
      viteOutputDirectory: undefined,
      vitePublicDirectory: undefined,
      pluginOptions: undefined,
      viteServerProxyConfigured: hasViteServerProxyConfiguration(
        resolvedConfig.server.proxy,
      ),
    };
  }

  return {
    root: resolvedConfig.root,
    viteBuildRoot: resolvedCwd,
    viteBase: resolvedConfig.base,
    viteOutputDirectory: resolveViteOutputDirectory(resolvedConfig),
    vitePublicDirectory:
      resolvedConfig.publicDir === "" ? undefined : resolvedConfig.publicDir,
    pluginOptions,
    viteServerProxyConfigured: hasViteServerProxyConfiguration(
      resolvedConfig.server.proxy,
    ),
  };
};

/**
 * Returns muon build options from a muon Vite plugin declaration.
 */
export const resolveMuonViteBuildOptions = (
  pluginOptions: MuonVitePluginOptions | undefined,
): MuonViteBuildOptions => {
  if (pluginOptions?.build === false) {
    throw new Error("muon build is disabled by muon({ build: false }).");
  }
  return typeof pluginOptions?.build === "object" ? pluginOptions.build : {};
};

const runViteBuild = async (
  inline: InlineConfig,
  targets: readonly string[] | undefined,
): Promise<{
  runtime: MuonRuntimePluginConfig | undefined;
  native:
    import("./plugin-access.js").MuonResolvedPluginAccessOptions | undefined;
}> => {
  const vite = await import("vite");
  let builtConfig: ResolvedConfig | undefined;
  await withSuppressedMuonViteBuild(targets, async () => {
    await vite.build({
      ...inline,
      logLevel: "silent",
      plugins: [
        ...(inline.plugins ?? []),
        {
          name: "muon-build-runtime-config",
          configResolved: (config) => {
            builtConfig = config;
          },
        },
      ],
    } satisfies InlineConfig);
  });
  // Read the instance that generated the bundle: resolving the config again
  // creates different capability IDs.
  const state = builtConfig?.plugins
    .map(getMuonVitePluginRuntimeState)
    .find((state) => state !== undefined);
  return {
    runtime: state?.getRuntimePluginConfig(),
    native: state?.getNativePluginAccess?.(),
  };
};

/**
 * Uses a separate Vite invocation so mobile assets and permissions agree.
 * @param inline Original command-line or programmatic Vite settings.
 * @returns A build callback writing only to the supplied temporary directory.
 */
export const androidViteBundle =
  (inline: InlineConfig, target: "android" | "ios" = "android") =>
  async (directory: string) =>
    await runViteBuild(
      {
        ...inline,
        build: {
          ...inline.build,
          outDir: directory,
          emptyOutDir: false,
          watch: null,
        },
      },
      [target],
    );

const hasExplicitTargets = (options: MuonBuildSequenceOptions): boolean =>
  options.targets !== undefined && options.targets.length > 0;

const copyDefinedBuildOptions = (
  output: MuonBuildOptions,
  input: MuonBuildSequenceOptions,
  usesViteAssets: boolean,
): void => {
  if (input.androidRelease !== undefined)
    output.androidRelease = input.androidRelease;
  if (input.android !== undefined)
    output.android = { ...output.android, ...input.android };
  if (input.assetSourcePath !== undefined) {
    if (usesViteAssets) {
      throw new Error(
        "--assets cannot be used when a muon() Vite plugin provides the build sequence.",
      );
    }
    output.assetSourcePath = input.assetSourcePath;
  }
  if (input.assetPrefix !== undefined) {
    output.assetPrefix = input.assetPrefix;
  }
  if (input.targets !== undefined && input.targets.length > 0) {
    output.targets = input.targets;
    if (input.allTargets === undefined) {
      output.allTargets = false;
    }
  }
  if (input.allTargets !== undefined) {
    output.allTargets = input.allTargets;
  }
  if (input.appName !== undefined) {
    output.appName = input.appName;
  }
  if (input.appId !== undefined) {
    output.appId = input.appId;
  }
  if (input.outputRoot !== undefined) {
    output.outputRoot = input.outputRoot;
  }
  if (input.configPath !== undefined) {
    output.configPath = input.configPath;
  }
  if (input.iconPath !== undefined) {
    output.iconPath = input.iconPath;
  }
  if (input.distributionFiles !== undefined) {
    output.distributionFiles = input.distributionFiles;
  }
  if (input.windowsResource !== undefined) {
    const windowsResource = mergeMuonWindowsResourceOptions(
      input.windowsResource,
      output.windowsResource,
    );
    if (windowsResource !== undefined) {
      output.windowsResource = windowsResource;
    }
  }
  if (input.windowsCodeSigning !== undefined) {
    output.windowsCodeSigning = input.windowsCodeSigning;
  }
  if (input.linuxDesktop !== undefined) {
    const linuxDesktop = mergeMuonLinuxDesktopOptions(
      input.linuxDesktop,
      output.linuxDesktop,
    );
    if (linuxDesktop !== undefined) {
      output.linuxDesktop = linuxDesktop;
    }
  }
  if (input.quickjsBytecode !== undefined)
    output.quickjsBytecode = input.quickjsBytecode;
  if (input.includeCef !== undefined) output.includeCef = input.includeCef;
  if (input.packageDirectory !== undefined) {
    output.packageDirectory = input.packageDirectory;
  }
  if (input.assetSalt !== undefined) {
    output.assetSalt = input.assetSalt;
  }
  if (input.includeRuntimeHelper !== undefined) {
    output.includeRuntimeHelper = input.includeRuntimeHelper;
  }
};

/**
 * Resolves native build options after generating the project's Vite assets.
 * @param options - Project and target options for the build sequence.
 * @param loadedProject - Project configuration already resolved by the caller.
 * @returns Build options containing the policy generated for these exact assets.
 * @remarks Reuse these options when producing multiple distributions from the
 * same bundle; resolving Vite again creates different capability identifiers.
 */
export const resolveMuonBuildSequenceOptions = async (
  options: MuonBuildSequenceOptions = {},
  loadedProject?: MuonBuildSequenceProject,
): Promise<MuonBuildOptions> => {
  if (options.targets?.length || options.allTargets)
    selectHostTargets(options.targets, options.allTargets);
  const internalOptions = options as InternalMuonBuildSequenceOptions;
  const progress = internalOptions.progress;
  const project =
    loadedProject ??
    (await loadMuonBuildSequenceProject(
      options.root ?? process.cwd(),
      options.allTargets ? selectHostTargets(undefined, true) : options.targets,
    ));
  const pluginBuildOptions = resolveMuonViteBuildOptions(project.pluginOptions);
  const usesViteAssets = project.pluginOptions !== undefined;
  const buildOptions: MuonBuildOptions = {
    root: project.root,
  };

  if (usesViteAssets) {
    if (project.viteOutputDirectory === undefined) {
      throw new Error("Vite output directory could not be resolved.");
    }
    Object.assign(buildOptions, pluginBuildOptions);
    const effectiveConfigPath =
      options.configPath ?? pluginBuildOptions.configPath;
    const nodeProjects = await resolveMuonNodeServiceProjectsForBuildConfig(
      project.root,
      effectiveConfigPath,
    );
    await assertMuonNodeProjectViteBuildIsSafe(
      nodeProjects,
      project.viteOutputDirectory,
      project.vitePublicDirectory ?? "",
    );
    const packagedAssetOptions = createVitePackagedAssetOptions(
      project.viteBase ?? "/",
    );
    buildOptions.assetSourcePath = project.viteOutputDirectory;
    buildOptions.assetPrefix = packagedAssetOptions.assetPrefix;
    if (packagedAssetOptions.browserStartPage !== undefined) {
      buildOptions.browserStartPage = packagedAssetOptions.browserStartPage;
    }
    progress?.({
      phase: "build",
      status: "Running Vite build",
    });
    const inline = { root: project.viteBuildRoot };
    const runtimePluginConfig = await runViteBuild(
      inline,
      options.allTargets ? selectHostTargets(undefined, true) : options.targets,
    );
    (buildOptions as InternalMuonBuildOptions).androidBundle =
      androidViteBundle(inline);
    (buildOptions as InternalMuonBuildOptions).iosBundle = androidViteBundle(
      inline,
      "ios",
    );
    if (runtimePluginConfig.runtime !== undefined) {
      buildOptions.runtimePluginConfig = runtimePluginConfig.runtime;
    }
    if (runtimePluginConfig.native !== undefined)
      (buildOptions as InternalMuonBuildOptions).nativePluginAccess =
        runtimePluginConfig.native;
  } else if (
    options.defaultAllTargets !== undefined &&
    options.allTargets === undefined &&
    !hasExplicitTargets(options)
  ) {
    buildOptions.allTargets = options.defaultAllTargets;
  }

  copyDefinedBuildOptions(buildOptions, options, usesViteAssets);
  if (internalOptions.environment !== undefined) {
    (buildOptions as InternalMuonBuildOptions).environment =
      internalOptions.environment;
  }
  if (progress !== undefined) {
    (buildOptions as InternalMuonBuildOptions).progress = progress;
  }
  return buildOptions;
};

/**
 * Runs the project build sequence used by `muon build` and `muon pack`.
 * @param options - Project and target options for the build sequence.
 * @param loadedProject - Project configuration already resolved by the caller.
 * @returns The distributions built from the generated assets and policy.
 */
export const runMuonBuildSequence = async (
  options: MuonBuildSequenceOptions = {},
  loadedProject?: MuonBuildSequenceProject,
): Promise<MuonBuildResult> =>
  await buildMuonApp(
    await resolveMuonBuildSequenceOptions(options, loadedProject),
  );
