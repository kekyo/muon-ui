// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { createActivation } from '../../common/renderer/activation.ts';
import {
  type DocumentCall,
  createMuonDocumentsApi,
  type DocumentOptions,
} from '../../common/renderer/documents.ts';

/** Installs the page's document operations on the allowed namespace.
 * @param namespace Native function table.
 * @param allowed Native policy lookup.
 * @param run Shared abort watcher with native closure cleanup.
 */
export const installMuonCefDocumentsApi = (
  namespace: Record<string, unknown>,
  allowed: (name: string) => boolean,
  run: (
    options: DocumentOptions | undefined,
    invoke: (watch: unknown) => Promise<unknown>
  ) => Promise<unknown>,
  activation = false
) => {
  const dispatch: DocumentCall = async (name, request, data, options) => {
    const invoke = namespace['__' + name] as (
      ...args: unknown[]
    ) => Promise<unknown>;
    const { id, path, overwrite } = request;
    if (name === 'getCapabilities') return await invoke();
    if (name === 'list' || name === 'release') return await invoke(id);
    let active = true;
    const progress = options?.onProgress
      ? (json: string) => {
          if (!active || options.signal?.aborted) return;
          const event = JSON.parse(json);
          options.onProgress?.({
            transferred: BigInt(event.transferred),
            total: event.total === null ? null : BigInt(event.total),
          });
        }
      : null;
    try {
      return await run(options, async (watch) => {
        switch (name) {
          case 'read':
            return await invoke(id, watch);
          case 'write':
            return await invoke(id, data, watch);
          case 'copyTo':
          case 'copyFrom': {
            const final = await invoke(
              id,
              path,
              JSON.stringify({ overwrite }),
              progress,
              watch
            );
            if (progress && typeof final === 'string' && final) progress(final);
            return;
          }
          default:
            return await invoke(JSON.stringify(request), watch);
        }
      });
    } finally {
      active = false;
    }
  };
  const api = activation
    ? createActivation(
        async (name, id) => {
          const invoke = namespace['__' + name] as (
            ...args: string[]
          ) => Promise<unknown>;
          return id === undefined ? await invoke() : await invoke(id);
        },
        dispatch,
        allowed
      )
    : createMuonDocumentsApi(dispatch, allowed);
  for (const [name, value] of Object.entries(api))
    if (allowed(name))
      Object.defineProperty(namespace, name, { value, enumerable: true });
};
