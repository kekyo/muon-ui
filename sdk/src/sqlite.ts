// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.

/// <reference lib="esnext.disposable" preserve="true" />

import type { ServiceCancellationSignal } from './service-connection.ts';

/** A bound parameter or decoded SQLite column. */
export type MuonSqliteValue = null | number | bigint | string | Uint8Array;
/** Columns indexed by their SQL result names. */
export type MuonSqliteRow = Readonly<Record<string, MuonSqliteValue>>;
/** Per-operation cancellation. */
export interface MuonSqliteOptions {
  /** Defaults to the generation signal in services. */
  readonly signal?: ServiceCancellationSignal;
}
/** Connection options validated by the native host before accessing the file. */
export interface MuonSqliteOpenOptions extends MuonSqliteOptions {
  /** Defaults to true for read grants. */ readonly readOnly?: boolean;
  /** Defaults to true on writable connections. */ readonly create?: boolean;
  /** Lock wait budget in milliseconds. Defaults to 5000. */ readonly busyTimeoutMs?: number;
  /** Enforce foreign keys. Defaults to true. */ readonly foreignKeys?: boolean;
  /** WAL durability. Defaults to full. */ readonly synchronous?:
    'normal' | 'full';
  /** Positive page cache target in KiB. */ readonly cacheSizeKiB?: number;
  /** Reject unsafe results in number mode. Defaults to bigint. */ readonly integerMode?:
    'bigint' | 'number';
}
/** One non-returning statement in a transaction. */
export interface MuonSqliteStatement {
  /** A single SQL statement. */ readonly sql: string;
  /** Positional values for anonymous ? parameters. */ readonly params?: readonly MuonSqliteValue[];
}
/** Counts observed on this connection after each successful statement. */
export interface MuonSqliteExecuteResult {
  /** Rows changed directly. */ readonly changes: bigint;
  /** Most recent inserted row ID on the connection. */ readonly lastInsertRowId: bigint;
}
/** A handle whose release can be initiated synchronously with `using`. */
export interface Releaseable extends Disposable {
  /** Start releasing the handle. Repeated calls are safe. */
  readonly release: () => void;
}
/** A handle whose release can be awaited with `await using`. */
export interface AsyncReleaseable extends AsyncDisposable {
  /** @returns Completion of resource release. */
  readonly release: () => Promise<void>;
}
/** A SQLite connection or cursor with a single, shared cleanup operation. */
export interface MuonSqliteResource extends Releaseable, AsyncReleaseable {
  /**
   * Release this handle. Use `await using` to wait for native cleanup on scope exit.
   * @param options An optional signal cancels only this wait.
   * @returns Completion of cleanup, even when called again after a cancelled wait.
   */
  readonly release: (options?: MuonSqliteOptions) => Promise<void>;
}
/** A lazy result stream. Releasing it leaves the connection open.
 * @typeParam T The row type supplied to query. */
export interface MuonSqliteCursor<T = MuonSqliteRow>
  extends AsyncIterableIterator<T>, MuonSqliteResource {}
/** A connection owned by this page or service generation. */
export interface MuonSqliteDatabase extends MuonSqliteResource {
  /** @param sql Read statement. @param params Bindings. @param options Cancellation.
   * @returns A lazy, bounded iterator. Release it when abandoning manual iteration. */
  readonly query: <T = MuonSqliteRow>(
    sql: string,
    params?: readonly MuonSqliteValue[],
    options?: MuonSqliteOptions
  ) => MuonSqliteCursor<T>;
  /** @param sql Read statement. @param params Bindings. @param options Cancellation. @returns First row or undefined. */
  readonly get: <T = MuonSqliteRow>(
    sql: string,
    params?: readonly MuonSqliteValue[],
    options?: MuonSqliteOptions
  ) => Promise<T | undefined>;
  /** @param sql Read statement. @param params Bindings. @param options Cancellation. @returns All rows in memory. */
  readonly all: <T = MuonSqliteRow>(
    sql: string,
    params?: readonly MuonSqliteValue[],
    options?: MuonSqliteOptions
  ) => Promise<readonly T[]>;
  /** @param sql One write. @param params Bindings. @param options Cancellation. @returns Committed result. */
  readonly execute: (
    sql: string,
    params?: readonly MuonSqliteValue[],
    options?: MuonSqliteOptions
  ) => Promise<MuonSqliteExecuteResult>;
  /** @param statements Writes in order. @param options Cancellation. @returns Results after atomic commit. */
  readonly transaction: (
    statements: readonly MuonSqliteStatement[],
    options?: MuonSqliteOptions
  ) => Promise<readonly MuonSqliteExecuteResult[]>;
}
/** Named databases available under the current policy. */
export interface MuonSqliteApi {
  /** @param name Registered logical name. @param options Connection options. @returns An independent WAL connection. */
  readonly open: (
    name: string,
    options?: MuonSqliteOpenOptions
  ) => Promise<MuonSqliteDatabase>;
}

