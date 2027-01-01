// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo/mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import {createDocumentContext, type DocumentCall, type DocumentGrant} from './documents.ts';

interface RecordData {
  eventId:string;
  type: 'open-files' | 'open-url' | 'share';
  url?:string;
  text?:string;
  title?:string;
  unavailable?:boolean;
  documents: DocumentGrant[];
}

/** Creates event delivery independent of notification tokens and navigation.
 * @param call Requests a snapshot or acknowledges an event.
 * @param invoke Reads, copies or releases a read-only grant.
 * @param allowed Permission check for individual document operations.
 */
export const createActivation = (
  call:(name:string,id?:string)=>Promise<unknown>, invoke:DocumentCall,
  allowed:(name:string)=>boolean
) => {
  const context = createDocumentContext(invoke, name =>
    ['read','copyTo','release'].includes(name) && allowed(name));
  const get = async (name:string) => {
    const result:RecordData[] = JSON.parse(String(await call(name)));
    return result.map(entry => Object.freeze({...entry,
      documents:Object.freeze(entry.documents.map(context.reference))}));
  };
  type Activation = Awaited<ReturnType<typeof get>>[number];
  const getCapabilities = async () => {
    const {files, urls, share, launch} = JSON.parse(String(await call('getCapabilities')));
    const available = files || urls || share;
    const declared = (enabled: boolean) => enabled
      ? {state: 'supported' as const, reason: null}
      : {state: 'unsupported' as const, reason: 'No matching handler declared'};
    return {
      openFiles: declared(files),
      openUrl: declared(urls),
      whileRunning: declared(available),
      launch: available && launch === 'unknown'
        ? {state: 'unknown' as const, reason: 'Desktop association registration has not been verified'}
        : declared(available && launch === 'supported'),
      persistence: {state: 'unsupported' as const, reason: 'Pending requests are held in process memory'},
    };
  };
  const page = globalThis as typeof globalThis & EventTarget;
  const watchEvents = async (listener:(entry:Activation)=>void) => {
    if (typeof listener !== 'function') throw new TypeError('Expected an activation listener');
    let closed = false;
    let running = false;
    let pending = false;
    const seen = new Set<string>();
    const refresh = async () => {
      pending = true;
      if (running) return;
      running = true;
      try {
        while (pending && !closed) {
          pending = false;
          const entries = await get('watchEvents');
          const live = new Set(entries.map(entry=>entry.eventId));
          for (const id of seen) if (!live.has(id)) seen.delete(id);
          for (const entry of entries) {
            if (closed || seen.has(entry.eventId)) {
              if (allowed('release')) for (const doc of entry.documents) await doc.release();
              continue;
            }
            seen.add(entry.eventId);
            listener(entry);
          }
        }
      } finally {running=false;}
    };
    const notify = async () => {
      try { await refresh(); } catch(error) { if (!closed) console.error(error); }
    };
    const close = async () => {
      closed = true;
      page.removeEventListener('muon-activation-change',notify);
      page.removeEventListener('pagehide', close);
    };
    page.addEventListener('muon-activation-change',notify);
    page.addEventListener('pagehide', close);
    try { await refresh(); } catch(error) { await close(); throw error; }
    return Object.freeze({close,[Symbol.asyncDispose ?? Symbol.for('Symbol.asyncDispose')]:close});
  };
  return Object.freeze({
    getCapabilities,
    getPendingEvents: async () => await get('getPendingEvents'),
    watchEvents,
    acknowledgeEvent: async (id:string) => {
      if (typeof id !== 'string' || !id || id.includes('\0')) throw new TypeError('Expected an event ID');
      await call('acknowledgeEvent',id);
    }
  });
};
