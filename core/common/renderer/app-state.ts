// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo/mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

interface AppState {
  readonly foreground: boolean | null;
  readonly active: boolean | null;
  readonly windowCount: number | null;
  readonly visibleWindowCount: number | null;
}
type Change = 'changed' | 'resumed' | 'suspending' | 'memoryPressure';
type Listener = (event: {type: Change; state: AppState}) => void;

/** Builds an application state observer for the current page.
 * @param invoke Platform request checked against the owning page's permissions.
 */
export const createMuonAppApi = (invoke: (name:string) => Promise<unknown>) => {
  const read = async (name:string): Promise<AppState> =>
    Object.freeze(JSON.parse(String(await invoke(name))));
  const watchState = async (listener:Listener) => {
    if (typeof listener !== 'function') throw new TypeError('Expected a state listener');
    let closed = false;
    let previous = '';
    let pending = false;
    let running = false;
    const refresh = async () => {
      pending = true;
      if (running) return;
      running = true;
      try {
        while (pending && !closed) {
          pending = false;
          const state = await read('watchState');
          const key = JSON.stringify(state);
          if (!closed && key !== previous) {
            previous = key;
            listener({type:'changed', state});
          }
        }
      } finally { running = false; }
    };
    const changed = async (event:Event) => {
      if (closed) return;
      const type = (event as CustomEvent).detail;
      try {
        if (type === 'resumed' || type === 'suspending' || type === 'memoryPressure') {
          const state = await read('watchState');
          if (!closed) {
            previous = JSON.stringify(state);
            listener({type, state});
          }
        } else await refresh();
      } catch (error) {
        if (!closed) console.error(error);
      }
    };
    const page = globalThis as typeof globalThis & EventTarget;
    const events = ['muon-app-state-change','focus','blur','visibilitychange'];
    const close = async () => {
      closed = true;
      for (const name of events) page.removeEventListener(name, changed);
      page.removeEventListener('pagehide', close);
    };
    for (const name of events) page.addEventListener(name, changed);
    page.addEventListener('pagehide', close);
    try { await refresh(); }
    catch (error) { await close(); throw error; }
    return Object.freeze({close, [Symbol.asyncDispose ?? Symbol.for('Symbol.asyncDispose')]: close});
  };
  return Object.freeze({
    getState: async () => await read('getState'),
    getCapabilities: async () => JSON.parse(String(await invoke('getCapabilities'))),
    watchState,
  });
};
