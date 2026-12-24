import { basename } from 'node:path';
import type { PluginBinaryInfo } from './binary.js';
import { getPluginTarget, type MuonPluginTarget } from './targets.js';

const androidSystem = [
  'libc.so',
  'libm.so',
  'libdl.so',
  'liblog.so',
  'libandroid.so',
  'libmediandk.so',
  'libjnigraphics.so',
  'libz.so',
  'libEGL.so',
  'libGLESv2.so',
  'libGLESv3.so',
  'libOpenSLES.so',
  'libvulkan.so',
];
const linuxSystem = [
  'libc.so.6',
  'libm.so.6',
  'libdl.so.2',
  'libpthread.so.0',
  'librt.so.1',
  'libresolv.so.2',
  'libstdc++.so.6',
  'libgcc_s.so.1',
  'libglib-2.0.so.0',
  'libgobject-2.0.so.0',
  'libgio-2.0.so.0',
];
const linuxLoaders = {
  'linux-amd64': 'ld-linux-x86-64.so.2',
  'linux-armhf': 'ld-linux-armhf.so.3',
  'linux-arm64': 'ld-linux-aarch64.so.1',
};
const windowsSystem = [
  'kernel32.dll',
  'user32.dll',
  'advapi32.dll',
  'msvcrt.dll',
  'ucrtbase.dll',
  'ntdll.dll',
  'gdi32.dll',
  'shell32.dll',
  'shlwapi.dll',
  'ole32.dll',
  'oleaut32.dll',
  'ws2_32.dll',
  'bcrypt.dll',
  'crypt32.dll',
  'secur32.dll',
  'version.dll',
  'winmm.dll',
  'comdlg32.dll',
  'comctl32.dll',
  'setupapi.dll',
  'iphlpapi.dll',
  'opengl32.dll',
  'imm32.dll',
  'dwmapi.dll',
  'dbghelp.dll',
];

/** A shared library whose loader metadata has already been validated. */
export interface PluginLibraryInspection {
  /** Library path; its basename is the packaged loader name. */ readonly path: string;
  /** Parsed export/import information. */ readonly info: PluginBinaryInfo;
}

/**
 * Checks packaged dependencies against the runtime and target's system libraries.
 * @param libraries - Plugin entries and ordinary shared dependencies.
 * @param target - Application output target.
 * @returns Resolves normally when the loader can find every declared dependency.
 * @remarks Files provided by muon or the OS must never be replaced by a plugin.
 */
export const validatePluginLibraryDependencies = (
  libraries: readonly PluginLibraryInspection[],
  target: MuonPluginTarget
): void => validateNativeLibraryDependencies(libraries, target, 'plugin');

/**
 * Checks service dependencies against the independent service host and OS.
 * @param libraries - Service entry and ordinary shared dependencies.
 * @param target - Application output target.
 * @returns Normally when every dependency is provided or packaged.
 * @remarks CEF, page UI and Android page RPC libraries are not host dependencies.
 */
export const validateServiceLibraryDependencies = (
  libraries: readonly PluginLibraryInspection[],
  target: MuonPluginTarget
): void => validateNativeLibraryDependencies(libraries, target, 'service');

const validateNativeLibraryDependencies = (
  libraries: readonly PluginLibraryInspection[],
  target: MuonPluginTarget,
  kind: 'plugin' | 'service'
): void => {
  const os = getPluginTarget(target).os;
  if (os === 'macos' || os === 'ios') {
    const packaged = new Set<string>();
    for (const { path, info } of libraries) {
      const name = basename(path);
      const expected =
        os === 'ios'
          ? '@rpath/' + name + '.framework/' + name
          : '@rpath/' + name;
      if (
        os === 'macos'
          ? !/^[\w.+-]+\.dylib$/.test(name)
          : !/^[\w+-]+$/.test(name)
      )
        throw new Error('Unexpected Apple native filename: ' + name);
      if (info.soname !== expected)
        throw new Error(name + ' Mach-O install name must match ' + expected);
      if (name === 'libcardio.dylib' || packaged.has(expected))
        throw new Error('Duplicate or reserved Apple library name: ' + name);
      packaged.add(expected);
      for (const path of info.runpath) {
        if (
          path !== '@loader_path' &&
          path !==
            (os === 'ios'
              ? '@executable_path/Frameworks'
              : '@executable_path/../Frameworks')
        )
          throw new Error(
            name + ' contains an unsupported runtime search path: ' + path
          );
      }
    }
    for (const { path, info } of libraries) {
      for (const dependency of info.needed) {
        const parts = dependency.split('/');
        if (
          !parts.includes('..') &&
          !parts.includes('.') &&
          (dependency.startsWith('/usr/lib/') ||
            dependency.startsWith('/System/Library/Frameworks/'))
        )
          continue;
        if (os === 'macos' && dependency === '@rpath/libcardio.dylib') continue;
        if (!dependency.startsWith('@rpath/'))
          throw new Error(
            path + ' has an unsupported Apple dependency: ' + dependency
          );
        if (!packaged.has(dependency))
          throw new Error(
            path + ' requires an unpackaged library: ' + dependency
          );
      }
    }
    return;
  }
  const normalize = (name: string): string =>
    os === 'windows' ? name.toLowerCase() : name;
  const runtime =
    os === 'android'
      ? ['libcardio.so', 'libc++_shared.so']
      : os === 'windows'
        ? [
            'libcardio.dll',
            'libstdc++-6.dll',
            'libgcc_s_seh-1.dll',
            'libgcc_s_dw2-1.dll',
            'libgcc_s_sjlj-1.dll',
            'libwinpthread-1.dll',
          ]
        : ['libcardio.so'];
  const pageRuntime =
    os === 'android'
      ? ['libmuon_android_rpc.so']
      : os === 'windows'
        ? ['libmuon-ui.dll', 'libcef.dll']
        : ['libmuon-ui.so', 'libcef.so'];
  const reserved = new Set(
    [
      ...runtime,
      ...(kind === 'plugin' ? pageRuntime : []),
      ...(os === 'android'
        ? androidSystem
        : os === 'windows'
          ? windowsSystem
          : linuxSystem),
      // ARM stack-protector imports can name the dynamic loader directly.
      // It is a host dependency, never an ordinary packaged library.
      ...(target in linuxLoaders
        ? [linuxLoaders[target as keyof typeof linuxLoaders]]
        : []),
    ].map(normalize)
  );
  const system = (name: string): boolean =>
    reserved.has(normalize(name)) ||
    (os === 'windows' && /^(api|ext)-ms-win-[a-z0-9-]+\.dll$/i.test(name));
  const packaged = new Set(
    libraries.map((entry) => normalize(basename(entry.path)))
  );
  for (const entry of libraries) {
    const name = basename(entry.path);
    if (system(name))
      throw new Error(
        `Native library name is reserved by the runtime or OS: ${name}`
      );
    for (const dependency of entry.info.needed) {
      if (!system(dependency) && !packaged.has(normalize(dependency)))
        throw new Error(
          `${name} requires an unpackaged library: ${dependency}`
        );
      if (
        os === 'linux' &&
        packaged.has(dependency) &&
        !entry.info.runpath.includes('$ORIGIN')
      )
        throw new Error(
          `${name} needs a $ORIGIN runtime search path for packaged dependency ${dependency}.`
        );
    }
  }
};
