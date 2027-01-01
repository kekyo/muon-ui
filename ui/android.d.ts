// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

/** ABI supported by the prebuilt Muon Android runtime. */
export type MuonAndroidAbi = "arm64-v8a" | "x86_64";

/** Initial Android content placement and system bar appearance. */
export interface MuonAndroidSystemBarsOptions {
  /** Web content placement; defaults to safe-area. */
  readonly contentLayout?: "safe-area" | "edge-to-edge";
  /** Top status bar configuration. */
  readonly statusBar?: {
    /** Whether to show the status bar; defaults to true. */
    readonly visible?: boolean;
    /** Icon color; omission inherits the Android theme. */
    readonly icons?: "light" | "dark";
  };
  /** Bottom navigation bar configuration. */
  readonly navigationBar?: {
    /** Whether to show the navigation bar; defaults to true. */
    readonly visible?: boolean;
    /** Icon color; dark icons require Android API 26 or later. */
    readonly icons?: "light" | "dark";
  };
}

/** Prebuilt native plugin bundled in the application. */
export interface MuonAndroidPluginOptions {
  /** Unique plugin registration name. */
  name: string;
  /** ELF soname, including the lib prefix and .so suffix. */
  soname: string;
  /** Library path for each ABI selected by android.abis. */
  libraries: Partial<Record<MuonAndroidAbi, string>>;
  /** Ordinary shared dependencies by ABI, copied beside the plugin. */
  dependencies?: Partial<Record<MuonAndroidAbi, readonly string[]>>;
  /** Producer catalog JSON path, required for validate mode; resolved like libraries. */
  metadata?: string;
}

/** Android application options, overriding the muon.json android section. */
export interface MuonAndroidOptions {
  /** Android WebView deployment for the main origin selected by browser.startPage. */
  web?: {
    /** Additional HTTPS origins for subresources. A hosted page defaults to its own origin. */
    readonly resourceOrigins?: readonly string[];
    /** HTTP resource directory prefixes on 127.0.0.1 for an application-owned listening service. */
    readonly loopbackResourcePaths?: readonly string[];
    /** Application-owned script installed after muon in the trusted main frame, before page scripts. */
    readonly documentStartScript?: string;
    /** Public PEM or DER certificate authority trusted only for the hosted startup hostname. */
    readonly certificateAuthority?: string;
  };
  /** Initial system bars and safe-area policy, applied before JavaScript starts. */
  systemBars?: MuonAndroidSystemBarsOptions;
  /** Android channels and monochrome small icon; enablement is in notifications.enabled. */
  notifications?: {
    /** White silhouette on a transparent square PNG, 24 to 1024 pixels. */
    readonly smallIcon: string;
    /** Static categories, available on API 24/25 and registered as OS channels on API 26+. */
    readonly channels?: readonly {
      /** Stable ID, also used as notification category. */
      readonly id: string;
      /** User-visible name. */
      readonly name: string;
      /** User-visible description. */
      readonly description?: string;
      /** Initial importance; existing OS/user settings are preserved. */
      readonly importance: "min" | "low" | "default" | "high";
    }[];
  };
  /** External keystore and environment variable references used by muon pack. */
  signing?: MuonAndroidSigningOptions;
  /** Stable reverse-domain application identifier used for installation and updates. */
  applicationId?: string;
  /** Launcher label; defaults to the package name. */
  label?: string;
  /** Positive integer update version; defaults to 1. Increase for every release. */
  versionCode?: number;
  /** Display version; defaults to package.json version. */
  versionName?: string;
  /** Native ABIs to package; defaults to both supported ABIs. */
  abis?: readonly MuonAndroidAbi[];
  /** Minimum Android API allowed to install the app, at least the runtime minimum and at most the target API. */
  minSdk?: number;
  /** Manifest uses-feature names mapped to true for required hardware or false for optional features. */
  features?: Readonly<Record<string, boolean>>;
  /** Prebuilt JARs and Android library archives supplying classes, resources or manifest components. */
  libraries?: readonly string[];
  /** PNG launcher icon; relative to the configuration that supplies it. */
  icon?: string;
  /** Permission target IDs and their Android runtime permissions, also added to the manifest. */
  permissionTargets?: Readonly<Record<string, string>>;
  /** Additional Android manifest permissions. */
  permissions?: readonly string[];
  /** SDK directory, otherwise detected through the environment. */
  sdkPath?: string;
  /** Prebuilt native plugins; no NDK is required when building the app. */
  plugins?: readonly MuonAndroidPluginOptions[];
  /** FCM is unavailable in this release. Only false is accepted. */
  fcm?: false;
  /** QuickJS is unavailable in this release. Only false is accepted. */
  quickjs?: false;
}

/** External release credentials; passwords must not appear in project files. */
export interface MuonAndroidSigningOptions {
  /** Path to the application keystore; relative to the supplying configuration. */
  keystore: string;
  /** Key alias inside the keystore. */
  keyAlias: string;
  /** Environment variable containing the keystore password. */
  storePasswordEnv: string;
  /** Environment variable containing the key password; defaults to storePasswordEnv. */
  keyPasswordEnv?: string;
}
