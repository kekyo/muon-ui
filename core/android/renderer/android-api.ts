// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { createMuonPageSqlite } from '../../common/renderer/sqlite.js';
import { createActivation } from '../../common/renderer/activation.ts';
import { createMuonAppApi } from '../../common/renderer/app-state.ts';
import { createMuonDocumentsApi } from '../../common/renderer/documents.ts';
import {
  createMuonNotificationsApi,
  type MuonNotificationsApi,
} from '../../common/renderer/notifications.js';
import {
  createMuonServicesApi,
  type MuonServicesApi,
} from '../../common/renderer/services.ts';

import type { MuonWebViewRpcClient } from './webview-rpc.js';
import {
  createMuonAndroidSystemBarsApi,
  type MuonAndroidSystemBarsApi,
} from './system-bars-api.js';
export * from './system-bars-api.js';
import {
  createMuonAndroidSettingsApi,
  type MuonAndroidSettingsApi,
} from './settings-api.js';
import {
  createMuonAndroidNotificationsApi,
  type MuonAndroidNotificationsApi,
} from './notification-channels-api.js';
export * from './settings-api.js';
export * from './notification-channels-api.js';

import {
  browserFunctionNames,
  environmentFunctionNames,
  filesystemFunctionNames,
} from '../function-paths.js';
export {
  muonAndroidBuiltinFunctionPaths,
  expandMuonAndroidFunctionAllows,
  type MuonAndroidBuiltinFunctionPath,
} from '../function-paths.js';

/** Capability ids assigned to Android built-in namespaces. */
export interface MuonAndroidCapabilityIds {
  /** Capability for document-owned service references. */
  readonly 'muon.services': string;
  /** Capability for connections owned by this document. */
  readonly 'muon.sqlite': string;
  /** Android system sharing. */
  readonly 'muon.share'?: string;
  /** External launch delivery capability. */
  readonly 'muon.activation'?: string;
  /** Capability for application lifecycle queries. */
  readonly 'muon.app'?: string;
  /** Capability for browser operations. */
  readonly 'muon.browser': string;

  /** Capability for environment information. */
  readonly 'muon.environments': string;

  /** Capability for sandboxed filesystem operations. */
  readonly 'muon.fs': string;
  /** Capability for provider document grants. */
  readonly 'muon.documents'?: string;

  /** Capability for Android system bar operations. */
  readonly 'muon.android.systemBars': string;
  /** Capability for app-scoped Android settings screens. */
  readonly 'muon.android.settings': string;
  /** Capability for Android notification channel operations. */
  readonly 'muon.android.notifications': string;
  /** Capability for shared notification operations. */
  readonly 'muon.notifications': string;
}

/** Android browser functions available in simple mode. */
export type MuonAndroidBrowserApi = Readonly<
  Record<(typeof browserFunctionNames)[number], () => Promise<void>> & {
    /** @returns Drag support for the active WebView host. */
    getFileDragCapabilities: () => Promise<
      Record<'receive' | 'send', { state: string; reason: string | null }>
    >;
  }
>;

/** Runtime information reported by the Android WebView backend. */
export interface MuonAndroidRuntimeInfo {
  /** Selects the Android arm of the shared runtime-information union. */
  readonly backend: 'android-webview';

  /** Android operating-system identifier. */
  readonly os: 'android';

  /** User-visible Android release string. */
  readonly osVersion: string;

  /** Android SDK level running this application process. */
  readonly apiLevel: number;

  /** Primary ABI selected for this process. */
  readonly abi: string;

  /** Android application package name. */
  readonly applicationId: string;

  /** Android application version name. */
  readonly applicationVersion: string;

  /** Package providing WebView to this process. */
  readonly webViewPackage: string;

  /** Version of the WebView provider package. */
  readonly webViewVersion: string;
}

/** Android environment functions available in simple mode. */
export interface MuonAndroidEnvironmentsApi {
  /** Returns the current process environment variables. */
  readonly getVariables: () => Promise<Record<string, string>>;

  /** Returns the merged application string configuration. */
  readonly getConfigValues: () => Promise<Record<string, string>>;

  /** Returns the current Android application process id. */
  readonly getProcessId: () => Promise<number>;

  /** Returns Android and WebView runtime information. */
  readonly getRuntimeInfo: () => Promise<MuonAndroidRuntimeInfo>;
}

/** Options shared by Android filesystem operations. */
export interface MuonAndroidFsOperationOptions {
  /** Signal used to request best-effort cancellation. */
  readonly signal?: AbortSignal;
}

/** Options for reading part or all of a binary file. */
export interface MuonAndroidFsReadFileOptions extends MuonAndroidFsOperationOptions {
  /** Non-negative byte offset. */
  readonly position?: number;

