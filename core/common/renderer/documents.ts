// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

/// <reference lib="esnext.disposable" />

/** Picking operations and operations on a grant, checked separately by the host. */
export const documentFunctions = [
  'getCapabilities', 'open', 'openMultiple', 'openDirectory', 'importFile', 'exportFile',
  'read', 'write', 'copyTo', 'copyFrom', 'list', 'release',
] as const;

/** Host operation on the current page. */
export type DocumentOperation = typeof documentFunctions[number];
/** Native cancellation and copy options. */
export interface DocumentOptions {
  /** Cancels this operation. */
  readonly signal?: AbortSignal;
  /** Whether to replace a local destination. */
  readonly overwrite?: boolean;
  /** Provider type filter. */
  readonly mimeType?: string;
  /** Suggested leaf name for a new document. */
  readonly name?: string;
  /** Optional desktop dialog title. */
  readonly title?: string;
  /** Optional initial desktop file selection. */
  readonly defaultPath?: string;
  /** Optional desktop confirmation button label. */
  readonly buttonLabel?: string;
  /** Reports native byte counts. */
  readonly onProgress?: (event: {transferred: bigint; total: bigint | null}) => void;
}

/** Reads and writes refer to the selected object, never to its display name. */
export interface PageDocument extends AsyncDisposable {
  /** Display name from the provider. */
  readonly name: string;
  /** Byte length at selection. */
  readonly size: bigint | null;
  /** Provider MIME type. */
  readonly mimeType: string | null;
  /** True for a directory. */
  readonly directory: boolean;
  /** Read grant at selection time. */
  readonly readable: boolean;
  /** Write grant at selection time. */
  readonly writable: boolean;
  /** @param options Optional signal. @returns The current file contents. */
  read(options?: DocumentOptions): Promise<Uint8Array>;
  /** @param data New content. @param options Optional signal. */
  write(data: ArrayBuffer | ArrayBufferView, options?: DocumentOptions): Promise<void>;
  /** @param destination App path. @param options Native copy options. */
  copyTo(destination: string, options?: DocumentOptions): Promise<void>;
  /** @returns Individually releasable child grants. */
  list(): Promise<PageDocument[]>;
  /** Invalidates this reference. */
  release(): Promise<void>;
}

/** Wire metadata. The id is meaningful only to the issuing page host. */
export interface DocumentGrant {
  /** Opaque host token. */
  id: string;
  /** Display name. */
  name: string;
  /** Decimal byte count. */
  size: string | null;
  /** Content type, when known. */
  mimeType: string | null;
  /** True for a directory. */
  directory: boolean;
  /** Provider read permission. */
  readable: boolean;
  /** Provider write permission. */
  writable: boolean;
}

/** Native document transport, including optional out-of-band bytes. */
export type DocumentCall = (name: DocumentOperation, request: Record<string, unknown>,
  data?: Uint8Array, options?: DocumentOptions) => Promise<unknown>;

const grants = (value: unknown): DocumentGrant[] => {
  const records = typeof value === 'string' ? JSON.parse(value) : value;
  if (!Array.isArray(records) || records.some(item => typeof item?.id !== 'string' || !item.id))
    throw new Error('Invalid document response');
  return records;
};

const requirePath = (path: string): string => {
  if (typeof path !== 'string' || !path || path.includes('\0'))
    throw new TypeError('A file path is required');
  return path;
};

/** Creates one page's reference factory. No path or provider URI crosses this boundary.
 * @param invoke Native host transport.
 * @param allowed Page permissions for operations on grants.
 * @returns Public picking operations and the conversion used for OS events.
 */
