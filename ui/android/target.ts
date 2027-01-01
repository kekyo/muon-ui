// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { resolveSqliteDatabases } from "../common/service-io.ts";
import { resolveAndroidWebDeployment } from "./web.ts";
import { developmentApk } from "./development-cache.ts";
import { readFile, readdir, realpath, stat } from "node:fs/promises";
import { basename, isAbsolute, join, relative, resolve } from "node:path";
import { resolveMuonPluginAccessOptions } from "../common/plugin-access.js";
import { resolveMuonNativePlugins } from "../common/native-plugins.js";
import type { InternalMuonBuildOptions } from "../common/build-types.js";
import {
  buildAndroidApplication,
  type MuonAndroidApplicationInput,
  type MuonAndroidApplicationResult,
} from "./build.js";
import { hasAndroidSdk, prepareAndroid } from "./toolchain.js";
import { validateMuonAndroidConfig } from "../../core/android/renderer/android-config.js";
import { resolveMuonAndroidInitialSystemBars } from "../../core/android/system-bars-config.js";
import { resolveActivation, resolveShare } from "../common/activation.js";
import { resolveMuonNotificationConfig } from "../common/notification-config.js";
import {
  resolveAndroidNotificationConfig,
  createAndroidNotificationIcon,
} from "./notifications.js";
import type { MuonAndroidOptions } from "../android.js";
import type { MuonBuildOptions } from "../common/build.js";
import type { MuonProgressCallback } from "../common/progress.js";
import {
  createAppIconOptionsSource,
  resolveMuonAppIconPath,
} from "../common/app-icon.js";
import { assertAndroidArtifactApi, resolveAndroidPlugins } from "./plugins.js";
import { muonPluginAndroidApi } from "muon-plugin-sdk/artifact";
import { resolveMuonServices } from "../common/service-config.ts";
import type { MuonServiceInputObserver } from "../common/service-inputs.ts";
import {
  getAndroidServicePermissions,
  resolveAndroidServices,
} from "./services.ts";
import { resolveAndroidPermissionTargets } from "./permission-targets.ts";
import { resolveMuonAndroidPluginAccess } from "./plugin-access.js";
import { readAndroidPluginMetadata } from "./plugin-metadata.js";
import { resolveAndroidSigning, signAndroidApplication } from "./signing.js";

/** Result of an Android build, discriminated by target without desktop fields. */
export interface MuonAndroidBuildTargetResult extends MuonAndroidApplicationResult {
  /** Public signer certificate digest, present for verified release APKs. */
  readonly certificateSha256?: string;
  /** Fixed Android output directory relative to the output root. */
  readonly distributionDirectoryName: "dist-muon/android";
  /** Absolute directory containing the APK and its metadata. */
  readonly outputPath: string;
}

type RecordValue = Record<string, unknown>;
const object = (value: unknown, label: string): RecordValue => {
  if (value === undefined) return {};
  if (value === null || typeof value !== "object" || Array.isArray(value))
    throw new Error(`${label} must be an object.`);
  return value as RecordValue;
};
const string = (value: unknown, label: string): string => {
  if (typeof value !== "string" || value.trim() === "" || value.includes("\0"))
    throw new Error(`${label} must be a nonempty string without NUL.`);
  return value;
};
const strings = (value: unknown, label: string): string[] => {
  if (!Array.isArray(value))
    throw new Error(`${label} must be an array of strings.`);
  return [...new Set(value.map((entry) => string(entry, label)))];
};

const assertKeystoreIsNotPackaged = async (
  assets: string,
  keystore: string,
): Promise<void> => {
  const key = await readFile(keystore);
  const pending = [assets];
  const visited = new Set<string>();
  while (pending.length > 0) {
    const path = await realpath(pending.pop()!);
    if (visited.has(path)) continue;
    visited.add(path);
    const info = await stat(path);
    if (info.isDirectory()) {
      for (const name of await readdir(path)) pending.push(join(path, name));
    } else if (
      info.isFile() &&
      info.size === key.length &&
      (await readFile(path)).equals(key)
    ) {
      throw new Error(
        "The Android keystore must not be included in web assets, including copied or renamed files.",
      );
    }
  }
};
/**
 * Resolves Android settings and paths from the configuration and Vite options.
 * @param root Project root.
 * @param config Muon configuration.
 * @param configDirectory Directory containing the configuration file.
 * @param options Explicit Android build overrides.
 * @returns Merged settings with resolved input locations.
 */