  /** Maximum number of bytes to return. */
  readonly length?: number;
}

/** Options for writing binary data. */
export interface MuonAndroidFsWriteFileOptions extends MuonAndroidFsOperationOptions {
  /** Non-negative byte offset, or undefined to replace the file. */
  readonly position?: number;
}

/** Access modes checked by the Android filesystem backend. */
export type MuonAndroidFsAccessMode = 'read' | 'write' | 'execute';

/** Options for checking filesystem access. */
export interface MuonAndroidFsAccessOptions extends MuonAndroidFsOperationOptions {
  /** Access modes that must all be allowed. */
  readonly mode?: readonly MuonAndroidFsAccessMode[];
}

/** Options for directory enumeration. */
export interface MuonAndroidFsReadDirectoryOptions extends MuonAndroidFsOperationOptions {
  /** Returns metadata-bearing entries when true. */
  readonly withFileTypes?: boolean;
}

/** Options for directory creation. */
export interface MuonAndroidFsMakeDirectoryOptions extends MuonAndroidFsOperationOptions {
  /** Creates missing parent directories when true. */
  readonly recursive?: boolean;
}

/** Options for recursive or missing-tolerant removal. */
export interface MuonAndroidFsRemoveOptions extends MuonAndroidFsOperationOptions {
  /** Removes directory trees when true. */
  readonly recursive?: boolean;

  /** Suppresses a missing-path error when true. */
  readonly force?: boolean;
}

/** Options for copying a regular file. */
export interface MuonAndroidFsCopyFileOptions extends MuonAndroidFsOperationOptions {
  /** Observe coalesced byte counts. */
  readonly onProgress?: (progress: {
    transferred: bigint;
    total: bigint | null;
  }) => void;
  /** Replaces an existing destination unless false. */
  readonly overwrite?: boolean;
}

/** Filesystem entry kinds reported by Android. */
export type MuonAndroidFsEntryType =
  | 'file'
  | 'directory'
  | 'symlink'
  | 'blockDevice'
  | 'characterDevice'
  | 'fifo'
  | 'socket'
  | 'other';

/** Metadata returned for an Android filesystem entry. */
export interface MuonAndroidFsStats {
  /** Entry kind. */
  readonly type: MuonAndroidFsEntryType;

  /** Regular-file byte length, or zero for other entry kinds. */
  readonly size: number;

  /** Last modification time in Unix epoch milliseconds. */
  readonly mtimeMs: number;

  /** Whether no filesystem write permission bit is set. */
  readonly readonly: boolean;

  /** Returns whether this entry is a regular file. */
  readonly isFile: () => boolean;

  /** Returns whether this entry is a directory. */
  readonly isDirectory: () => boolean;

  /** Returns whether this entry is a symbolic link. */
  readonly isSymbolicLink: () => boolean;
}

/** Directory entry with Android filesystem metadata. */
export interface MuonAndroidFsDirent extends MuonAndroidFsStats {
  /** Entry name relative to the enumerated directory. */
  readonly name: string;
}

/** Symbolic-link kinds accepted by the shared API. */
export type MuonAndroidFsSymlinkType = 'file' | 'dir' | 'junction';

/** Event delivered by an Android filesystem watcher. */
export interface MuonAndroidFsWatchEvent {
  /** Event kind. */
  readonly eventType: 'rename' | 'change' | 'error';

  /** Changed child name, or null for the watched path itself. */
  readonly filename: string | null;

  /** Diagnostic for an error event. */
  readonly message?: string;
}

/** Listener invoked for Android filesystem watch events. */
export type MuonAndroidFsWatchListener = (
  event: MuonAndroidFsWatchEvent
) => void | Promise<void>;

/** Handle for an active Android filesystem watcher. */
export interface MuonAndroidFsWatcher {
  /** Releases the native watcher and its pending event wait. */
  readonly close: () => Promise<void>;
}

/** Android filesystem functions available in simple mode. */
export interface MuonAndroidFsApi {
  /** @returns Backend support independent of individual grants. */
  readonly getCapabilities: () => Promise<
    Record<
      'space' | 'copyProgress' | 'copyCancellation',
      { state: 'supported' | 'unsupported' | 'unknown'; reason: string | null }
    >
  >;
  /** @param directory Existing directory. @param options Optional abort signal.
   * @returns Volume capacity in bytes. */
  readonly getSpace: (
    directory: string,
    options?: MuonAndroidFsOperationOptions
  ) => Promise<{ total: bigint | null; available: bigint | null }>;
  /** Reads binary file data. */
  readonly readFile: (
    path: string,
    options?: MuonAndroidFsReadFileOptions
  ) => Promise<ArrayBuffer>;