type Signal = ServiceCancellationSignal;
type Transport = (
  operation: string,
  parameters: Record<string, unknown>,
  signal: Signal | undefined,
  body: Uint8Array
) => Promise<unknown>;
type Result = { changes: string; lastInsertRowId: string };
type Batch = {
  rows: Record<
    string,
    | null
    | string
    | number
    | { integer: string }
    | { blob: string }
    | { bytes: [number, number] }
  >[];
  cursor?: string;
  body?: Uint8Array;
};
const error = (code: string) =>
  Object.assign(new Error('SQLite: ' + code), { code });
const invalid = (): never => {
  throw error('invalid-input');
};
const encode = (value: MuonSqliteValue) => {
  if (value === null || typeof value === 'string') return value;
  if (typeof value === 'bigint') {
    if (BigInt.asIntN(64, value) !== value) invalid();
    return { integer: String(value) };
  }
  if (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    (!Number.isInteger(value) || Number.isSafeInteger(value))
  )
    return value;
  if (value instanceof Uint8Array) return value;
  return invalid();
};
const statement = (sql: string, params: readonly MuonSqliteValue[] = []) => {
  if (typeof sql !== 'string' || !Array.isArray(params)) invalid();
  return { sql, params: Array.from(params, encode) };
};
const result = (r: Result): MuonSqliteExecuteResult => ({
  changes: BigInt(r.changes),
  lastInsertRowId: BigInt(r.lastInsertRowId),
});
const row = <T>(
  values: Batch['rows'][number],
  body: Uint8Array | undefined
): T =>
  Object.fromEntries(
    Object.entries(values).map(([key, value]) => {
      if (value === null || typeof value !== 'object') return [key, value];
      if ('integer' in value) return [key, BigInt(value.integer)];
      if ('bytes' in value) {
        const [start, size] = value.bytes;
        if (!body || start + size > body.length) return invalid();
        return [key, body.slice(start, start + size)];
      }
      const bytes = new Uint8Array(value.blob.length / 2);
      for (let i = 0; i < bytes.length; i++)
        bytes[i] = parseInt(value.blob.slice(i * 2, i * 2 + 2), 16);
      return [key, bytes];
    })
  ) as T;

