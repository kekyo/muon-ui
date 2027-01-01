// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { cp, readFile, writeFile, mkdir, rm, access } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { run, template, appleMetadata } from "./config.ts";
import type { AppleTarget } from "../common/targets.ts";
import type { JsonObject } from "../common/build-config.ts";

/** An available CoreSimulator device. */
export interface Device {
  udid: string;
  isAvailable: boolean;
  state: string;
  name: string;
}
type Devices = Record<string, Device[]>;

/** Choose an available iPhone from the requested simulator runtime. */
export const selectSimulator = (
  devices: Devices,
  remembered: string | undefined,
) => {
  const phones = Object.entries(devices)
    .filter(([k]) => k.includes(".iOS-"))
    .sort(([a], [b]) => b.localeCompare(a, "en", { numeric: true }))
    .flatMap(([, list]) => list)
    .filter((d) => d.isAvailable && d.name.startsWith("iPhone"));
  const selected =
    phones.find((d) => d.udid === remembered) ??
    phones.find((d) => d.state === "Booted") ??
    phones[0];
  if (!selected)
    throw new Error("Install an iPhone Simulator runtime in Xcode.");
  return selected;
};

/** Fail before packaging if a requested CEF networking rule is not expressible. */
export const validateNetwork = (network: JsonObject) => {
  for (const key of Object.keys(network)) {
    if (
      key !== "allow" ||
      !Array.isArray(network.allow) ||
      network.allow.some(
        (rule) =>
          !["asset://main/**", "asset://**", "data:image/**"].includes(rule),
      )
    )
      throw new Error(`Unsupported iOS network.${key} policy`);
  }
};

const installedSimulator = async () => {
  await run("xcrun", ["--sdk", "iphonesimulator", "--show-sdk-version"]);
  const { stdout } = await run("xcrun", [
    "simctl",
    "list",
    "devices",
    "available",
    "--json",
  ]);
  const device = selectSimulator(
    JSON.parse(stdout).devices,
    process.env.MUON_SIMULATOR,
  );
  if (process.env.MUON_SIMULATOR && device.udid !== process.env.MUON_SIMULATOR)
    throw new Error("Selected Simulator unavailable.");
  return device;
};

/** A missing runtime can be skipped only when the caller did not select it. */
export const availableAppleTargets = async (
  targets: AppleTarget[],
  all: boolean,
  probe: () => Promise<unknown> = installedSimulator,
  warn: (reason: string) => void = console.warn,
) => {
  if (!targets.includes("ios")) return targets;
  try {
    await probe();
    return targets;
  } catch (error) {
    if (!all || process.env.MUON_SIMULATOR || targets.length === 1) throw error;
    warn("Skipping ios: " + String(error));
    return targets.filter((target) => target !== "ios");
  }
};

/** Validate the installed Apple tools and choose an available Simulator. */
export const prepareIos = async (pkg: string) => {
  const path = join(pkg, "ios/MuonRuntime.xcframework");
  await access(join(path, "Info.plist"));
  await run("xcodebuild", ["-version"]);
  return { target: "ios", path, device: await installedSimulator() };
};