export const androidSettings = (
  root: string,
  config: RecordValue,
  configDirectory: string,
  options: MuonAndroidOptions | undefined,
) => {
  const configured = object(config.android, "android");
  const merged = { ...configured, ...options };
  const path = (key: "sdkPath" | "icon"): string | undefined => {
    const value = merged[key];
    return value === undefined
      ? undefined
      : resolve(
          options?.[key] === undefined ? configDirectory : root,
          string(value, `android.${key}`),
        );
  };
  return {
    merged,
    sdkPath: path("sdkPath"),
    icon: path("icon"),
    pluginsDirectory: options?.plugins === undefined ? configDirectory : root,
  };
};

/**
 * Checks Android eligibility before building a distribution or packaging an APK.
 * @param input Resolved project settings, other eligible targets and signing policy.
 * @returns Whether to build Android. An Android-only request must produce an APK.
 */
export const includeAndroidTarget = async (input: {
  root: string;
  config: RecordValue;
  configDirectory: string;
  android: MuonAndroidOptions | undefined;
  environment: NodeJS.ProcessEnv;
  hasDesktop: boolean;
  optionalSigning: boolean;
  progress: MuonProgressCallback | undefined;
}): Promise<boolean> => {
  const resolved = androidSettings(
    input.root,
    input.config,
    input.configDirectory,
    input.android,
  );
  if (!(await hasAndroidSdk(resolved.sdkPath, input.environment))) {
    // Keep stdout machine-readable for CLI --json and artifact path consumers.
    const status =
      "muon info: Android SDK not found. Android was excluded from the build.";
    if (input.progress) input.progress({ phase: "info", status });
    else process.stderr.write(status + "\n");
    if (!input.hasDesktop)
      throw new Error(
        "Android SDK not found. Set ANDROID_HOME or android.sdkPath.",
      );
    return false;
  }
  if (
    input.optionalSigning &&
    input.hasDesktop &&
    resolved.merged.signing === undefined
  ) {
    process.stderr.write(
      "muon warning: android.signing is not configured. Skipping the release APK.\n",
    );
    return false;
  }
  return true;
};

/**
 * Resolves the SDK override with the same precedence as a build.
 * @param root - Project root for explicit option paths.
 * @param packageDirectory - Installed Muon distribution.
 * @param config - Parsed project configuration.
 * @param configDirectory - Base directory for configuration paths.
 * @param options - Explicit Android options, or undefined.
 * @param environment - Child process environment.
 * @param prepareGradle - Check the wrapper during explicit preparation only.
 * @returns Validated Android tools.
 */
export const prepareMuonAndroidTarget = async (
  root: string,
  packageDirectory: string,
  config: RecordValue,
  configDirectory: string,
  options: MuonAndroidOptions | undefined,
  environment: NodeJS.ProcessEnv,
  prepareGradle: boolean,
) => {
  const resolved = androidSettings(root, config, configDirectory, options);
  return await prepareAndroid({
    componentsDirectory: join(packageDirectory, "android"),
    sdkPath: resolved.sdkPath,
    environment,
    prepareGradle,
  });
};

/**
 * Resolves installation requirements shared by AVD selection and the APK builder.
 * @param android Merged configuration with explicit build options applied.
 * @returns Supported ABIs and the optional minimum SDK override.
 */
export const androidDeviceRequirements = (android: RecordValue) => {
  const abis = strings(
    android.abis ?? ["arm64-v8a", "x86_64"],
    "android.abis",
  ).map((abi) => {
    if (abi !== "arm64-v8a" && abi !== "x86_64")
      throw new Error("android.abis supports arm64-v8a and x86_64 only.");
    return abi;
  });
  if (abis.length === 0) throw new Error("android.abis must not be empty.");
  const minSdk = android.minSdk;
  if (
    minSdk !== undefined &&
    (typeof minSdk !== "number" || !Number.isSafeInteger(minSdk) || minSdk < 1)
  )
    throw new Error("android.minSdk must be a positive integer.");
  return { abis, minSdk };
};

const defaultAndroidName = (packageJson: RecordValue) =>
  typeof packageJson.name === "string" ? packageJson.name : "application";

/**
 * Applies the same application ID precedence for APK generation and file access.
 * @param packageJson Application manifest supplying the fallback name.
 * @param config Muon configuration.
 * @param options Explicit build settings.
 * @param development Development ID override, or undefined for regular builds.
 * @returns Android package name.
 */