  /** Writes binary file data. */
  readonly writeFile: (
    path: string,
    data: BufferSource,
    options?: MuonAndroidFsWriteFileOptions
  ) => Promise<void>;

  /** Reads strict UTF-8 text without NUL bytes. */
  readonly readTextFile: (
    path: string,
    encoding: 'utf8' | 'utf-8',
    options?: MuonAndroidFsOperationOptions
  ) => Promise<string>;

  /** Writes strict UTF-8 text without NUL bytes. */
  readonly writeTextFile: (
    path: string,
    data: string,
    encoding: 'utf8' | 'utf-8',
    options?: MuonAndroidFsOperationOptions
  ) => Promise<void>;

  /** Reads metadata while following symbolic links. */
  readonly stat: (
    path: string,
    options?: MuonAndroidFsOperationOptions
  ) => Promise<MuonAndroidFsStats>;

  /** Reads metadata without following symbolic links. */
  readonly lstat: (
    path: string,
    options?: MuonAndroidFsOperationOptions
  ) => Promise<MuonAndroidFsStats>;

  /** Tests whether a path exists. */
  readonly exists: (
    path: string,
    options?: MuonAndroidFsOperationOptions
  ) => Promise<boolean>;

  /** Tests requested access modes. */
  readonly access: (
    path: string,
    options?: MuonAndroidFsAccessOptions
  ) => Promise<boolean>;

  /** Enumerates a directory as names or metadata-bearing entries. */
  readonly readdir: (
    path: string,
    options?: MuonAndroidFsReadDirectoryOptions
  ) => Promise<string[] | MuonAndroidFsDirent[]>;

  /** Creates a directory. */
  readonly mkdir: (
    path: string,
    options?: MuonAndroidFsMakeDirectoryOptions
  ) => Promise<void>;

  /** Removes a file or directory tree. */
  readonly rm: (
    path: string,
    options?: MuonAndroidFsRemoveOptions
  ) => Promise<void>;

  /** Removes a file or symbolic link. */
  readonly unlink: (
    path: string,
    options?: MuonAndroidFsOperationOptions
  ) => Promise<void>;

  /** Removes an empty directory. */
  readonly rmdir: (
    path: string,
    options?: MuonAndroidFsOperationOptions
  ) => Promise<void>;

  /** Renames a filesystem entry. */
  readonly rename: (
    oldPath: string,
    newPath: string,
    options?: MuonAndroidFsOperationOptions
  ) => Promise<void>;

  /** Copies a regular file. */
  readonly copyFile: (
    source: string,
    destination: string,
    options?: MuonAndroidFsCopyFileOptions
  ) => Promise<void>;

  /** Appends binary data to a file. */
  readonly appendFile: (
    path: string,
    data: BufferSource,
    options?: MuonAndroidFsOperationOptions
  ) => Promise<void>;

  /** Appends strict UTF-8 text to a file. */
  readonly appendTextFile: (
    path: string,
    data: string,
    encoding: 'utf8' | 'utf-8',
    options?: MuonAndroidFsOperationOptions
  ) => Promise<void>;

  /** Truncates or extends a file. */
  readonly truncate: (
    path: string,
    lengthOrOptions?: number | MuonAndroidFsOperationOptions,
    options?: MuonAndroidFsOperationOptions
  ) => Promise<void>;

  /** Resolves an existing path to its canonical absolute path. */
  readonly realpath: (
    path: string,
    options?: MuonAndroidFsOperationOptions
  ) => Promise<string>;

  /** Reads a symbolic-link target. */
  readonly readlink: (
    path: string,
    options?: MuonAndroidFsOperationOptions
  ) => Promise<string>;

  /** Creates a symbolic link. */
  readonly symlink: (
    target: string,
    path: string,
    typeOrOptions?: MuonAndroidFsSymlinkType | MuonAndroidFsOperationOptions,
    options?: MuonAndroidFsOperationOptions
  ) => Promise<void>;

  /** Watches a path until the returned handle is closed. */
  readonly watch: (
    path: string,
    listener: MuonAndroidFsWatchListener,
    options?: MuonAndroidFsOperationOptions
  ) => Promise<MuonAndroidFsWatcher>;
}