/** Generate a disposable single-target Xcode project with relative paths. */
export const iosProject = async (
  meta: ReturnType<typeof appleMetadata>,
  minimum: string,
) => {
  if (!/^\d+\.\d+$/.test(minimum) || Number(minimum) < 15)
    throw new Error("Invalid ios.deploymentTarget (minimum 15.0)");
  return await template(
    "project.pbxproj",
    `// !$*UTF8*$!
{
 archiveVersion = 1;
 objectVersion = 56;
 classes = {};
 objects = {
 A00000000000000000000001 = {isa = PBXProject; mainGroup = A00000000000000000000002; productRefGroup = A00000000000000000000003; buildConfigurationList = A00000000000000000000004; compatibilityVersion = "Xcode 14.0"; developmentRegion = en; knownRegions = (en, Base); projectDirPath = ""; projectRoot = ""; targets = (A00000000000000000000005);};
 A00000000000000000000002 = {isa = PBXGroup; children = (A00000000000000000000003,A00000000000000000000006,A00000000000000000000007,A00000000000000000000008); sourceTree = "<group>";};
 A00000000000000000000003 = {isa = PBXGroup; children = (A00000000000000000000009); name = Products; sourceTree = "<group>";};
 A00000000000000000000004 = {isa = XCConfigurationList; buildConfigurations = (A00000000000000000000010); defaultConfigurationName = Release;};
 A00000000000000000000005 = {isa = PBXNativeTarget; name = MuonApp; productName = MuonApp; productType = "com.apple.product-type.application"; productReference = A00000000000000000000009; buildConfigurationList = A00000000000000000000011; buildPhases = (A00000000000000000000012,A00000000000000000000013,A00000000000000000000014); buildRules = (); dependencies = ();};
 A00000000000000000000006 = {isa = PBXFileReference; lastKnownFileType = sourcecode.cpp.objcpp; path = main.mm; sourceTree = "<group>";};
 A00000000000000000000007 = {isa = PBXFileReference; lastKnownFileType = wrapper.xcframework; path = MuonRuntime.xcframework; sourceTree = "<group>";};
 A00000000000000000000008 = {isa = PBXFileReference; lastKnownFileType = folder; path = MuonResources; sourceTree = "<group>";};
 A00000000000000000000009 = {isa = PBXFileReference; explicitFileType = wrapper.application; path = MuonApp.app; sourceTree = BUILT_PRODUCTS_DIR;};
 A00000000000000000000010 = {isa = XCBuildConfiguration; name = Release; buildSettings = {SDKROOT = iphoneos; IPHONEOS_DEPLOYMENT_TARGET = {{minimum}}; CLANG_ENABLE_MODULES = YES; CLANG_ENABLE_OBJC_ARC = YES;};};
 A00000000000000000000011 = {isa = XCConfigurationList; buildConfigurations = (A00000000000000000000015); defaultConfigurationName = Release;};
 A00000000000000000000012 = {isa = PBXSourcesBuildPhase; files = (A00000000000000000000016); buildActionMask = 2147483647; runOnlyForDeploymentPostprocessing = 0;};
 A00000000000000000000013 = {isa = PBXFrameworksBuildPhase; files = (A00000000000000000000017); buildActionMask = 2147483647; runOnlyForDeploymentPostprocessing = 0;};
 A00000000000000000000014 = {isa = PBXResourcesBuildPhase; files = (A00000000000000000000018); buildActionMask = 2147483647; runOnlyForDeploymentPostprocessing = 0;};
 A00000000000000000000015 = {isa = XCBuildConfiguration; name = Release; buildSettings = {
 PRODUCT_NAME = MuonApp; PRODUCT_BUNDLE_IDENTIFIER = {{bundleId}}; CURRENT_PROJECT_VERSION = {{buildNumber}};
 MARKETING_VERSION = {{version}}; TARGETED_DEVICE_FAMILY = "1,2"; INFOPLIST_FILE = Info.plist;
 OTHER_LDFLAGS = ("-framework", Foundation, "-framework", CoreFoundation, "-framework", CoreGraphics, "-framework", UIKit, "-framework", WebKit, "-framework", UniformTypeIdentifiers);
 LD_RUNPATH_SEARCH_PATHS = ("@executable_path/Frameworks");
 };};
 A00000000000000000000016 = {isa = PBXBuildFile; fileRef = A00000000000000000000006;};
 A00000000000000000000017 = {isa = PBXBuildFile; fileRef = A00000000000000000000007;};
 A00000000000000000000018 = {isa = PBXBuildFile; fileRef = A00000000000000000000008;};
 };
 rootObject = A00000000000000000000001;
}`,
    { ...meta, minimum },
  );
};

const configPlist = `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>$(PRODUCT_BUNDLE_IDENTIFIER)</string>
<key>CFBundleExecutable</key><string>$(EXECUTABLE_NAME)</string>
<key>CFBundleName</key><string>$(PRODUCT_NAME)</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>$(MARKETING_VERSION)</string>
<key>CFBundleVersion</key><string>$(CURRENT_PROJECT_VERSION)</string>
<key>UILaunchScreen</key><dict/>
{{if development}}<key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>{{end}}
<key>UIApplicationSceneManifest</key><dict>
<key>UIApplicationSupportsMultipleScenes</key><false/>
<key>UISceneConfigurations</key><dict>
<key>UIWindowSceneSessionRoleApplication</key><array><dict>
<key>UISceneConfigurationName</key><string>Muon</string>
<key>UISceneDelegateClassName</key><string>MuonScene</string>
</dict></array></dict></dict>
</dict></plist>`;