export const resolveAndroidApplicationId = (
  packageJson: RecordValue,
  config: RecordValue,
  options: MuonBuildOptions,
  development: { applicationId: string | undefined } | undefined,
) => {
  const android = object(config.android, "android");
  const defaultId = `dev.muon.${defaultAndroidName(packageJson)
    .replace(/^@[^/]+\//u, "")
    .replace(/[^A-Za-z0-9_]/gu, "_")
    .replace(/^[^A-Za-z]/u, "app_")}`;
  const baseId = string(
    options.android?.applicationId ??
      options.appId ??
      android.applicationId ??
      defaultId,
    "android.applicationId",
  );
  const applicationId = development
    ? (development.applicationId ?? baseId + ".dev")
    : baseId;
  if (
    !/^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/u.test(applicationId)
  )
    throw new Error(
      "android.applicationId must contain at least two Java-style identifier segments.",
    );
  return applicationId;
};

/**
 * Validates public app inputs before invoking the packaged Android builder.
 * @param input - Project, asset and configuration sources with their base paths.
 * @returns Android APK information without desktop runtime fields.
 */
export const buildMuonAndroidTarget = async (input: {
  root: string;
  packageDirectory: string;
  packageJson: RecordValue;
  config: RecordValue;
  configDirectory: string;
  options: MuonBuildOptions;
  assets: { sourcePath: string; prefix: string };
  environment: NodeJS.ProcessEnv;
  progress: MuonProgressCallback | undefined;
  development?: {
    onInput: MuonServiceInputObserver;
    beforeBuild: () => Promise<void>;
    force: boolean;
    directory: string;
    applicationId: string | undefined;
    startPage: string;
    certificateAuthority: string | undefined;
  };
}): Promise<MuonAndroidBuildTargetResult> => {
  const { root, options, config, packageJson } = input;
  const resolved = androidSettings(
    root,
    config,
    input.configDirectory,
    options.android,
  );
  const android = resolved.merged;
  const signing =
    !input.development && options.androidRelease === true
      ? resolveAndroidSigning(
          android.signing,
          options.android?.signing === undefined ? input.configDirectory : root,
          input.environment,
        )
      : undefined;
  if (signing !== undefined) {
    const withinAssets = relative(input.assets.sourcePath, signing.keystore);
    if (
      withinAssets === "" ||
      (!withinAssets.startsWith("..") && !isAbsolute(withinAssets))
    ) {
      throw new Error(
        "The Android keystore must be outside the web assets directory.",
      );
    }
    await assertKeystoreIsNotPackaged(
      input.assets.sourcePath,
      signing.keystore,
    );
  }
  for (const [key, label] of [
    ["fcm", "FCM"],
    ["quickjs", "QuickJS"],
  ] as const) {
    if (android[key] !== undefined && android[key] !== false)
      throw new Error(
        `${label} is unavailable in Android application builds; android.${key} must be false or omitted.`,
      );
  }
  const browser = object(config.browser, "browser");
  const prefix = input.assets.prefix;
  if (prefix !== "" && prefix !== "main" && !prefix.startsWith("main/"))
    throw new Error("Android assetPrefix must use the main asset host.");
  const assetPath = prefix.replace(/^main\/?/u, "").replace(/\/+$/u, "");
  const rawStartPage = string(
    browser.startPage ??
      options.browserStartPage ??
      `https://main.asset.muon.invalid/${assetPath === "" ? "" : `${assetPath}/`}index.html`,
    "browser.startPage",
  );
  const { startPage, web } = await resolveAndroidWebDeployment(
    input.development?.startPage ?? rawStartPage,
    input.development?.certificateAuthority
      ? {
          ...object(android.web, "android.web"),
          certificateAuthority: input.development.certificateAuthority,
        }
      : android.web,
    options.android?.web === undefined ? input.configDirectory : root,
  );
  // Validate plugin.pages against the project's original trusted origin. The
  // APK stores only the enabled flag and binds it to the actual startup URL.
  const pageConfig = {
    ...config,
    browser: {
      ...browser,
      startPage: input.development ? rawStartPage : startPage,
    },
  };
  const { warnings } = validateMuonAndroidConfig(pageConfig);
  for (const warning of warnings) process.stderr.write(`Warning: ${warning}\n`);
  if (
    config.node !== undefined &&
    Object.keys(object(config.node, "node")).length > 0
  )
    throw new Error("node is unavailable in Android application builds.");
  const notifications = resolveMuonNotificationConfig(config.notifications);
  const androidNotifications = resolveAndroidNotificationConfig(
    android.notifications,
    notifications,
    options.android?.notifications === undefined ? input.configDirectory : root,
  );
  const notificationIcons =
    androidNotifications.smallIcon === undefined
      ? []
      : await createAndroidNotificationIcon(
          await readFile(androidNotifications.smallIcon),
        );
  const systemBars = resolveMuonAndroidInitialSystemBars(
    android.systemBars,
    browser.initialWindowState,
  );
  if (
    browser.contextMenu !== undefined &&
    object(browser.contextMenu, "browser.contextMenu").mode !== "standard"
  )
    throw new Error(
      "Android browser.contextMenu currently supports standard only.",
    );

  const applicationId = resolveAndroidApplicationId(
    packageJson,
    config,
    options,
    input.development,
  );
  const versionCode = android.versionCode ?? 1;
  if (
    !Number.isInteger(versionCode) ||
    typeof versionCode !== "number" ||
    versionCode < 1 ||
    versionCode > 2100000000
  )
    throw new Error(
      "android.versionCode must be an integer from 1 to 2100000000.",
    );
  const { abis, minSdk } = androidDeviceRequirements(android);
  const libraries = strings(android.libraries ?? [], "android.libraries").map(
    (name) => {
      if (!/\.(jar|aar)$/u.test(name))
        throw new Error("android.libraries requires JAR or AAR files.");
      return resolve(
        options.android?.libraries === undefined ? input.configDirectory : root,
        name,
      );
    },
  );
  const features = Object.fromEntries(
    Object.entries(object(android.features, "android.features")).map(
      ([name, required]) => {
        if (
          !/^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z0-9_]+)+$/u.test(name) ||
          typeof required !== "boolean"
        )
          throw new Error(
            "android.features must map dotted feature names to booleans.",
          );
        return [name, required] as const;
      },
    ),
  );
  if (input.development && Array.isArray(android.plugins)) {
    for (const entry of android.plugins)
      if (typeof entry?.metadata === "string")
        input.development.onInput({
          kind: "file",
          path: resolve(resolved.pluginsDirectory, entry.metadata),
        });
  }
  const catalogs = await readAndroidPluginMetadata(
    android.plugins ?? [],
    abis,
    resolved.pluginsDirectory,
    options.runtimePluginConfig?.mode === "validate",
  );
  const nativeAccess =
    (options as InternalMuonBuildOptions).nativePluginAccess ??
    (await resolveMuonPluginAccessOptions({
      root,
      configPath: options.configPath,
      pluginAccess: { mode: options.runtimePluginConfig?.mode ?? "simple" },
    }));
  const artifacts =
    nativeAccess.nativeArtifacts ??
    (await resolveMuonNativePlugins({
      root,
      directory: nativeAccess.nativeDirectory ?? input.configDirectory,
      plugins: nativeAccess.plugins,
      targets: abis.map((abi) => `android-${abi}` as const),
      environment: input.environment,
      ...(resolved.sdkPath === undefined
        ? {}
        : { androidSdkPath: resolved.sdkPath }),
    }));
  const nativeCatalogs = new Map(catalogs);
  const nativeDefinitions: object[] = [];
  for (const [name, artifact] of artifacts) {
    assertAndroidArtifactApi(
      artifact.manifest,
      abis,
      minSdk ?? muonPluginAndroidApi,
    );
    if (nativeCatalogs.has(name))
      throw new Error(`Duplicate Android plugin definition: ${name}`);
    nativeCatalogs.set(name, artifact.manifest.functions);
    const libraries = Object.fromEntries(
      abis.map((abi) => [abi, artifact.targets[`android-${abi}`]!.library]),
    );
    const sonames = new Set(
      Object.values(libraries).map((path) => basename(path)),
    );
    if (sonames.size !== 1)
      throw new Error(
        `Android plugin ${name} must use the same SONAME for every ABI.`,
      );
    nativeDefinitions.push({
      name,
      soname: [...sonames][0],
      libraries,
      dependencies: Object.fromEntries(
        abis.map((abi) => [
          abi,
          artifact.targets[`android-${abi}`]!.dependencies,
        ]),
      ),
    });
  }
  const permissionTargets = resolveAndroidPermissionTargets(
    android.permissionTargets,
    notifications.enabled,
  );
  const pluginConfiguration = resolveMuonAndroidPluginAccess(
    pageConfig,
    options.runtimePluginConfig,
    [
      ...(android.plugins === undefined ? [] : (android.plugins as unknown[])),
      ...nativeDefinitions,
    ],
    nativeCatalogs,
    Object.keys(permissionTargets),
  );
  const permissions = strings(android.permissions ?? [], "android.permissions");
  for (const permission of Object.values(permissionTargets)) {
    if (!permissions.includes(permission)) permissions.push(permission);
  }
  if (
    permissions.some(
      (permission) =>
        !/^android\.permission\.[A-Z][A-Z0-9_]*$/u.test(permission),
    )
  )
    throw new Error(
      "android.permissions must contain Android platform permission names.",
    );
  const values = Object.fromEntries(
    Object.entries(object(config.config, "config")).map(([key, value]) => {
      if (typeof value !== "string")
        throw new Error("muon.json config values must be strings.");
      return [key, value];
    }),
  );
  if (
    !input.development &&
    !(await stat(input.assets.sourcePath)).isDirectory()
  )
    throw new Error(
      "Android web assets must be a directory; ZIP assets are not supported.",
    );
  const iconValue =
    options.android?.icon === undefined
      ? (options.iconPath ?? resolved.icon ?? config.iconPath)
      : resolved.icon;
  const iconSource = createAppIconOptionsSource(
    iconValue,
    resolved.icon !== undefined || options.iconPath !== undefined
      ? root
      : input.configDirectory,
  );
  const icon = await resolveMuonAppIconPath(
    iconSource === undefined ? [] : [iconSource],
  );
  const plugins = await resolveAndroidPlugins(
    pluginConfiguration.plugins,
    abis,
    resolved.pluginsDirectory,
    [...artifacts.values()],
  );
  const services = await resolveAndroidServices(
    await resolveMuonServices(
      config.services,
      input.configDirectory,
      abis.map((abi) => `android-${abi}` as const),
      {
        root,
        sqlite: config.sqlite,
        environment: input.environment,
        packageDirectory: input.packageDirectory,
        ...(options.quickjsBytecode === false
          ? { quickjsBytecode: false }
          : {}),
        ...(input.development ? { onInput: input.development.onInput } : {}),
        ...(resolved.sdkPath === undefined
          ? {}
          : { androidSdkPath: resolved.sdkPath }),
      },
    ),
    abis,
    plugins,
    minSdk ?? muonPluginAndroidApi,
  );
  for (const permission of getAndroidServicePermissions(services)) {
    if (!permissions.includes(permission)) permissions.push(permission);
  }
  const outputPath = input.development
    ? join(input.development.directory, "apk")
    : resolve(root, options.outputRoot ?? ".", "dist-muon/android");
  input.progress?.({ phase: "build", status: "Building Android APK" });
  const application: MuonAndroidApplicationInput = {
    componentsDirectory: join(input.packageDirectory, "android"),
    assetsDirectory: input.assets.sourcePath,
    assetPath,
    startPage,
    web: input.development ? { ...web, developmentConsole: true } : web,
    applicationId,
    label: string(
      options.android?.label ??
        options.appName ??
        android.label ??
        defaultAndroidName(packageJson),
      "android.label",
    ),
    versionCode,
    versionName: string(
      android.versionName ?? packageJson.version ?? "0.0.0",
      "android.versionName",
    ),
    abis,
    permissions,
    permissionTargets,
    minSdk,
    features,
    libraries,
    systemBars,
    ...(config.share === undefined
      ? {}
      : { share: resolveShare(config.share)! }),
    ...(config.activation === undefined
      ? {}
      : { activation: resolveActivation(config.activation) }),
    notifications,
    androidNotifications,
    notificationIcons,
    values,
    sqliteGrants: resolveSqliteDatabases(config.sqlite).pageGrants,
    pluginAccess: pluginConfiguration.pluginAccess,
    plugins,
    services,
    icon,
    projectDirectory: input.development
      ? join(input.development.directory, "project")
      : resolve(root, ".muon/android"),
    outputDirectory: outputPath,
    sdkPath: resolved.sdkPath,
    variant: signing === undefined ? "debug" : "release",
    environment: input.environment,
    output:
      input.progress === undefined
        ? undefined
        : (text) => input.progress?.({ phase: "build", status: text.trim() }),
  };
  let result = input.development
    ? await developmentApk(
        application,
        input.development.force,
        input.development.onInput,
        input.development.beforeBuild,
      )
    : await buildAndroidApplication(application);
  if (signing !== undefined) {
    const tools = await prepareAndroid({
      componentsDirectory: join(input.packageDirectory, "android"),
      sdkPath: resolved.sdkPath,
      environment: input.environment,
      prepareGradle: false,
    });
    result = await signAndroidApplication(
      result,
      signing,
      { sdkPath: tools.sdkPath, buildTools: tools.toolchain.buildTools },
      input.environment,
    );
  }
  return {
    ...result,
    outputPath,
    distributionDirectoryName: "dist-muon/android",
  };
};
