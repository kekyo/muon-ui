// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

type Invoke = (name: string, args: string[]) => Promise<unknown>;

const identifier = (id: unknown): string => {
  if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(id))
    throw new TypeError('Expected a CEF update identifier');
  return id;
};

interface UpdateEvent {
  id?: string;
  revision: number;
  state: unknown;
}

/** Adapt the built-in launcher ABI to the page and capability APIs.
 * @param invoke - Call one authorized public function.
 * @returns Asynchronous launcher functions for this renderer.
 */
export const createMuonLauncherApi = (invoke: Invoke) => {
  const read = async (name: string, ...args: string[]) =>
    JSON.parse(String(await invoke(name, args))) as unknown;
  const watch = async (command: string) =>
    (await read('watchCefUpdate', command, '')) as UpdateEvent | null;
  return {
    getSettings: async () => await read('getSettings'),
    setSettings: async (settings: unknown = {}) => {
      await invoke('setSettings', [JSON.stringify(settings ?? {}), '']);
    },
    triggerUpdate: async () => {
      await invoke('triggerUpdate', []);
    },
    getCefUpdateState: async () => await read('getCefUpdateState'),
    checkCefUpdate: async () => await read('checkCefUpdate'),
    prepareCefUpdate: async (id: string) =>
      await read('prepareCefUpdate', identifier(id)),
    scheduleCefUpdate: async (id: string) =>
      await read('scheduleCefUpdate', identifier(id)),
    cancelCefUpdate: async (id: string) =>
      await read('cancelCefUpdate', identifier(id)),
    watchCefUpdate: async (listener: (state: unknown) => void) => {
      if (typeof listener !== 'function')
        throw new TypeError('Expected a CEF update listener');
      const initial = await watch('open');
      if (!initial) throw new Error('Unable to watch CEF updates');
      const id = initial.id;
      let closed = false;
      const close = async () => {
        if (closed) return;
        closed = true;
        if (id) await watch('close ' + id);
      };
      const receive = async () => {
        let event: UpdateEvent | null = initial;
        while (!closed && event) {
          listener(event.state);
          if (!id || closed) break;
          event = await watch('after ' + id + ' ' + event.revision);
        }
      };
      void receive().catch(async (error: unknown) => {
        if (!closed) {
          console.error('CEF update subscription failed', error);
          await close().catch(() => {});
        }
      });
      return { close };
    },
  };
};

/** Install only the launcher operations allowed for this page.
 * @param namespace - Native functions exposed in the page.
 * @param isAllowed - Check the public function against the plugin policy.
 */
export const installMuonCefLauncherApi = (
  namespace: Record<string, unknown>,
  isAllowed: (name: string) => boolean
): void => {
  const api = createMuonLauncherApi(async (name, args) => {
    const fn = namespace['__' + name];
    if (!isAllowed(name) || typeof fn !== 'function')
      throw new Error('Launcher function is not allowed: ' + name);
    return await fn(...args);
  });
  for (const [name, value] of Object.entries(api))
    if (isAllowed(name))
      Object.defineProperty(namespace, name, { value, enumerable: true });
};