const readOptional = async (path: string) => {
  try {
    return await readFile(path, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw e;
  }
};

/** Xcode uses a different name for the Intel CPU than Node. */
export const simulatorDestination = (
  id: string,
  arch: NodeJS.Architecture = process.arch,
) => {
  const cpu = arch === "x64" ? "x86_64" : arch;
  if (cpu !== "x86_64" && cpu !== "arm64")
    throw new Error("Unsupported Simulator CPU: " + arch);
  return [
    "-destination",
    "platform=iOS Simulator,arch=" + cpu + ",id=" + id,
    "ARCHS=" + cpu,
  ];
};

/** A different project or a release build may have replaced the same bundle ID. */
export const matchesInstallation = async (
  app: string,
  fingerprint: string,
  read = readOptional,
) =>
  (await read(join(app, "MuonResources/development.sha256"))) === fingerprint;

/** Build the bundled static runtime for Simulator. Only web-only edits reuse the installation. */
export const buildIos = async (
  root: string,
  pkg: string,
  meta: ReturnType<typeof appleMetadata>,
  settings: JsonObject,
  resources: string,
  app: string,
  development: boolean,
  frameworks?: string,
) => {
  const dir = join(root, ".muon/ios", development ? "development" : "build");
  const project = join(dir, "MuonApp.xcodeproj");
  await mkdir(project, { recursive: true });
  const { path, device } = await prepareIos(pkg);
  const simulator = selectSimulator(
    JSON.parse(
      (await run("xcrun", ["simctl", "list", "devices", "available", "--json"]))
        .stdout,
    ).devices,
    process.env.MUON_SIMULATOR ??
      (await readOptional(join(dir, "device"))) ??
      device.udid,
  );
  const spec = await iosProject(
    meta,
    String(settings.deploymentTarget ?? "15.0"),
  );
  const data = await readFile(join(resources, "muon.json"));
  await cp(join(pkg, "ios/renderer"), join(resources, "renderer"), {
    recursive: true,
  });
  const main = `extern "C" int muon_main(int, char**);
int main(int argc, char** argv) { return muon_main(argc, argv); }
`;
  const plist = await template("Info.plist", configPlist, { development });
  const fingerprint = createHash("sha256")
    .update(spec)
    .update(plist)
    .update(main)
    .update(data)
    .update(simulator.udid)
    .update(await readFile(join(pkg, "ios/toolchain.json")))
    .digest("hex");
  if (development) {
    await run("xcrun", ["simctl", "bootstatus", simulator.udid, "-b"]);
    const installed = await run("xcrun", [
      "simctl",
      "get_app_container",
      simulator.udid,
      meta.bundleId,
      "app",
    ]).then(
      ({ stdout }) => stdout.trim(),
      () => undefined,
    );
    if (installed && (await matchesInstallation(installed, fingerprint))) {
      await run("xcrun", [
        "simctl",
        "launch",
        "--terminate-running-process",
        simulator.udid,
        meta.bundleId,
      ]);
      return;
    }
    await writeFile(join(resources, "development.sha256"), fingerprint);
  }
  await writeFile(join(project, "project.pbxproj"), spec);
  await writeFile(join(dir, "main.mm"), main);
  await writeFile(join(dir, "Info.plist"), plist);
  for (const [input, name] of [
    // Core Foundation reserves a top-level Resources folder for other bundle layouts.
    [resources, "MuonResources"],
    [path, "MuonRuntime.xcframework"],
  ] as const) {
    const dest = join(dir, name);
    await rm(dest, { recursive: true, force: true });
    await cp(input, dest, { recursive: true });
  }
  const product = join(dir, "Products/MuonApp.app");
  await rm(product, { recursive: true, force: true });
  await run(
    "xcodebuild",
    [
      "-project",
      project,
      "-scheme",
      "MuonApp",
      "-configuration",
      "Release",
      "-sdk",
      "iphonesimulator",
      ...simulatorDestination(simulator.udid),
      "-derivedDataPath",
      join(dir, "DerivedData"),
      "CONFIGURATION_BUILD_DIR=" + join(dir, "Products"),
      "build",
    ],
    { maxBuffer: 32 * 1024 * 1024 },
  ).catch((error: Error & { stdout?: string }) => {
    throw new Error([error.message, error.stdout?.slice(-24000)].join("\n"), {
      cause: error,
    });
  });
  await rm(app, { recursive: true, force: true });
  await cp(product, app, { recursive: true });
  if (frameworks) {
    await cp(frameworks, join(app, "Frameworks"), { recursive: true });
    await run("codesign", ["--force", "--sign", "-", app]);
  }
  if (development) {
    await run("xcrun", ["simctl", "install", simulator.udid, app]);
    await run("xcrun", [
      "simctl",
      "launch",
      "--terminate-running-process",
      simulator.udid,
      meta.bundleId,
    ]);
    await writeFile(join(dir, "device"), simulator.udid);
  }
};