/** Built-in API object exposed by Android simple mode. */
export interface MuonAndroidSimpleApi {
  /** Services with lifetimes independent of the current document. */
  readonly services: MuonServicesApi;
  /** Application database connections. */
  readonly sqlite: ReturnType<typeof createMuonPageSqlite>;
  /** Shared notification operations, filtered when disabled by application settings. */
  readonly notifications: MuonNotificationsApi;
  /** Android-specific operations available in this runtime. */
  readonly android: {
    /** System bar visibility and state. */
    readonly systemBars: MuonAndroidSystemBarsApi;
    /** App-scoped operating-system settings. */
    readonly settings: MuonAndroidSettingsApi;
    /** Android notification channel operations. */
    readonly notifications: MuonAndroidNotificationsApi;
  };
  /** Share text or app-local files through the system chooser. */
  readonly share: {
    /** Inspect sending and receiving separately. */
    getCapabilities(): Promise<unknown>;
    /** @param options Selected text and files. @returns Chooser status. */
    send(options: {
      title?: string;
      text?: string;
      files?: readonly string[];
    }): Promise<{ status: 'opened' }>;
  };
  /** External launches queued before and after page initialization. */
  readonly activation: ReturnType<typeof createActivation>;
  /** Application lifecycle state. */
  readonly app: ReturnType<typeof createMuonAppApi>;
  /** Operations for the owning Activity and WebView. */
  readonly browser: MuonAndroidBrowserApi;

  /** Information about the current Android application process. */
  readonly environments: MuonAndroidEnvironmentsApi;

  /** Sandboxed real-path filesystem operations. */
  readonly fs: MuonAndroidFsApi;
  /** Platform document picker and scoped file operations. */
  readonly documents: ReturnType<typeof createMuonDocumentsApi>;
}

const createVoidNamespace = <TName extends string>(
  client: MuonWebViewRpcClient,
  capabilityId: string,
  namespace: string,
  functionNames: readonly TName[]
): Readonly<Record<TName, () => Promise<void>>> => {
  const entries = functionNames.map(
    (name) =>
      [
        name,
        async () => {
          await client.call(capabilityId, `${namespace}.${name}`, []);
        },
      ] as const
  );
  return Object.freeze(Object.fromEntries(entries)) as Readonly<
    Record<TName, () => Promise<void>>
  >;
};

const parseNativeJson = async <T>(source: Promise<unknown>): Promise<T> => {
  const value = await source;
  if (typeof value !== 'string') {
    throw new TypeError('Android native JSON result is invalid');
  }
  return JSON.parse(value) as T;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const validatePath = (value: string, name = 'path'): string => {
  if (typeof value !== 'string' || value.length === 0) {
    throw new TypeError(`${name} must be a non-empty string`);
  }
  if (value.includes('\0')) {
    throw new TypeError(`${name} must not contain NUL`);
  }
  return value;
};

const validateSafeUnsignedInteger = (value: number, name: string): number => {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new TypeError(`${name} must be a non-negative safe integer`);
  }
  return value;
};

const validateEncoding = (value: string): 'utf8' | 'utf-8' => {
  if (value !== 'utf8' && value !== 'utf-8') {
    throw new TypeError('encoding must be utf8 or utf-8');
  }
  return value;
};

const getOperationSignal = (
  options: MuonAndroidFsOperationOptions | undefined
): AbortSignal | undefined => {
  if (options === undefined) {
    return undefined;
  }
  if (!isRecord(options)) {
    throw new TypeError('filesystem options must be an object');
  }
  const { signal } = options;
  if (signal !== undefined && !(signal instanceof AbortSignal)) {
    throw new TypeError('signal must be an AbortSignal');
  }
  return signal;
};

const normalizeOptionalSafeUnsignedInteger = (
  options: object,
  name: string
): number | undefined => {
  const value = (options as Record<string, unknown>)[name];
  return value === undefined
    ? undefined
    : validateSafeUnsignedInteger(value as number, name);
};

const normalizeReadFileOptions = (
  options: MuonAndroidFsReadFileOptions | undefined
): Readonly<{ position?: number; length?: number }> => {
  const source = options ?? {};
  const position = normalizeOptionalSafeUnsignedInteger(source, 'position');
  const length = normalizeOptionalSafeUnsignedInteger(source, 'length');
  return Object.freeze({
    ...(position === undefined ? {} : { position }),
    ...(length === undefined ? {} : { length }),
  });
};

const normalizeWriteFileOptions = (
  options: MuonAndroidFsWriteFileOptions | undefined
): Readonly<{ position?: number }> => {
  const source = options ?? {};
  const position = normalizeOptionalSafeUnsignedInteger(source, 'position');
  return Object.freeze(position === undefined ? {} : { position });
};

const normalizeBooleanOptions = (
  options: MuonAndroidFsOperationOptions | undefined,
  names: readonly string[]
): Readonly<Record<string, boolean>> => {
  const source = options ?? {};
  const result: Record<string, boolean> = {};
  for (const name of names) {
    const value = source[name as keyof typeof source];
    if (value !== undefined) {
      if (typeof value !== 'boolean') {
        throw new TypeError(`${name} must be a boolean`);
      }
      result[name] = value;
    }
  }
  return Object.freeze(result);
};