export const createDocumentContext = (invoke: DocumentCall,
  allowed: (name: DocumentOperation) => boolean = () => true) => {
  const call: DocumentCall = async (name, request, data, options) => {
    if (!allowed(name)) throw new Error('Document operation is not allowed: ' + name);
    if (options?.signal?.aborted) throw options.signal.reason ?? new DOMException('Canceled', 'AbortError');
    return await invoke(name, request, data, options);
  };
  const reference = (record: DocumentGrant): PageDocument => {
    const {id, directory} = record;
    let live = true;
    const readable = record.readable && allowed(directory ? 'list' : 'read');
    const writable = !directory && record.writable && allowed('write');
    const check = (folder: boolean) => {
      if (!live) throw new Error('Document was released');
      if (folder !== directory) throw new Error(folder ? 'Expected a directory' : 'Expected a file');
    };
    const release = async () => {
      if (!live) return;
      live = false;
      await call('release', {id});
    };
    const file: PageDocument = {
      name: record.name, directory, readable, writable, mimeType: record.mimeType,
      size: record.size === null ? null : BigInt(record.size),
      read: async options => {
        check(false);
        if (!readable) throw new Error('Document is not readable');
        const bytes = await call('read', {id}, undefined, options);
        return new Uint8Array(bytes as ArrayBuffer);
      },
      write: async (data, options) => {
        check(false);
        if (!writable) throw new Error('Document is not writable');
        if (!(data instanceof ArrayBuffer) && !ArrayBuffer.isView(data))
          throw new TypeError('Document data must be a buffer');
        const bytes = ArrayBuffer.isView(data)
          ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data);
        await call('write', {id}, bytes, options);
      },
      copyTo: async (path, options) => {
        check(false);
        if (!record.readable) throw new Error('Document is not readable');
        await call('copyTo', {id, path: requirePath(path), overwrite: options?.overwrite ?? true}, undefined, options);
      },
      list: async () => {
        check(true);
        if (!readable) throw new Error('Directory is not readable');
        return grants(await call('list', {id})).map(reference);
      },
      release,
      [Symbol.asyncDispose ?? Symbol.for('Symbol.asyncDispose')]: release,
    };
    return Object.freeze(file);
  };
  const pick = async (name: DocumentOperation, options?: DocumentOptions) => {
    if (!allowed('release')) throw new Error('Document release permission is required');
    if (options?.name !== undefined && (!options.name || /[\\/\0]/u.test(options.name)))
      throw new TypeError('Expected a document name without a path');
    return grants(await call(name, {
      title: options?.title, defaultPath: options?.defaultPath, buttonLabel: options?.buttonLabel,
      mimeType: options?.mimeType, modal: true,
      ...(name === 'exportFile' ? {defaultName: options?.name, confirmOverwrite: true} : {}),
    }, undefined, options));
  };
  const one = async (name: DocumentOperation, options?: DocumentOptions) => {
    const [selected] = await pick(name, options);
    return selected ? reference(selected) : null;
  };
  const transfer = async (out: boolean, path: string, options?: DocumentOptions) => {
    requirePath(path);
    const operation = out ? 'copyFrom' : 'copyTo';
    if (!allowed(operation)) throw new Error('Document copy is not allowed');
    const [selected] = await pick(out ? 'exportFile' : 'importFile', options);
    if (!selected) return false;
    const {id} = selected;
    try {
      await call(operation, {id, path, overwrite: out || (options?.overwrite ?? true)}, undefined, options);
      return true;
    } finally {
      await call('release', {id});
    }
  };
  const api = {
    getCapabilities: async () => {
      const raw = JSON.parse(String(await call('getCapabilities', {})));
      return Object.fromEntries(Object.entries(raw).map(([key, state]) =>
        [key, {state, reason: state === 'supported' ? null : 'Provider availability: ' + state}]));
    },
    open: async (options?: DocumentOptions) => await one('open', options),
    openMultiple: async (options?: DocumentOptions) => (await pick('openMultiple', options)).map(reference),
    openDirectory: async (options?: DocumentOptions) => await one('openDirectory', options),
    importFile: async (destination: string, options?: DocumentOptions) => await transfer(false, destination, options),
    exportFile: async (source: string, options?: DocumentOptions) => await transfer(true, source, options),
  };
  return {api, reference};
};

/** @param invoke Native transport. @param allowed Page policy. @returns Selection API. */
export const createMuonDocumentsApi = (invoke: DocumentCall, allowed?: (name: DocumentOperation) => boolean) =>
  createDocumentContext(invoke, allowed).api;
