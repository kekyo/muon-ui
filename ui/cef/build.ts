// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { type Stats } from "node:fs";
import {
  chmod,
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { createHash, randomBytes } from "node:crypto";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from "node:path";
import { tmpdir } from "node:os";
import {
  applyMuonNativePluginCatalogs,
  resolveMuonNativePlugins,
  stageMuonNativePlugins,
} from "../common/native-plugins.js";
import { resolveMuonPluginAccessOptions } from "../common/plugin-access.js";
import {
  resolveActivation,
  windowsRegistration,
} from "../common/activation.js";
import { resolveMuonNotificationConfig } from "../common/notification-config.js";
import {
  resolveMuonServices,
  type MuonResolvedService,
} from "../common/service-config.ts";
import { stageMuonDesktopServices } from "./services.ts";

import AdmZip from "adm-zip";

import {
  embedMuonConfigInLauncherFile,
  embedMuonConfigInRuntime,
} from "./embed-config.js";

import {
  getMuonTargetDescriptor,
  getMuonTargetRuntimeAppId,
  type MuonDesktopTarget,
  type MuonTargetDescriptor,
} from "../common/targets.js";
import {
  resolveMuonWindowsResource,
  stripBuildOnlyWindowsResourceConfig,
  updateWindowsPeIconResource,
  updateWindowsPeResources,
  type ResolvedMuonWindowsResource,
} from "./windows-resource.js";
import {
  resolveMuonLinuxDesktop,
  stripBuildOnlyLinuxDesktopConfig,
  writeLinuxDesktopDistributionFiles,
  type ResolvedMuonLinuxDesktop,
} from "./linux-desktop.js";
import {
  resolveMuonWindowsCodeSigning,
  signWindowsExecutable,
  stripBuildOnlyWindowsCodeSigningConfig,
  type ResolvedMuonWindowsCodeSigning,
} from "./windows-code-signing.js";
import { appIconAssetEntryName, appIconAssetUrl } from "../common/app-icon.js";
import type { MuonRuntimePluginConfig } from "../common/capability.js";
import {
  expandMuonServicePermissions,
  selectMuonPluginFunctionPaths,
} from "../common/capability.ts";
import type { MuonProgressCallback } from "../common/progress.js";
import {
  assertMuonNodeProjectAssetSourceIsSafe,
  assertMuonNodeProjectStagingIsSafe,
  createMuonNodeRuntimeRequirement,
  resolveMuonNodeServiceProjects,
  type MuonNodeRuntimeRequirement,
  type ResolvedMuonNodeProject,
} from "./node-project.ts";

import type {
  InternalMuonBuildOptions,
  MuonBuildOptions,
  MuonBuildAssetResult,
  MuonDesktopBuildTargetResult,
  MuonBuildResult,
} from "../common/build-types.js";
import {
  JsonObject,
  AssetInput,
  BuildConfig,
  resolvePackageDirectory,
  resolveBuildTargets,
  resolveAssetInput,
  readPackageJson,
  resolveAppName,
  resolveAppId,
  readBuildConfig,
  isJsonObject,
} from "../common/build-config.js";
import { bundleMuonCef } from "./prepare.js";
const appConfigSourcePath = "./assets.zip";

const muonLicenseFileName = "CREDITS.md";

const directoryMode = 0o755;

const executableMode = 0o755;

const assetSaltByteLength = 16;

type ZipEntry = {
  name: string;
  data: Buffer;
};

type DistributionFile = {
  sourcePath: string;
  fileName: string;
};

/**
 * Builds muon app distribution directories with optional CEF bundles.
 */
export const buildDesktopMuonApp = async (
  options: MuonBuildOptions = {},
): Promise<
  Omit<MuonBuildResult, "targets"> & { targets: MuonDesktopBuildTargetResult[] }
> => {
  const internalOptions = options as InternalMuonBuildOptions;
  const browserProfilePathOverride = internalOptions.browserProfilePathOverride;
  const environment = internalOptions.environment ?? process.env;
  const progress = internalOptions.progress;
  const root = resolve(options.root ?? process.cwd());
  const packageDirectory = resolvePackageDirectory(options.packageDirectory);
  const targets = resolveBuildTargets(options).map((target) => {
    if (
      target === "android" ||
      target === "ios" ||
      target === "macos-arm64" ||
      target === "macos-amd64"
    )
      throw new Error(`${target} is not a Linux or Windows target.`);
    return target;
  });
  const outputRoot = resolve(root, options.outputRoot ?? ".");
  const packageJson = await readPackageJson(root);
  const appName = resolveAppName(packageJson, options.appName);
  const appId = resolveAppId(packageJson, options.appId);
  const buildConfig = await readBuildConfig(root, options.configPath);
  const services = await resolveMuonServices(
    buildConfig.config.services,
    buildConfig.directory,
    targets,
    {
      sqlite: buildConfig.config.sqlite,
      root,
      environment,
      packageDirectory,
      ...(options.quickjsBytecode === false ? { quickjsBytecode: false } : {}),
    },
  );
  const notifications = resolveMuonNotificationConfig(
    buildConfig.config.notifications,
  );
  const sourcePluginConfig = buildConfig.config.plugin;
  const hasNativeReferences =
    isJsonObject(sourcePluginConfig) &&
    Array.isArray(sourcePluginConfig.plugins) &&
    sourcePluginConfig.plugins.some(
      (entry) => isJsonObject(entry) && entry.native !== undefined,
    );
  const nativeAccess =
    internalOptions.nativePluginAccess ??
    (hasNativeReferences
      ? await resolveMuonPluginAccessOptions({
          root,
          configPath: options.configPath,
          pluginAccess: { mode: options.runtimePluginConfig?.mode ?? "simple" },
        })
      : undefined);
  const nativeArtifacts =
    nativeAccess === undefined
      ? new Map()
      : (nativeAccess.nativeArtifacts ??
        (await resolveMuonNativePlugins({
          root,
          directory: nativeAccess.nativeDirectory ?? buildConfig.directory,
          plugins: nativeAccess.plugins,
          targets,
          environment,
        })));
  const runtimePluginConfig = options.runtimePluginConfig ?? {
    mode: "simple",
  };
  const nodeProjects = services.flatMap((service) =>
    service.runtime === "node" ? [service.project] : [],
  );
  const nodeRuntimeRequirement = createMuonNodeRuntimeRequirement(nodeProjects);
  for (const target of targets) {
    await assertMuonNodeProjectStagingIsSafe(
      nodeProjects,
      join(
        outputRoot,
        getMuonTargetDescriptor(target).distributionDirectoryName,
      ),
    );
  }
  const {
    android: _androidBuildConfig,
    services: _serviceBuildConfig,
    ...desktopConfig
  } = buildConfig.config;
  const sourceConfig = applyRuntimePluginConfig(
    {
      ...desktopConfig,
      notifications,
      ...(buildConfig.config.activation === undefined
        ? {}
        : { activation: resolveActivation(buildConfig.config.activation) }),
    },
    runtimePluginConfig,
  );
  if (nativeArtifacts.size > 0) {
    const plugin = sourceConfig.plugin as JsonObject;
    plugin.path = "./plugins";
    if (Array.isArray(plugin.plugins))
      plugin.plugins = plugin.plugins.map((entry: JsonObject) => {
        const { native: _native, ...runtime } = entry;
        return runtime;
      });
  }
  assertNoUserInitialTitleBarIcon(sourceConfig);
  validateLauncherConfig(sourceConfig);
  const resolvedBuildConfig: BuildConfig = {
    ...buildConfig,
    config: sourceConfig,
  };
  const assetInput = resolveAssetInput(
    root,
    options.assetSourcePath,
    options.assetPrefix,
    resolvedBuildConfig,
  );
  await assertMuonNodeProjectAssetSourceIsSafe(
    nodeProjects,
    assetInput.sourcePath,
  );
  const windowsResource = await resolveMuonWindowsResource({
    root,
    packageDirectory,
    packageJson,
    muonConfig: sourceConfig,
    muonConfigDirectory: buildConfig.directory,
    options: options.windowsResource,
    appIconPath: options.iconPath,
    defaults: {
      productName: appName,
      fileDescription: appName,
      companyName: "Unknown",
      version: "0.0.0",
      copyright: undefined,
    },
  });
  const windowsCodeSigning = resolveMuonWindowsCodeSigning({
    muonConfig: sourceConfig,
    options: options.windowsCodeSigning,
  });
  const linuxDesktop = await resolveMuonLinuxDesktop({
    root,
    packageDirectory,
    muonConfig: sourceConfig,
    muonConfigDirectory: buildConfig.directory,
    options: options.linuxDesktop,
    appIconPath: options.iconPath,
    defaults: {
      desktopId: appId,
      name: resolveLinuxDesktopDefaultName(packageJson, appName),
      comment: resolvePackageDescription(packageJson),
      categories: ["Utility"],
      startupNotify: true,
    },
  });
  const salt = Buffer.from(
    options.assetSalt ?? randomBytes(assetSaltByteLength),
  );
  const distributionFiles = await resolveDistributionFiles({
    root,
    packageJson,
    configuredFiles: options.distributionFiles,
    assetSourcePath: assetInput.sourcePath,
    outputPaths: targets.map((target) =>
      join(
        outputRoot,
        getMuonTargetDescriptor(target).distributionDirectoryName,
      ),
    ),
  });

  const results: MuonDesktopBuildTargetResult[] = [];

  for (let index = 0; index < targets.length; index += 1) {
    const target = targets[index] as MuonDesktopTarget;
    progress?.({
      phase: "build",
      status: `Building muon target ${target} (${index + 1}/${targets.length})`,
    });
    const result = await buildMuonTarget({
      packageDirectory,
      root,
      outputRoot,
      appName,
      appId,
      target,
      assetInput,
      sourceConfig,
      nativeArtifacts,
      services,
      windowsResource,
      windowsCodeSigning,
      linuxDesktop,
      distributionFiles,
      nodeRuntimeRequirement,
      salt,
      environment,
      browserStartPage: options.browserStartPage,
      browserProfilePathOverride,
      includeRuntimeHelper: options.includeRuntimeHelper === true,
      includeCef: options.includeCef === true,
      progress,
    });
    results.push(result);
    progress?.({
      phase: "build",
      status: `Built ${result.outputPath}`,
    });
  }

  return {
    root,
    appName,
    appId,
    targets: results,
  };
};

const readStringArray = (value: unknown, label: string): readonly string[] => {
  if (
    Array.isArray(value) &&
    value.every((entry) => typeof entry === "string")
  ) {
    return value;
  }
  throw new Error(`${label} must be an array of strings.`);
};

const readDistributionFileCandidates = (
  packageJson: JsonObject,
  configuredFiles: readonly string[] | undefined,
): readonly string[] => {
  if (configuredFiles !== undefined) {
    return readStringArray(configuredFiles, "muon distributionFiles");
  }
  if (packageJson.files === undefined) {
    return [];
  }
  return readStringArray(packageJson.files, "package.json files");
};

const isSameOrInsidePath = (parentPath: string, path: string): boolean => {
  const relativePath = relative(parentPath, path);
  return (
    relativePath === "" ||
    (!relativePath.startsWith("..") && !isAbsolute(relativePath))
  );
};

const isExcludedDistributionFilePath = (
  path: string,
  excludedPaths: readonly string[],
): boolean =>
  excludedPaths.some((excludedPath) => isSameOrInsidePath(excludedPath, path));

const resolveDistributionFiles = async (input: {
  root: string;
  packageJson: JsonObject;
  configuredFiles: readonly string[] | undefined;
  assetSourcePath: string;
  outputPaths: readonly string[];
}): Promise<DistributionFile[]> => {
  const candidates = readDistributionFileCandidates(
    input.packageJson,
    input.configuredFiles,
  );
  const excludedPaths = [
    resolve(input.root, "node_modules"),
    resolve(input.root, ".git"),
    input.assetSourcePath,
    ...input.outputPaths,
  ];
  const destinationNames = new Set<string>();
  const files: DistributionFile[] = [];

  for (const candidate of candidates) {
    if (candidate.trim() === "") {
      throw new Error("muon distribution file path must not be empty.");
    }
    if (isAbsolute(candidate)) {
      throw new Error(
        `muon distribution file path must be relative: ${candidate}`,
      );
    }

    const sourcePath = resolve(input.root, candidate);
    if (!isSameOrInsidePath(input.root, sourcePath)) {
      throw new Error(
        `muon distribution file path must stay inside the project root: ${candidate}`,
      );
    }
    if (isExcludedDistributionFilePath(sourcePath, excludedPaths)) {
      continue;
    }

    const stats = await statOrUndefined(sourcePath);
    if (stats === undefined) {
      throw new Error(`muon distribution file does not exist: ${candidate}`);
    }
    if (!stats.isFile()) {
      throw new Error(
        `muon distribution file must be a regular file: ${candidate}`,
      );
    }

    const fileName = basename(sourcePath);
    if (destinationNames.has(fileName)) {
      throw new Error(
        `Duplicate muon distribution file destination: ${fileName}`,
      );
    }
    destinationNames.add(fileName);
    files.push({ sourcePath, fileName });
  }

  return files;
};

const resolveLinuxDesktopDefaultName = (
  packageJson: JsonObject,
  appName: string,
): string =>
  typeof packageJson.name === "string" && packageJson.name.trim() !== ""
    ? packageJson.name.trim()
    : appName;

const resolvePackageDescription = (packageJson: JsonObject): string =>
  typeof packageJson.description === "string"
    ? packageJson.description.trim()
    : "";

/**
 * Resolves Node service projects before Vite or packaging changes any output.
 * @param root - Application root used to locate the configuration.
 * @param configPath - Explicit configuration or undefined for default lookup.
 * @returns Service project directories and their runtime constraints.
 */
export const resolveMuonNodeServiceProjectsForBuildConfig = async (
  root: string,
  configPath: string | undefined,
): Promise<readonly ResolvedMuonNodeProject[]> => {
  const buildConfig = await readBuildConfig(root, configPath);
  return await resolveMuonNodeServiceProjects(
    buildConfig.config,
    buildConfig.directory,
  );
};

const applyRuntimePluginConfig = (
  sourceConfig: JsonObject,
  runtimePluginConfig: MuonRuntimePluginConfig | undefined,
): JsonObject => {
  if (runtimePluginConfig === undefined) {
    return sourceConfig;
  }

  const sourcePlugin = sourceConfig.plugin;
  if (sourcePlugin !== undefined && !isJsonObject(sourcePlugin)) {
    throw new Error(
      "muon.json plugin must be an object when runtime plugin config is applied.",
    );
  }
  const plugin: JsonObject = sourcePlugin ?? {};
  const merged: JsonObject = { ...plugin, ...runtimePluginConfig };
  if (Array.isArray(merged.plugins)) {
    merged.plugins = merged.plugins.map((entry) => {
      if (
        !isJsonObject(entry) ||
        entry.name !== "internal" ||
        !Array.isArray(entry.allow) ||
        !entry.allow.every((value) => typeof value === "string")
      )
        return entry;
      return {
        ...entry,
        allow: expandMuonServicePermissions(entry.allow as string[]),
      };
    });
  }

  return {
    ...sourceConfig,
    plugin: merged,
  };
};

const buildMuonTarget = async (input: {
  packageDirectory: string;
  root: string;
  outputRoot: string;
  appName: string;
  appId: string;
  target: MuonDesktopTarget;
  assetInput: AssetInput;
  sourceConfig: JsonObject;
  nativeArtifacts: ReadonlyMap<
    string,
    import("muon-plugin-sdk/artifact").ResolvedPluginArtifact
  >;
  services: readonly MuonResolvedService[];
  windowsResource: ResolvedMuonWindowsResource;
  windowsCodeSigning: ResolvedMuonWindowsCodeSigning | undefined;
  linuxDesktop: ResolvedMuonLinuxDesktop;
  distributionFiles: readonly DistributionFile[];
  nodeRuntimeRequirement: MuonNodeRuntimeRequirement | undefined;
  salt: Buffer;
  environment: NodeJS.ProcessEnv;
  browserStartPage: string | undefined;
  browserProfilePathOverride: string | undefined;
  includeRuntimeHelper: boolean;
  includeCef: boolean;
  progress: MuonProgressCallback | undefined;
}): Promise<MuonDesktopBuildTargetResult> => {
  const descriptor = getMuonTargetDescriptor(input.target);
  const sourceRuntimePath = join(
    input.packageDirectory,
    "runtime",
    input.target,
  );
  const sourceLauncherPath = join(
    input.packageDirectory,
    "native",
    input.target,
    descriptor.launcherExecutableName,
  );
  const sourceRuntimeHelperPath =
    input.includeRuntimeHelper &&
    descriptor.runtimeHelperExecutableName !== undefined
      ? join(
          input.packageDirectory,
          "native",
          input.target,
          descriptor.runtimeHelperExecutableName,
        )
      : undefined;
  const outputPath = join(
    input.outputRoot,
    descriptor.distributionDirectoryName,
  );
  const launcherPath = join(
    outputPath,
    getLauncherFileName(input.appName, descriptor),
  );
  const runtimeHelperPath =
    sourceRuntimeHelperPath === undefined ||
    descriptor.runtimeHelperExecutableName === undefined
      ? undefined
      : join(outputPath, descriptor.runtimeHelperExecutableName);
  const assetZipPath = join(outputPath, "assets.zip");
  const runtimeAppId = getMuonTargetRuntimeAppId(input.appId, input.target);
  const appIconPath =
    descriptor.os === "windows"
      ? input.windowsResource.iconPath
      : input.linuxDesktop.iconPath;
  const notificationRegistration =
    descriptor.os === "windows" &&
    resolveMuonNotificationConfig(input.sourceConfig.notifications).enabled
      ? createWindowsNotificationRegistration(
          runtimeAppId,
          input.windowsResource.productName,
        )
      : undefined;

  await assertDirectory(sourceRuntimePath, `muon runtime for ${input.target}`);
  const runtimeFiles = await resolveRuntimeFiles(
    descriptor,
    sourceRuntimePath,
    input.sourceConfig.plugin,
    input.services.length > 0,
    input.nodeRuntimeRequirement !== undefined,
  );
  await verifyTargetInputs({
    sourceRuntimePath,
    sourceLauncherPath,
    sourceRuntimeHelperPath,
    runtimeFiles,
    target: input.target,
  });

  await rm(outputPath, { recursive: true, force: true });
  await mkdir(outputPath, { recursive: true, mode: directoryMode });
  for (const { name, executable } of runtimeFiles) {
    const destination = join(outputPath, name);
    await copyFile(join(sourceRuntimePath, name), destination);
    if (executable) await chmod(destination, executableMode);
  }
  await copyFile(sourceLauncherPath, launcherPath);
  await chmod(launcherPath, executableMode);
  if (
    sourceRuntimeHelperPath !== undefined &&
    runtimeHelperPath !== undefined
  ) {
    await copyFile(sourceRuntimeHelperPath, runtimeHelperPath);
    await chmod(runtimeHelperPath, executableMode);
  }
  await copyDistributionFiles(input.distributionFiles, outputPath);
  if (
    descriptor.os === "windows" &&
    input.sourceConfig.activation !== undefined
  ) {
    const script = await windowsRegistration(
      resolveActivation(input.sourceConfig.activation),
      runtimeAppId,
      basename(launcherPath),
    );
    await writeFile(join(outputPath, "Register-Muon.ps1"), "\uFEFF" + script);
  }
  if (notificationRegistration !== undefined) {
    await copyFile(appIconPath, join(outputPath, "notification-icon.png"));
  }
  if (input.nativeArtifacts.size > 0)
    await stageMuonNativePlugins(
      input.nativeArtifacts,
      input.target,
      join(outputPath, "plugins"),
    );
  const serviceRegistry = await stageMuonDesktopServices(
    input.services,
    input.target,
    outputPath,
  );
  const serviceConfig: JsonObject =
    serviceRegistry === undefined
      ? input.sourceConfig
      : {
          ...input.sourceConfig,
          serviceHost: { registry: "./" + serviceRegistry },
        };

  input.progress?.({
    phase: "build",
    status: "Creating assets.zip",
  });
  const asset = await writeAssetArchive(
    input.assetInput,
    assetZipPath,
    input.salt,
    [{ name: appIconAssetEntryName, data: await readFile(appIconPath) }],
  );
  const embeddedConfig = createEmbeddedConfig(
    input.nativeArtifacts.size === 0
      ? serviceConfig
      : {
          ...serviceConfig,
          plugin: applyMuonNativePluginCatalogs(
            input.sourceConfig.plugin as unknown as MuonRuntimePluginConfig,
            input.nativeArtifacts,
            input.target,
            "./plugins",
          ),
        },
    asset,
    runtimeAppId,
    input.linuxDesktop.desktopId,
    appIconAssetUrl,
    input.browserStartPage,
    input.browserProfilePathOverride,
    notificationRegistration,
  );
  if (input.includeCef)
    input.progress?.({
      phase: "build",
      status: `Bundling CEF for ${input.target}`,
    });
  const launcherEmbeddedConfig = createLauncherEmbeddedConfig(
    embeddedConfig,
    input.nodeRuntimeRequirement,
    input.includeCef
      ? await bundleMuonCef(
          input.packageDirectory,
          input.target,
          outputPath,
          input.environment,
        )
      : undefined,
  );

  input.progress?.({
    phase: "build",
    status: "Embedding config",
  });
  await withTemporaryConfig(embeddedConfig, async (configPath) => {
    await embedMuonConfigInRuntime({
      runtimePath: outputPath,
      configPath,
      outputRuntimePath: undefined,
    });
  });
  await withTemporaryConfig(launcherEmbeddedConfig, async (configPath) => {
    await embedMuonConfigInLauncherFile({
      launcherPath: launcherPath,
      configPath,
      outputPath: undefined,
    });
    if (runtimeHelperPath !== undefined) {
      await embedMuonConfigInLauncherFile({
        launcherPath: runtimeHelperPath,
        configPath,
        outputPath: undefined,
      });
    }
  });

  if (descriptor.os === "windows") {
    input.progress?.({
      phase: "build",
      status: "Updating Windows resources",
    });
    await updateWindowsPeIconResource({
      executablePath: join(outputPath, descriptor.runtimeExecutableName),
      resource: input.windowsResource,
      environment: input.environment,
      cwd: input.root,
    });
    await updateWindowsPeResources({
      executablePath: launcherPath,
      resource: input.windowsResource,
      environment: input.environment,
      cwd: input.root,
    });
    if (input.windowsCodeSigning !== undefined) {
      input.progress?.({
        phase: "build",
        status: "Signing Windows executables",
      });
    }
    await signWindowsExecutable({
      codeSigning: input.windowsCodeSigning,
      kind: "runtime",
      target: input.target,
      path: join(outputPath, descriptor.runtimeExecutableName),
      cwd: input.root,
      environment: input.environment,
    });
    await signWindowsExecutable({
      codeSigning: input.windowsCodeSigning,
      kind: "launcher",
      target: input.target,
      path: launcherPath,
      cwd: input.root,
      environment: input.environment,
    });
  } else if (descriptor.os === "linux") {
    input.progress?.({
      phase: "build",
      status: "Writing Linux desktop files",
    });
    await writeLinuxDesktopDistributionFiles(outputPath, input.linuxDesktop);
  }

  return {
    target: input.target,
    distributionDirectoryName: descriptor.distributionDirectoryName,
    outputPath,
    launcherPath,
    ...(runtimeHelperPath === undefined ? {} : { runtimeHelperPath }),
    asset,
    runtimeAppId,
    embeddedConfig,
    ...(descriptor.os === "linux" ? { linuxDesktop: input.linuxDesktop } : {}),
  };
};

const verifyTargetInputs = async (input: {
  sourceRuntimePath: string;
  sourceLauncherPath: string;
  sourceRuntimeHelperPath: string | undefined;
  runtimeFiles: readonly { name: string; executable: boolean }[];
  target: MuonDesktopTarget;
}): Promise<void> => {
  await assertFile(
    input.sourceLauncherPath,
    `muon launcher for ${input.target}`,
  );
  if (input.sourceRuntimeHelperPath !== undefined) {
    await assertFile(
      input.sourceRuntimeHelperPath,
      `muon runtime helper for ${input.target}`,
    );
  }
  for (const { name } of input.runtimeFiles) {
    await assertFile(
      join(input.sourceRuntimePath, name),
      `muon runtime file ${name} for ${input.target}`,
    );
  }
};

const getLauncherFileName = (
  appName: string,
  descriptor: MuonTargetDescriptor,
): string => {
  if (
    descriptor.launcherExtension.length > 0 &&
    !appName.endsWith(descriptor.launcherExtension)
  ) {
    return `${appName}${descriptor.launcherExtension}`;
  }

  return appName;
};

const resolveRuntimeFiles = async (
  descriptor: MuonTargetDescriptor,
  sourceRuntimePath: string,
  plugin: unknown,
  needsServiceHost: boolean,
  needsNodeBridge: boolean,
): Promise<{ name: string; executable: boolean }[]> => {
  const executables = [descriptor.runtimeExecutableName];
  if (needsServiceHost)
    executables.push("muon-service-host" + descriptor.launcherExtension);
  if (
    descriptor.os === "linux" &&
    isJsonObject(plugin) &&
    Array.isArray(plugin.plugins)
  ) {
    const internal = plugin.plugins.find(
      (entry) => isJsonObject(entry) && entry.name === "internal",
    );
    if (
      Array.isArray(internal?.allow) &&
      selectMuonPluginFunctionPaths(["muon.executor.spawn"], internal.allow)
        .length > 0
    )
      executables.push("muon-executor-supervisor");
  }
  const files = [...descriptor.runtimeLibraryNames, muonLicenseFileName];
  if (needsNodeBridge) files.push("node-service-bridge.mjs");
  const patterns = descriptor.optionalRuntimeFilePatterns;
  if (patterns)
    files.push(
      ...(await readdir(sourceRuntimePath)).filter((name) =>
        patterns.some((pattern) => pattern.test(name)),
      ),
    );
  return [
    ...executables.map((name) => ({ name, executable: true })),
    ...files.map((name) => ({ name, executable: false })),
  ];
};

const copyDistributionFiles = async (
  files: readonly DistributionFile[],
  outputPath: string,
): Promise<void> => {
  for (const file of files) {
    if (/^cef-(?:bundle|update)(?:[\\/]|$)/iu.test(file.fileName))
      throw new Error(`Reserved muon distribution path: ${file.fileName}`);
    const destinationPath = join(outputPath, file.fileName);
    if ((await statOrUndefined(destinationPath)) !== undefined) {
      throw new Error(
        `muon distribution file destination already exists: ${file.fileName}`,
      );
    }
    await copyFile(file.sourcePath, destinationPath);
  }
};

const writeAssetArchive = async (
  input: AssetInput,
  outputPath: string,
  salt: Buffer,
  extraEntries: readonly ZipEntry[],
): Promise<MuonBuildAssetResult> => {
  const sourceStats = await statOrUndefined(input.sourcePath);
  if (sourceStats === undefined) {
    throw new Error(`muon asset source does not exist: ${input.sourcePath}`);
  }

  const archive = sourceStats.isDirectory()
    ? await createAssetArchiveFromDirectory(input, extraEntries)
    : sourceStats.isFile()
      ? await createAssetArchiveFromZipFile(input.sourcePath, extraEntries)
      : undefined;
  if (archive === undefined) {
    throw new Error(
      `muon asset source is not a directory or file: ${input.sourcePath}`,
    );
  }
  await writeFile(outputPath, archive);

  const signature = createHash("sha256")
    .update(archive)
    .update(salt)
    .digest("hex");
  return {
    path: outputPath,
    signature,
    salt: salt.toString("hex"),
    entryCount: sourceStats.isDirectory()
      ? readZipEntryCount(archive, outputPath)
      : readZipEntryCount(archive, input.sourcePath),
  };
};

const createAssetArchiveFromDirectory = async (
  input: AssetInput,
  extraEntries: readonly ZipEntry[],
): Promise<Buffer> => {
  const entries = await collectZipEntries(input.sourcePath, input.prefix);
  if (entries.length === 0) {
    throw new Error(`muon asset source has no files: ${input.sourcePath}`);
  }

  return createZipArchive(appendZipEntries(entries, extraEntries));
};

const createAssetArchiveFromZipFile = async (
  sourcePath: string,
  extraEntries: readonly ZipEntry[],
): Promise<Buffer> => {
  const zip = new AdmZip(await readFile(sourcePath));
  for (const entry of extraEntries) {
    assertSafeZipEntryName(entry.name);
    if (zip.getEntry(entry.name) !== null) {
      throw new Error(
        `muon app icon asset entry already exists: ${entry.name}`,
      );
    }
    zip.addFile(entry.name, entry.data);
  }
  return zip.toBuffer();
};

const appendZipEntries = (
  entries: readonly ZipEntry[],
  extraEntries: readonly ZipEntry[],
): ZipEntry[] => {
  const output = [...entries];
  const names = new Set(entries.map((entry) => entry.name));
  for (const entry of extraEntries) {
    assertSafeZipEntryName(entry.name);
    if (names.has(entry.name)) {
      throw new Error(
        `muon app icon asset entry already exists: ${entry.name}`,
      );
    }
    names.add(entry.name);
    output.push(entry);
  }
  return output;
};

const readZipEntryCount = (archive: Buffer, sourcePath: string): number => {
  const endSignature = 0x06054b50;
  const lastPossibleOffset = archive.length - 22;
  const firstPossibleOffset = Math.max(0, lastPossibleOffset - 0xffff);

  for (
    let offset = lastPossibleOffset;
    offset >= firstPossibleOffset;
    offset -= 1
  ) {
    if (archive.readUInt32LE(offset) === endSignature) {
      return archive.readUInt16LE(offset + 10);
    }
  }

  throw new Error(`muon asset ZIP could not be read: ${sourcePath}`);
};

const collectZipEntries = async (
  sourcePath: string,
  prefix: string,
): Promise<ZipEntry[]> => {
  const entries: ZipEntry[] = [];

  const walk = async (directoryPath: string): Promise<void> => {
    const dirents = await readdir(directoryPath, { withFileTypes: true });
    dirents.sort((a, b) => a.name.localeCompare(b.name));

    for (const dirent of dirents) {
      const childPath = join(directoryPath, dirent.name);
      if (dirent.isDirectory()) {
        await walk(childPath);
      } else if (dirent.isFile()) {
        const relativePath = relative(sourcePath, childPath)
          .split(sep)
          .join("/");
        const name = `${prefix}${relativePath}`;
        assertSafeZipEntryName(name);
        entries.push({
          name,
          data: await readFile(childPath),
        });
      }
    }
  };

  await walk(sourcePath);
  return entries;
};

const assertSafeZipEntryName = (name: string): void => {
  if (
    name.length === 0 ||
    name.startsWith("/") ||
    name.includes("..") ||
    name.includes("\\")
  ) {
    throw new Error(`Unsafe ZIP entry name: ${name}`);
  }
};

const createZipArchive = (entries: readonly ZipEntry[]): Buffer => {
  const zip = new AdmZip();
  for (const entry of entries) {
    zip.addFile(entry.name, entry.data);
  }

  return zip.toBuffer();
};

// The same architecture-specific application ID keeps its activator across
// rebuilds, upgrades and installation path changes. The domain prefix prevents
// reuse of this deterministic GUID for unrelated application identifiers.
const createWindowsNotificationRegistration = (
  appId: string,
  displayName: string,
): JsonObject => {
  const id = createHash("sha256")
    .update(`muon.notification.activator\0${appId}`)
    .digest("hex")
    .slice(0, 32);
  return {
    displayName,
    iconPath: "./notification-icon.png",
    activatorClsid: `{${id.slice(0, 8)}-${id.slice(8, 12)}-${id.slice(12, 16)}-${id.slice(16, 20)}-${id.slice(20)}}`,
  };
};

const createEmbeddedConfig = (
  sourceConfig: JsonObject,
  asset: MuonBuildAssetResult,
  appId: string,
  desktopId: string,
  initialTitleBarIcon: string,
  browserStartPage: string | undefined,
  browserProfilePathOverride: string | undefined,
  notificationRegistration: JsonObject | undefined,
): JsonObject => {
  const sourceAsset = sourceConfig.asset;
  if (sourceAsset !== undefined && !isJsonObject(sourceAsset)) {
    throw new Error("muon.json asset must be an object when present.");
  }
  const sourceLauncher = sourceConfig.launcher;
  if (sourceLauncher !== undefined && !isJsonObject(sourceLauncher)) {
    throw new Error("muon.json launcher must be an object when present.");
  }

  const runtimeConfig = stripBuildOnlyAppIconConfig(
    stripBuildOnlyLinuxDesktopConfig(
      stripBuildOnlyWindowsCodeSigningConfig(
        stripBuildOnlyWindowsResourceConfig(sourceConfig),
      ),
    ),
  );
  const sourceBrowser = runtimeConfig.browser;
  if (sourceBrowser !== undefined && !isJsonObject(sourceBrowser)) {
    throw new Error("muon.json browser must be an object when present.");
  }

  const browserConfig: JsonObject = {
    ...(sourceBrowser ?? {}),
    initialTitleBarIcon,
  };
  if (browserStartPage !== undefined && browserConfig.startPage === undefined) {
    browserConfig.startPage = browserStartPage;
  }
  if (browserProfilePathOverride !== undefined) {
    browserConfig.profilePath = browserProfilePathOverride;
  }

  return {
    ...runtimeConfig,
    browser: browserConfig,
    asset: {
      ...(sourceAsset ?? {}),
      sourcePath: appConfigSourcePath,
      signature: asset.signature,
      salt: asset.salt,
    },
    launcher: {
      ...(sourceLauncher ?? {}),
      appId,
      desktopId,
      ...(notificationRegistration === undefined
        ? {}
        : { notificationRegistration }),
    },
  };
};

const createLauncherEmbeddedConfig = (
  embeddedConfig: JsonObject,
  nodeRuntimeRequirement: MuonNodeRuntimeRequirement | undefined,
  cefBundle: JsonObject | undefined,
): JsonObject => {
  if (nodeRuntimeRequirement === undefined && cefBundle === undefined) {
    return embeddedConfig;
  }
  const launcher = embeddedConfig.launcher;
  if (!isJsonObject(launcher)) {
    throw new Error("generated muon launcher config must be an object");
  }
  return {
    ...embeddedConfig,
    launcher: {
      ...launcher,
      ...(nodeRuntimeRequirement
        ? { nodeRuntime: nodeRuntimeRequirement }
        : {}),
      ...(cefBundle ? { cefBundle } : {}),
    },
  };
};

const assertNoUserInitialTitleBarIcon = (sourceConfig: JsonObject): void => {
  const sourceBrowser = sourceConfig.browser;
  if (sourceBrowser === undefined) {
    return;
  }
  if (!isJsonObject(sourceBrowser)) {
    throw new Error("muon.json browser must be an object when present.");
  }
  if (sourceBrowser.initialTitleBarIcon !== undefined) {
    throw new Error(
      "muon.json browser.initialTitleBarIcon is generated by muon build; use top-level iconPath instead.",
    );
  }
};

const validateLauncherConfig = (sourceConfig: JsonObject): void => {
  const sourceLauncher = sourceConfig.launcher;
  if (sourceLauncher === undefined) {
    return;
  }
  if (!isJsonObject(sourceLauncher)) {
    throw new Error("muon.json launcher must be an object when present.");
  }
  if (sourceLauncher.nodeRuntime !== undefined) {
    throw new Error(
      "muon.json launcher.nodeRuntime is generated by muon build.",
    );
  }
  if (sourceLauncher.cefBundle !== undefined)
    throw new Error("muon.json launcher.cefBundle is generated by muon build.");
  if (
    sourceLauncher.cefUpdateMode !== undefined &&
    (typeof sourceLauncher.cefUpdateMode !== "string" ||
      !["auto", "prepare-only", "check-only", "manual"].includes(
        sourceLauncher.cefUpdateMode,
      ))
  )
    throw new Error("Invalid launcher.cefUpdateMode in muon.json.");
  if (sourceLauncher.defaultVersionPolicy === "exact")
    throw new Error(
      "launcher.defaultVersionPolicy cannot be exact without a saved version.",
    );
};

const stripBuildOnlyAppIconConfig = (sourceConfig: JsonObject): JsonObject => {
  const output: JsonObject = {};
  for (const [key, value] of Object.entries(sourceConfig)) {
    if (key !== "iconPath") {
      output[key] = value;
    }
  }
  return output;
};

const withTemporaryConfig = async (
  config: JsonObject,
  callback: (configPath: string) => Promise<void>,
): Promise<void> => {
  const tempDirectory = await mkdtemp(join(tmpdir(), "muon-build-config-"));
  const configPath = join(tempDirectory, "muon.json");
  try {
    await writeFile(configPath, `${JSON.stringify(config, undefined, 2)}\n`);
    await callback(configPath);
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
};

const assertDirectory = async (path: string, label: string): Promise<void> => {
  const stats = await statOrUndefined(path);
  if (stats === undefined || !stats.isDirectory()) {
    throw new Error(`${label} directory does not exist: ${path}`);
  }
};

const assertFile = async (path: string, label: string): Promise<void> => {
  const stats = await statOrUndefined(path);
  if (stats === undefined || !stats.isFile()) {
    throw new Error(`${label} file does not exist: ${path}`);
  }
};

const statOrUndefined = async (path: string): Promise<Stats | undefined> => {
  try {
    return await stat(path);
  } catch {
    return undefined;
  }
};