const normalizeAccessOptions = (
  options: MuonAndroidFsAccessOptions | undefined
): Readonly<{ mode?: readonly MuonAndroidFsAccessMode[] }> => {
  if (options?.mode === undefined) {
    return Object.freeze({});
  }
  if (!Array.isArray(options.mode)) {
    throw new TypeError('mode must be an array');
  }
  const mode = options.mode.map((value) => {
    if (value !== 'read' && value !== 'write' && value !== 'execute') {
      throw new TypeError('mode entries must be read, write, or execute');
    }
    return value;
  });
  return Object.freeze({ mode: Object.freeze(mode) });
};

const validateBufferSource = (value: BufferSource): BufferSource => {
  if (!(value instanceof ArrayBuffer) && !ArrayBuffer.isView(value)) {
    throw new TypeError('data must be a BufferSource');
  }
  return value;
};

const createAbortReason = (signal: AbortSignal): unknown =>
  signal.reason ?? new DOMException('The operation was aborted', 'AbortError');

const addStatsMethods = <T extends Record<string, unknown>>(
  value: T
): T & MuonAndroidFsStats => {
  const types: readonly MuonAndroidFsEntryType[] = [
    'file',
    'directory',
    'symlink',
    'blockDevice',
    'characterDevice',
    'fifo',
    'socket',
    'other',
  ];
  if (
    typeof value.type !== 'string' ||
    !types.includes(value.type as MuonAndroidFsEntryType) ||
    typeof value.size !== 'number' ||
    !Number.isFinite(value.size) ||
    value.size < 0 ||
    typeof value.mtimeMs !== 'number' ||
    !Number.isFinite(value.mtimeMs) ||
    typeof value.readonly !== 'boolean'
  ) {
    throw new TypeError('Android filesystem metadata is invalid');
  }
  Object.defineProperties(value, {
    isFile: { value: () => value.type === 'file' },
    isDirectory: { value: () => value.type === 'directory' },
    isSymbolicLink: { value: () => value.type === 'symlink' },
  });
  return value as T & MuonAndroidFsStats;
};

const parseStats = async (
  source: Promise<unknown>
): Promise<MuonAndroidFsStats> => {
  const value = await parseNativeJson<Record<string, unknown>>(source);
  if (!isRecord(value)) {
    throw new TypeError('Android filesystem metadata is invalid');
  }
  return addStatsMethods(value);
};

const parseDirectoryEntries = async (
  source: Promise<unknown>,
  withFileTypes: boolean
): Promise<string[] | MuonAndroidFsDirent[]> => {
  const values = await parseNativeJson<unknown[]>(source);
  if (!Array.isArray(values)) {
    throw new TypeError('Android directory result is invalid');
  }
  if (!withFileTypes) {
    if (!values.every((value) => typeof value === 'string')) {
      throw new TypeError('Android directory name result is invalid');
    }
    return values as string[];
  }
  return values.map((value) => {
    if (!isRecord(value) || typeof value.name !== 'string') {
      throw new TypeError('Android directory entry result is invalid');
    }
    return addStatsMethods(value) as unknown as MuonAndroidFsDirent;
  });
};

const notifyFilesystemWatchListener = (
  listener: MuonAndroidFsWatchListener,
  event: MuonAndroidFsWatchEvent
): void => {
  let result: void | Promise<void>;
  try {
    result = listener(event);
  } catch {
    // Listener failures do not stop the native watcher lease.
    return;
  }
  if (result !== undefined) {
    const observeResult = async (): Promise<void> => {
      try {
        await result;
      } catch {
        // Asynchronous listener failures are ignored by the public contract.
      }
    };
    globalThis.queueMicrotask(observeResult);
  }
};