/** @internal Shared page and service implementation. Native completions decide the outcome of committing writes. */
export const createMuonSqlite = (
  transport: Transport,
  defaultSignal: Signal | undefined,
  aborted: (signal: Signal) => unknown
): MuonSqliteApi => {
  const send = async (
    operation: string,
    parameters: Record<string, unknown>,
    signal: Signal | undefined
  ) => {
    let total = 0;
    const chunks: Uint8Array[] = [];
    const pack = (item: ReturnType<typeof statement>) => {
      return {
        ...item,
        params: item.params.map((value) => {
          if (!(value instanceof Uint8Array)) return value;
          const offset = total;
          total += value.byteLength;
          if (total > 1024 * 1024) throw error('size-limit');
          if (defaultSignal) {
            chunks.push(value);
            return { bytes: [offset, value.byteLength] };
          }
          if (total > 524288) throw error('size-limit');
          let blob = '';
          for (const byte of value) blob += byte.toString(16).padStart(2, '0');
          return { blob };
        }),
      };
    };
    if (parameters.params)
      parameters = pack(parameters as ReturnType<typeof statement>);
    if (Array.isArray(parameters.statements))
      parameters.statements = parameters.statements.map(pack);
    const body = new Uint8Array(defaultSignal ? total : 0);
    let offset = 0;
    for (const chunk of chunks) {
      body.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return await transport(operation, parameters, signal, body);
  };
  const check = (signal: Signal | undefined) => {
    if (signal?.aborted) throw aborted(signal);
  };
  const operationSignal = (signal = defaultSignal) => {
    if (
      signal !== undefined &&
      (typeof signal?.aborted !== 'boolean' ||
        typeof signal.addEventListener !== 'function' ||
        typeof signal.removeEventListener !== 'function')
    )
      invalid();
    return signal;
  };
  const withRelease = <T extends object>(
    target: T,
    cleanup: () => Promise<void>
  ) => {
    let pending: Promise<void> | undefined;
    const start = () => (pending ??= cleanup());
    const wait = async (signal: Signal) => {
      operationSignal(signal);
      const completion = start();
      let cancel!: () => void;
      const interruption = new Promise<never>((_, reject) => {
        cancel = () => reject(aborted(signal));
        if (signal.aborted) cancel();
        else signal.addEventListener('abort', cancel, { once: true });
      });
      try {
        await Promise.race([interruption, completion]);
      } finally {
        signal.removeEventListener('abort', cancel);
      }
    };
    const release = (options?: MuonSqliteOptions) =>
      options?.signal === undefined ? start() : wait(options.signal);
    // Bundled services can run on engines without native disposal symbols.
    return Object.defineProperties(target, {
      release: { value: release, enumerable: true },
      [Symbol.asyncDispose ?? Symbol.for('Symbol.asyncDispose')]: {
        value: release,
      },
      [Symbol.dispose ?? Symbol.for('Symbol.dispose')]: {
        value: () => {
          // Synchronous scope exit cannot await errors. release() still observes them.
          void Promise.allSettled([start()]);
        },
      },
    }) as T & MuonSqliteResource;
  };
  return {
    open: async (name, options = {}) => {
      if (
        !options ||
        typeof options !== 'object' ||
        Array.isArray(options) ||
        typeof name !== 'string'
      )
        invalid();
      const { signal: requested, ...settings } = options;
      const signal = operationSignal(requested);
      check(signal);
      for (const [key, value] of Object.entries(settings)) {
        if (
          ![
            'readOnly',
            'create',
            'foreignKeys',
            'busyTimeoutMs',
            'synchronous',
            'cacheSizeKiB',
            'integerMode',
          ].includes(key) ||
          !['number', 'boolean', 'string'].includes(typeof value)
        )
          invalid();
      }
      const { db } = (await send(
        'open',
        { name, options: settings },
        signal
      )) as { db: string };
      let released = false;
      const verify = (s: Signal | undefined) => {
        check(s);
        if (released) throw error('not-found');
      };
      const closeNative = async () => {
        released = true;
        await send('close', { db }, undefined);
      };
      if (signal?.aborted) {
        await closeNative();
        throw aborted(signal);
      }
      const query = async function* <T>(
        sql: string,
        params: readonly MuonSqliteValue[] | undefined,
        opts: MuonSqliteOptions | undefined,
        first: boolean
      ) {
        const s = operationSignal(opts?.signal);
        verify(s);
        let batch: Batch | undefined;
        let releasing: Promise<unknown> | undefined;
        const release = () => {
          if (batch?.cursor && !released)
            releasing ??= send(
              'release',
              { db, cursor: batch.cursor },
              undefined
            );
          return releasing;
        };
        const cancel = () => {
          void Promise.allSettled([release()]);
          // A consumer can keep an iterator suspended at yield indefinitely.
          if (batch) {
            batch.rows.length = 0;
            delete batch.body;
          }
        };
        s?.addEventListener('abort', cancel, { once: true });
        try {
          batch = (await send(
            'query',
            { db, ...statement(sql, params), first },
            s
          )) as Batch;
          for (;;) {
            verify(s);
            for (let index = 0; index < batch.rows.length; ++index) {
              verify(s);
              yield row<T>(batch.rows[index]!, batch.body);
            }
            verify(s);
            if (!batch.cursor) break;
            batch = (await send(
              'next',
              { db, cursor: batch.cursor },
              s
            )) as Batch;
          }
        } finally {
          s?.removeEventListener('abort', cancel);
          await release();
        }
      };
      const methods: Omit<MuonSqliteDatabase, keyof MuonSqliteResource> = {
        query: <T>(
          sql: string,
          params?: readonly MuonSqliteValue[],
          opts?: MuonSqliteOptions
        ) => {
          const rows = query<T>(sql, params, opts, false);
          return withRelease(rows, async () => {
            await rows.return(undefined);
          });
        },
        get: async <T>(
          sql: string,
          params?: readonly MuonSqliteValue[],
          opts?: MuonSqliteOptions
        ) => {
          for await (const item of query<T>(sql, params, opts, true))
            return item;
          return undefined;
        },
        all: async <T>(
          sql: string,
          params?: readonly MuonSqliteValue[],
          opts?: MuonSqliteOptions
        ) => {
          const rows: T[] = [];
          for await (const item of query<T>(sql, params, opts, false))
            rows.push(item);
          return rows;
        },
        execute: async (sql, params, opts) => {
          const s = operationSignal(opts?.signal);
          verify(s);
          return result(
            (await send(
              'execute',
              { db, ...statement(sql, params) },
              s
            )) as Result
          );
        },
        transaction: async (statements, opts) => {
          const s = operationSignal(opts?.signal);
          verify(s);
          if (!Array.isArray(statements)) invalid();
          const writes = statements.map((item) =>
            item ? statement(item.sql, item.params) : invalid()
          );
          return (
            (await send(
              'transaction',
              { db, statements: writes },
              s
            )) as Result[]
          ).map(result);
        },
      };
      return withRelease(methods, closeNative);
    },
  };
};
