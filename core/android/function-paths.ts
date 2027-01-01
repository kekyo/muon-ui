// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { documentFunctions } from '../common/renderer/documents.ts';

/** Browser functions implemented by Android. */
export const browserFunctionNames = [
  'reload',
  'toggleFullscreen',
  'enterFullscreen',
  'exitFullscreen',
  'zoomIn',
  'zoomOut',
  'resetZoom',
  'close',
] as const;

/** Environment functions implemented by Android. */
export const environmentFunctionNames = [
  'getVariables',
  'getConfigValues',
  'getProcessId',
  'getRuntimeInfo',
] as const;

/** Internal service operations authenticated with the current document owner. */
export const serviceFunctionNames = [
  'acquire',
  'release',
  'getState',
  'setAutostart',
  'requestHttpOrigin',
  'getApprovedHttpOrigins',
  'revokeHttpOrigin',
  'watchState',
  'rpc',
] as const;

/** Filesystem functions implemented by Android. */
export const filesystemFunctionNames = [
  'readFile',
  'writeFile',
  'readTextFile',
  'writeTextFile',
  'stat',
  'lstat',
  'exists',
  'access',
  'readdir',
  'mkdir',
  'rm',
  'unlink',
  'rmdir',
  'rename',
  'getCapabilities',
  'getSpace',
  'copyFile',
  'appendFile',
  'appendTextFile',
  'truncate',
  'realpath',
  'readlink',
  'symlink',
  'watch',
] as const;

/** Android system bar functions implemented by the runtime. */
export const systemBarsFunctionNames = [
  'configure',
  'getState',
  'getInsets',
  'watchInsets',
] as const;

/** Android settings functions implemented by the runtime. */
export const androidSettingsFunctionNames = ['isAvailable', 'open'] as const;

/** Android notification channel functions implemented by the runtime. */
export const androidNotificationFunctionNames = [
  'getCapabilities',
  'ensureChannel',
  'getChannel',
] as const;

/** Shared native notification functions implemented by Android. */
export const notificationFunctionNames = [
  'post',
  'cancel',
  'getStatus',
  'getCapabilities',
  'getPendingEvents',
  'watchEvents',
  'acknowledgeEvent',
] as const;

/** Fully-qualified built-in function paths implemented by the Android backend. */
export const muonAndroidBuiltinFunctionPaths = [
  'muon.share.getCapabilities',
  'muon.share.send',
  'muon.activation.getCapabilities',
  'muon.activation.getPendingEvents',
  'muon.activation.watchEvents',
  'muon.activation.acknowledgeEvent',
  'muon.activation.read',
  'muon.activation.copyTo',
  'muon.activation.release',
  'muon.app.getCapabilities',
  'muon.app.getState',
  'muon.app.watchState',
  ...browserFunctionNames.map((name) => `muon.browser.${name}` as const),
  'muon.browser.getFileDragCapabilities',
  ...environmentFunctionNames.map(
    (name) => `muon.environments.${name}` as const
  ),
  ...filesystemFunctionNames.map((name) => `muon.fs.${name}` as const),
  ...documentFunctions.map((name) => `muon.documents.${name}` as const),
  ...systemBarsFunctionNames.map(
    (name) => `muon.android.systemBars.${name}` as const
  ),
  ...androidSettingsFunctionNames.map(
    (name) => `muon.android.settings.${name}` as const
  ),
  ...androidNotificationFunctionNames.map(
    (name) => `muon.android.notifications.${name}` as const
  ),
  ...notificationFunctionNames.map(
    (name) => `muon.notifications.${name}` as const
  ),
  ...serviceFunctionNames.map((name) => `muon.services.${name}` as const),
  'muon.sqlite.open',
] as const;

/**
 * Selects the implemented functions enabled by application configuration.
 * @param notificationsEnabled - Whether the application enables notifications.
 * @param permissionTargets - Application-declared target identifiers.
 * @returns The effective built-in catalog, before per-page permission filters.
 */
export const getMuonAndroidBuiltinFunctionPaths = (
  notificationsEnabled: boolean,
  permissionTargets: readonly string[] = []
): readonly string[] => [
  ...muonAndroidBuiltinFunctionPaths.filter(
    (path) =>
      notificationsEnabled ||
      (!path.startsWith('muon.android.notifications.') &&
        !path.startsWith('muon.notifications.'))
  ),
  ...permissionTargets.flatMap((target) => [
    `muon.permissions.${target}.getState`,
    `muon.permissions.${target}.request`,
  ]),
];

/** A built-in function path available on Android. */
export type MuonAndroidBuiltinFunctionPath =
  (typeof muonAndroidBuiltinFunctionPaths)[number];

const escapeRegularExpression = (source: string): string =>
  source.replace(/[\\^$+?.()|[\]{}]/gu, '\\$&');

const createFunctionAllowExpression = (allow: string): RegExp => {
  let source = '^';
  for (let index = 0; index < allow.length; index += 1) {
    const character = allow[index] ?? '';
    const next = allow[index + 1];
    if (character === '*' && next === '*') {
      source += '.*';
      index += 1;
    } else if (character === '*') {
      source += '[^.]*';
    } else {
      source += escapeRegularExpression(character);
    }
  }
  source += '$';
  return new RegExp(source, 'u');
};

/**
 * Expands Android capability allow patterns into available function paths.
 *
 * @param allows - Exact paths or glob patterns requested by a validate build.
 * @param catalog - Available public functions; defaults to Android builtins.
 * @returns Available Android paths in stable metadata order.
 * @remarks An exact unsupported path, or a pattern matching no Android
 * functions, fails during the build instead of producing a runtime stub.
 */
export const expandMuonAndroidFunctionAllows = (
  allows: readonly string[],
  catalog: readonly string[] = muonAndroidBuiltinFunctionPaths
): readonly string[] => {
  const selected = new Set<string>();
  for (const allow of allows) {
    if (!allow.includes('*')) {
      const functionPath = catalog.find((candidate) => candidate === allow);
      if (functionPath === undefined) {
        throw new Error(`Muon function is unavailable for Android: ${allow}`);
      }
      selected.add(functionPath);
      continue;
    }

    const expression = createFunctionAllowExpression(allow);
    const matches = catalog.filter((functionPath) =>
      expression.test(functionPath)
    );
    if (matches.length === 0) {
      throw new Error(
        `Muon function pattern is unavailable for Android: ${allow}`
      );
    }
    for (const functionPath of matches) {
      selected.add(functionPath);
    }
  }
  return catalog.filter((functionPath) => selected.has(functionPath));
};