const createMuonAndroidFsApi = (
  client: MuonWebViewRpcClient,
  capabilityId: string
): MuonAndroidFsApi => {
  const call = (
    functionName: (typeof filesystemFunctionNames)[number],
    arguments_: readonly unknown[],
    options: MuonAndroidFsOperationOptions | undefined
  ): Promise<unknown> => {
    const signal = getOperationSignal(options);
    return client.call(
      capabilityId,
      `muon.fs.${functionName}`,
      arguments_,
      signal === undefined ? undefined : { signal }
    );
  };

  const callVoid = async (
    functionName: (typeof filesystemFunctionNames)[number],
    arguments_: readonly unknown[],
    options: MuonAndroidFsOperationOptions | undefined
  ): Promise<void> => {
    await call(functionName, arguments_, options);
  };

  const callString = async (
    functionName: (typeof filesystemFunctionNames)[number],
    arguments_: readonly unknown[],
    options: MuonAndroidFsOperationOptions | undefined
  ): Promise<string> => {
    const value = await call(functionName, arguments_, options);
    if (typeof value !== 'string') {
      throw new TypeError('Android filesystem string result is invalid');
    }
    return value;
  };

  const callBoolean = async (
    functionName: (typeof filesystemFunctionNames)[number],
    arguments_: readonly unknown[],
    options: MuonAndroidFsOperationOptions | undefined
  ): Promise<boolean> => {
    const value = await call(functionName, arguments_, options);
    if (typeof value !== 'boolean') {
      throw new TypeError('Android filesystem boolean result is invalid');
    }
    return value;
  };

  const api: MuonAndroidFsApi = {
    readFile: async (path, options) => {
      const value = await call(
        'readFile',
        [validatePath(path), normalizeReadFileOptions(options)],
        options
      );
      if (!(value instanceof ArrayBuffer)) {
        throw new TypeError('Android filesystem binary result is invalid');
      }
      return value;
    },
    writeFile: async (path, data, options) =>
      await callVoid(
        'writeFile',
        [
          validatePath(path),
          validateBufferSource(data),
          normalizeWriteFileOptions(options),
        ],
        options
      ),
    readTextFile: async (path, encoding, options) =>
      await callString(
        'readTextFile',
        [validatePath(path), validateEncoding(encoding)],
        options
      ),
    writeTextFile: async (path, data, encoding, options) => {
      if (typeof data !== 'string') {
        throw new TypeError('data must be a string');
      }
      await callVoid(
        'writeTextFile',
        [validatePath(path), data, validateEncoding(encoding)],
        options
      );
    },
    stat: async (path, options) =>
      await parseStats(call('stat', [validatePath(path)], options)),
    lstat: async (path, options) =>
      await parseStats(call('lstat', [validatePath(path)], options)),
    exists: async (path, options) =>
      await callBoolean('exists', [validatePath(path)], options),
    access: async (path, options) =>
      await callBoolean(
        'access',
        [validatePath(path), normalizeAccessOptions(options)],
        options
      ),
    readdir: async (path, options) => {
      const nativeOptions = normalizeBooleanOptions(options, ['withFileTypes']);
      return await parseDirectoryEntries(
        call('readdir', [validatePath(path), nativeOptions], options),
        nativeOptions.withFileTypes === true
      );
    },
    mkdir: async (path, options) =>
      await callVoid(
        'mkdir',
        [validatePath(path), normalizeBooleanOptions(options, ['recursive'])],
        options
      ),
    rm: async (path, options) =>
      await callVoid(
        'rm',
        [
          validatePath(path),
          normalizeBooleanOptions(options, ['recursive', 'force']),
        ],
        options
      ),
    unlink: async (path, options) =>
      await callVoid('unlink', [validatePath(path)], options),
    rmdir: async (path, options) =>
      await callVoid('rmdir', [validatePath(path)], options),
    rename: async (oldPath, newPath, options) =>
      await callVoid(
        'rename',
        [validatePath(oldPath, 'oldPath'), validatePath(newPath, 'newPath')],
        options
      ),
    getCapabilities: async () =>
      await parseNativeJson<
        Awaited<ReturnType<MuonAndroidFsApi['getCapabilities']>>
      >(call('getCapabilities', [], undefined)),
    getSpace: async (directory, options) => {
      const space = await parseNativeJson<{
        total: string | null;
        available: string | null;
      }>(call('getSpace', [validatePath(directory)], options));
      return {
        total: space.total === null ? null : BigInt(space.total),
        available: space.available === null ? null : BigInt(space.available),
      };
    },
    copyFile: async (source, destination, options) => {
      const onProgress = options?.onProgress;
      if (onProgress !== undefined && typeof onProgress !== 'function')
        throw new TypeError('onProgress must be a function');
      const signal = getOperationSignal(options);
      await client.call(
        capabilityId,
        'muon.fs.copyFile',
        [
          validatePath(source, 'source'),
          validatePath(destination, 'destination'),
          {
            ...normalizeBooleanOptions(options, ['overwrite']),
            progress: !!onProgress,
          },
        ],
        { ...(signal ? { signal } : {}), ...(onProgress ? { onProgress } : {}) }
      );
    },
    appendFile: async (path, data, options) =>
      await callVoid(
        'appendFile',
        [validatePath(path), validateBufferSource(data)],
        options
      ),
    appendTextFile: async (path, data, encoding, options) => {
      if (typeof data !== 'string') {
        throw new TypeError('data must be a string');
      }
      await callVoid(
        'appendTextFile',
        [validatePath(path), data, validateEncoding(encoding)],
        options
      );
    },
    truncate: async (path, lengthOrOptions, options) => {
      const operationOptions =
        typeof lengthOrOptions === 'object' && lengthOrOptions !== null
          ? lengthOrOptions
          : options;
      const length =
        typeof lengthOrOptions === 'number'
          ? validateSafeUnsignedInteger(lengthOrOptions, 'length')
          : 0;
      await callVoid(
        'truncate',
        [validatePath(path), { length }],
        operationOptions
      );
    },
    realpath: async (path, options) =>
      await callString('realpath', [validatePath(path)], options),
    readlink: async (path, options) =>
      await callString('readlink', [validatePath(path)], options),
    symlink: async (target, path, typeOrOptions, options) => {
      if (typeof target !== 'string' || target.length === 0) {
        throw new TypeError('target must be a non-empty string');
      }
      if (target.includes('\0')) {
        throw new TypeError('target must not contain NUL');
      }
      const operationOptions =
        typeof typeOrOptions === 'object' && typeOrOptions !== null
          ? typeOrOptions
          : options;
      const type = typeof typeOrOptions === 'string' ? typeOrOptions : 'file';
      if (type !== 'file' && type !== 'dir' && type !== 'junction') {
        throw new TypeError('type must be file, dir, or junction');
      }
      if (type === 'junction') {
        throw new TypeError(
          'junction symbolic links are unavailable on Android'
        );
      }
      await callVoid(
        'symlink',
        [target, validatePath(path), type],
        operationOptions
      );
    },
    watch: async (path, listener, options) => {
      const validatedPath = validatePath(path);
      if (typeof listener !== 'function') {
        throw new TypeError('listener must be a function');
      }
      const signal = getOperationSignal(options);
      if (signal !== undefined && Boolean(signal.aborted)) {
        throw createAbortReason(signal);
      }
      // Reserve the slot on the owner Looper so we can release it even when
      // cancellation races the reply carrying its token.
      const lease = await parseNativeJson<{ token: string }>(
        call('watch', [{ operation: 'acquire' }], undefined)
      );
      if (typeof lease.token !== 'string' || lease.token.length === 0) {
        throw new TypeError('Android filesystem watcher lease is invalid');
      }
      const token = lease.token;
      const pending = new AbortController();
      let closed = false;
      let closing: Promise<void> | undefined;
      const close = async (): Promise<void> => {
        if (closing === undefined) {
          closed = true;
          signal?.removeEventListener('abort', close);
          pending.abort();
          closing = (async () => {
            try {
              await call('watch', [{ operation: 'release', token }], undefined);
            } catch {
              // Context destruction also releases the native watcher.
            }
          })();
        }
        await closing;
      };
      try {
        await call(
          'watch',
          [{ operation: 'start', path: validatedPath, token }],
          options
        );
      } catch (error) {
        await close();
        if (signal?.aborted) throw createAbortReason(signal);
        throw error;
      }
      signal?.addEventListener('abort', close, { once: true });
      if (signal?.aborted) {
        await close();
        throw createAbortReason(signal);
      }
      const deliver = async (): Promise<void> => {
        try {
          while (!closed) {
            const batch = await parseNativeJson<{
              events: MuonAndroidFsWatchEvent[];
            }>(
              call('watch', [{ operation: 'next', token }], {
                signal: pending.signal,
              })
            );
            for (const event of batch.events) {
              if (closed) break;
              notifyFilesystemWatchListener(listener, event);
            }
          }
        } catch (error) {
          if (!closed)
            notifyFilesystemWatchListener(listener, {
              eventType: 'error',
              filename: null,
              message: error instanceof Error ? error.message : String(error),
            });
        } finally {
          await close();
        }
      };
      globalThis.queueMicrotask(deliver);
      return Object.freeze({ close });
    },
  };
  return Object.freeze(api);
};

