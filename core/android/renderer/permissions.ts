// muon - Multi-platform GUI application framework that uses CEF as its backend
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

/** Current OS permission for a declared target. */
export type MuonPermissionState = 'granted' | 'denied' | 'not-required';

/** Operations shared by all registered permission targets. */
export interface MuonPermissionsApi {
  /** Read the current grant for the declared target, without prompting. */
  readonly getState: (target: string) => Promise<MuonPermissionState>;
  /** Request the declared target from the foreground Activity. Rejects on interruption. */
  readonly request: (target: string) => Promise<MuonPermissionState>;
}

/** Construct the page API using the actual target operations published by its host.
 * @param paths - Concrete function paths authorized for this page.
 * @param call - Dispatch a target-specific operation using the page's capability.
 * @returns Only methods for which at least one target is available.
 */
export const createMuonPermissionsApi = (
  paths: readonly string[],
  call: (path: string, args: readonly unknown[]) => Promise<unknown>
): Partial<MuonPermissionsApi> => {
  const api: Partial<
    Record<keyof MuonPermissionsApi, MuonPermissionsApi['request']>
  > = {};
  for (const operation of ['getState', 'request'] as const) {
    const targets = new Set(
      paths.filter(
        (path) =>
          path.startsWith('muon.permissions.') && path.endsWith('.' + operation)
      )
    );
    if (targets.size === 0) continue;
    api[operation] = async (target) => {
      const path = 'muon.permissions.' + target + '.' + operation;
      if (typeof target !== 'string' || !targets.has(path))
        throw new Error('Permission target is unavailable');
      return (await call(path, [])) as MuonPermissionState;
    };
  }
  return Object.freeze(api);
};
