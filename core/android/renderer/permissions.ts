// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

/** Current OS permission for a declared target. */
export type MuonPermissionState = 'granted' | 'denied' | 'not-required';

/** A declared target or one connection identified by its provider. */
export type MuonPermissionTarget =
  | string
  | {
      /** Registered target ID. */
      readonly id: string;
      /** Provider-issued identifier for a live resource. */
      readonly resourceId: string;
    };

/** Operations shared by all registered permission targets. */
export interface MuonPermissionsApi {
  /** Read the current grant for the declared target, without prompting. */
  readonly getState: (
    target: MuonPermissionTarget
  ) => Promise<MuonPermissionState>;
  /** Request the declared target from the foreground Activity. Rejects on interruption. */
  readonly request: (
    target: MuonPermissionTarget
  ) => Promise<MuonPermissionState>;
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
      const id = typeof target === 'string' ? target : target?.id;
      const path = 'muon.permissions.' + id + '.' + operation;
      if (typeof id !== 'string' || !targets.has(path))
        throw new Error('Permission target is unavailable');
      let args: readonly string[] = [];
      if (typeof target !== 'string') {
        if (typeof target.resourceId !== 'string' || !target.resourceId.length)
          throw new TypeError('Expected a permission resource ID');
        args = [target.resourceId];
      }
      const state = await call(path, args);
      if (state !== 'granted' && state !== 'denied' && state !== 'not-required')
        throw new TypeError('Invalid permission state from provider');
      return state;
    };
  }
  return Object.freeze(api);
};