/**
 * Creates the Android simple-mode `window.muon` object.
 *
 * @param client - WebView RPC client used by every exposed function.
 * @param capabilityIds - Namespace capability ids generated for this page.
 * @param allowed - Builtin paths permitted in simple mode.
 * @returns An immutable object containing only implemented Android functions.
 */
export const createMuonAndroidSimpleApi = (
  client: MuonWebViewRpcClient,
  capabilityIds: MuonAndroidCapabilityIds,
  allowed?: ReadonlySet<string>
): MuonAndroidSimpleApi =>
  Object.freeze({
    share: Object.freeze({
      getCapabilities: async () =>
        await parseNativeJson(
          client.call(
            capabilityIds['muon.share'] ?? 'share-capability',
            'muon.share.getCapabilities',
            []
          )
        ),
      send: async (options: {
        title?: string;
        text?: string;
        files?: readonly string[];
      }) =>
        await parseNativeJson<{ status: 'opened' }>(
          client.call(
            capabilityIds['muon.share'] ?? 'share-capability',
            'muon.share.send',
            [options]
          )
        ),
    }),
    activation: createActivation(
      async (name, id) =>
        await client.call(
          capabilityIds['muon.activation'] ?? 'activation-capability',
          'muon.activation.' + name,
          [id === undefined ? {} : { id }]
        ),
      async (name, request, _bytes, options) => {
        const response = await client.call(
          capabilityIds['muon.activation'] ?? 'activation-capability',
          'muon.activation.' + name,
          [{ ...request, progress: !!options?.onProgress }],
          {
            ...(options?.signal ? { signal: options.signal } : {}),
            ...(options?.onProgress ? { onProgress: options.onProgress } : {}),
          }
        );
        return name === 'read'
          ? Uint8Array.from(atob(String(response)), (c) => c.charCodeAt(0))
          : response;
      },
      (name) => !allowed || allowed.has('muon.activation.' + name)
    ),
    app: createMuonAppApi(
      async (name) =>
        await client.call(
          capabilityIds['muon.app'] ?? 'app-capability',
          'muon.app.' + name,
          []
        )
    ),
    browser: Object.freeze({
      ...createVoidNamespace(
        client,
        capabilityIds['muon.browser'],
        'muon.browser',
        browserFunctionNames
      ),
      getFileDragCapabilities: async () =>
        await parseNativeJson<
          Awaited<ReturnType<MuonAndroidBrowserApi['getFileDragCapabilities']>>
        >(
          client.call(
            capabilityIds['muon.browser'],
            'muon.browser.getFileDragCapabilities',
            []
          )
        ),
    }),
    environments: Object.freeze({
      getVariables: () =>
        parseNativeJson<Record<string, string>>(
          client.call(
            capabilityIds['muon.environments'],
            'muon.environments.getVariables',
            []
          )
        ),
      getConfigValues: () =>
        parseNativeJson<Record<string, string>>(
          client.call(
            capabilityIds['muon.environments'],
            'muon.environments.getConfigValues',
            []
          )
        ),
      getProcessId: async () => {
        const value = await client.call(
          capabilityIds['muon.environments'],
          'muon.environments.getProcessId',
          []
        );
        if (
          typeof value !== 'number' ||
          !Number.isInteger(value) ||
          value <= 0 ||
          value > 0xffffffff
        ) {
          throw new TypeError('Android process id result is invalid');
        }
        return value;
      },
      getRuntimeInfo: () =>
        parseNativeJson<MuonAndroidRuntimeInfo>(
          client.call(
            capabilityIds['muon.environments'],
            'muon.environments.getRuntimeInfo',
            []
          )
        ),
    }),
    fs: createMuonAndroidFsApi(client, capabilityIds['muon.fs']),
    documents: createMuonDocumentsApi(
      async (name, request, bytes, options) => {
        // Only bounded editor reads and writes use the text platform bridge.
        // Provider copies stay in the native file executor.
        if (bytes) {
          if (bytes.length > 8 * 1024 * 1024)
            throw new RangeError('Document write exceeds 8 MiB');
          let binary = '';
          for (let offset = 0; offset < bytes.length; offset += 16384)
            binary += String.fromCharCode(
              ...bytes.subarray(offset, offset + 16384)
            );
          request.data = btoa(binary);
        }
        const result = await client.call(
          capabilityIds['muon.documents'] ?? 'documents-capability',
          'muon.documents.' + name,
          [{ ...request, progress: !!options?.onProgress }],
          {
            ...(options?.signal ? { signal: options.signal } : {}),
            ...(options?.onProgress ? { onProgress: options.onProgress } : {}),
          }
        );
        return name === 'read'
          ? Uint8Array.from(atob(String(result)), (c) => c.charCodeAt(0))
          : result;
      },
      (name) => !allowed || allowed.has('muon.documents.' + name)
    ),
    services: createMuonServicesApi(
      async (name, json) =>
        await client.call(
          capabilityIds['muon.services'],
          `muon.services.${name}`,
          [json]
        )
    ),
    sqlite: createMuonPageSqlite(
      async (json) =>
        await client.call(capabilityIds['muon.sqlite'], 'muon.sqlite.open', [
          json,
        ])
    ),
    notifications: createMuonNotificationsApi(
      async (name, args, options) =>
        await client.call(
          capabilityIds['muon.notifications'],
          `muon.notifications.${name}`,
          args,
          options
        )
    ),
    android: Object.freeze({
      settings: createMuonAndroidSettingsApi(
        client,
        capabilityIds['muon.android.settings']
      ),
      notifications: createMuonAndroidNotificationsApi(
        client,
        capabilityIds['muon.android.notifications']
      ),
      systemBars: createMuonAndroidSystemBarsApi(
        client,
        capabilityIds['muon.android.systemBars']
      ),
    }),
  });
