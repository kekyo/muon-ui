import runtimeProfile from './runtime-profile.json' with { type: 'json' };

/** Apple output slices understood by the SDK artifact reader. */
export const applePluginTargets = [
  'macos-arm64',
  'macos-amd64',
  'ios-arm64',
  'ios-simulator-arm64',
  'ios-simulator-amd64',
] as const;

/** A single, destination-specific Apple plugin ABI. */
export type ApplePluginTarget = (typeof applePluginTargets)[number];

/** Supported native plugin compilation targets. */
export type MuonPluginTarget =
  | 'linux-amd64'
  | 'linux-armhf'
  | 'linux-arm64'
  | 'windows-i686'
  | 'windows-amd64'
  | 'android-arm64-v8a'
  | 'android-x86_64'
  | ApplePluginTarget;

/** Native compiler and runtime requirements for one target. */
export interface MuonPluginTargetDescriptor {
  /** Public target identifier. */ readonly target: MuonPluginTarget;
  /** Operating system ABI. */ readonly os:
    'linux' | 'windows' | 'android' | 'macos' | 'ios';
  /** C compiler executable, relative to the toolchain bin directory. */ readonly cc: string;
  /** C++ compiler executable. */ readonly cxx: string;
  /** Shared library suffix. */ readonly extension: '.so' | '.dll' | '.dylib';
  /** Cardio runtime file. */ readonly cardioLibrary: string;
  /** Cardio link input; Windows uses a MinGW import library. */ readonly cardioLinkLibrary: string;
  /** Public cardio compiler definitions shared with the host. */ readonly definitions: readonly string[];
  /** System development packages needed by cardio. */ readonly packages: readonly string[];
  /** Additional platform compiler flags. */ readonly cflags: readonly string[];
  /** Additional platform linker flags. */ readonly ldflags: readonly string[];
}

/** Plugin ABI supported by this SDK and matching muon runtimes. */
export const muonPluginAbiVersion = runtimeProfile.pluginAbi;
/** Service factory ABI supported by this SDK and matching service hosts. */
export const muonServiceAbiVersion = runtimeProfile.serviceAbi;
/** NDK revision used by the matching Android runtime. */
export const muonPluginNdkVersion = runtimeProfile.ndkVersion;
/** Android API level required by the shared runtime. */
export const muonPluginAndroidApi = runtimeProfile.androidApi;
/** Exact cardio header revision required by the SDK and shared runtime. */
export const muonPluginCardioHeaderSha256 = runtimeProfile.cardioHeaderSha256;
/** Targets with cardio link inputs in the standard SDK distribution. */
export const muonPluginRuntimeTargets: readonly MuonPluginTarget[] = [
  'linux-amd64',
  'linux-armhf',
  'linux-arm64',
  'windows-i686',
  'windows-amd64',
  'android-arm64-v8a',
  'android-x86_64',
];

/** All targets supported by the SDK, including prebuilt Apple artifacts. */
export const muonPluginTargets: readonly MuonPluginTarget[] = [
  ...muonPluginRuntimeTargets,
  ...applePluginTargets,
];

/** Narrows a target to a macOS, iPhone or Simulator ABI. */
export const isApplePluginTarget = (
  target: MuonPluginTarget
): target is ApplePluginTarget =>
  target.startsWith('macos-') || target.startsWith('ios-');

/**
 * Gets native build requirements without probing the build machine.
 * @param target - Explicit output target, independent of the host architecture.
 * @param androidApi - Minimum device API for Android compiler drivers.
 * @returns The compiler, dependency and linker requirements.
 */
export const getPluginTarget = (
  target: MuonPluginTarget,
  androidApi = muonPluginAndroidApi
): MuonPluginTargetDescriptor => {
  if (
    target.startsWith('android-') &&
    (!Number.isSafeInteger(androidApi) || androidApi < muonPluginAndroidApi)
  )
    throw new Error(
      `Minimum Android API must be an integer of at least ${muonPluginAndroidApi}.`
    );
  if (!muonPluginTargets.includes(target))
    throw new Error(`Unsupported muon plugin target: ${target}`);
  if (isApplePluginTarget(target)) {
    const os = target.startsWith('macos-') ? 'macos' : 'ios';
    const arch = target.endsWith('-arm64') ? 'arm64' : 'x86_64';
    const suffix = target.startsWith('ios-simulator-') ? '-simulator' : '';
    const triple =
      arch + '-apple-' + (os === 'macos' ? 'macos12.0' : 'ios15.0') + suffix;
    return {
      target,
      os,
      cc: 'clang',
      cxx: 'clang++',
      extension: '.dylib',
      cardioLibrary: 'libcardio.dylib',
      cardioLinkLibrary: 'libcardio.dylib',
      definitions: runtimeProfile.cardioDefinitions[os],
      packages: [],
      cflags: ['-target', triple, '-fPIC'],
      ldflags: ['-target', triple, '-framework', 'CoreFoundation'],
    };
  }
  const os = target.startsWith('windows-')
    ? 'windows'
    : target.startsWith('android-')
      ? 'android'
      : 'linux';
  const prefix = {
    'linux-amd64': '',
    'linux-armhf': 'arm-linux-gnueabihf-',
    'linux-arm64': 'aarch64-linux-gnu-',
    'windows-i686': 'i686-w64-mingw32-',
    'windows-amd64': 'x86_64-w64-mingw32-',
    'android-arm64-v8a': `aarch64-linux-android${androidApi}-`,
    'android-x86_64': `x86_64-linux-android${androidApi}-`,
  }[target];
  return {
    target,
    os,
    cc: prefix + (os === 'android' ? 'clang' : 'gcc'),
    cxx: prefix + (os === 'android' ? 'clang++' : 'g++'),
    extension: os === 'windows' ? '.dll' : '.so',
    cardioLibrary: os === 'windows' ? 'libcardio.dll' : 'libcardio.so',
    cardioLinkLibrary: os === 'windows' ? 'libcardio.dll.a' : 'libcardio.so',
    definitions: runtimeProfile.cardioDefinitions[os],
    packages: os === 'linux' ? ['glib-2.0', 'gio-2.0 >= 2.74'] : [],
    cflags: os === 'windows' ? [] : ['-fPIC', '-pthread'],
    ldflags:
      os === 'android'
        ? ['-Wl,-z,max-page-size=16384', '-landroid']
        : os === 'windows'
          ? []
          : ['-pthread'],
  };
};
