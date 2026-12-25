import { expect, it } from 'vitest';
import { createServiceRuntime, defineService } from '../src/service-runtime.ts';
import { isServiceIoError } from '../src/service-io.ts';
import { createMuonSqlite } from '../src/sqlite.ts';

it('does not expose close on an opened SQLite database', async () => {
  const api = createMuonSqlite(
    async () => ({ db: '1' }),
    undefined,
    () => Error()
  );
  expect(await api.open('notes')).not.toHaveProperty('close');
});

it('releases cursors and their connection exactly once on scope exit', async () => {
  const calls: string[] = [];
  const api = createMuonSqlite(
    async (op) => {
      calls.push(op);
      if (op === 'open') return { db: '1' };
      if (op === 'query') return { rows: [{ n: 1 }, { n: 2 }], cursor: '2' };
    },
    undefined,
    (signal) => (signal as AbortSignal).reason
  );
  const db = await api.open('notes');
  const rows = db.query('SELECT n FROM notes');
  const read = async () => {
    await using connection = db;
    await using cursor = rows;
    expect((await cursor.next()).value).toEqual({ n: 1 });
    throw new Error('consumer stopped');
  };
  await expect(read()).rejects.toThrow('consumer stopped');
  await rows.release();
  await db.release();
  expect((await rows.next()).done).toBe(true);
  await expect(db.get('SELECT 1')).rejects.toMatchObject({ code: 'not-found' });
  expect(calls).toEqual(['open', 'query', 'release', 'close']);
});

it('starts disposal synchronously and cancels only the wait for release', async () => {
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const calls: string[] = [];
  const api = createMuonSqlite(
    async (op, _, signal) => {
      calls.push(op);
      if (op === 'open') return { db: '1' };
      expect(signal).toBeUndefined();
      await pending;
    },
    undefined,
    (signal) => (signal as AbortSignal).reason
  );
  const db = await api.open('notes');
  {
    using connection = db;
    using unused = connection.query('SELECT 1');
  }
  expect(calls).toEqual(['open', 'close']);
  await expect(db.execute('DELETE FROM notes')).rejects.toMatchObject({
    code: 'not-found',
  });
  const controller = new AbortController();
  const waiting = db.release({ signal: controller.signal });
  controller.abort();
  await expect(waiting).rejects.toBe(controller.signal.reason);
  finish();
  await db.release();
  expect(calls).toEqual(['open', 'close']);
});

it('rejects invalid signals before opening and discards buffered rows on idle abort', async () => {
  const batch = { rows: [{ n: 1 }, { n: 2 }], body: new Uint8Array(32768) };
  const calls: string[] = [];
  const api = createMuonSqlite(
    async (op) => {
      calls.push(op);
      if (op === 'open') return { db: '1' };
      return batch;
    },
    undefined,
    (signal) => (signal as AbortSignal).reason
  );
  await expect(
    api.open('notes', { signal: {} as AbortSignal })
  ).rejects.toMatchObject({ code: 'invalid-input' });
  expect(calls).toEqual([]);
  const db = await api.open('notes');
  const controller = new AbortController();
  const rows = db.query('SELECT n FROM notes', [], {
    signal: controller.signal,
  });
  expect((await rows.next()).value).toEqual({ n: 1 });
  controller.abort();
  expect(batch.rows).toHaveLength(0);
  expect(batch.body).toBeUndefined();
  await expect(rows.next()).rejects.toBe(controller.signal.reason);
  await db.release();
});

it('streams only on demand, releases on abort and uses the shutdown signal for SQLite', async () => {
  const calls: string[] = [];
  const runtime = createServiceRuntime(
    defineService({
      interface: { schemaVersion: 1, methods: {}, events: {} },
      start: async (context) => {
        const db = await context.sqlite.open('notes', { cacheSizeKiB: 1024 });
        const controller = new AbortController();
        const it = db.query('SELECT ?, ?', [42n, new Uint8Array([255])], {
          signal: controller.signal,
        });
        expect(calls).toEqual(['sqlite.open']);
        expect((await it.next()).value).toEqual({
          id: 42n,
          b: new Uint8Array([255]),
        });
        expect(calls).toEqual(['sqlite.open', 'sqlite.query']);
        controller.abort();
        expect(calls.at(-1)).toBe('sqlite.release');
        await expect(it.next()).rejects.toMatchObject({ code: 'cancelled' });
        await expect(
          db.execute('INSERT INTO t VALUES(?)', [2n ** 64n])
        ).rejects.toMatchObject({ code: 'invalid-input' });
        await expect(
          db.execute('INSERT INTO t VALUES(?)', [NaN])
        ).rejects.toMatchObject({ code: 'invalid-input' });
        expect(await db.get('SELECT 1 WHERE 0')).toBeUndefined();
        expect(await db.all('SELECT 1 WHERE 0')).toEqual([]);
        return {
          methods: {},
          stop: async (info) => {
            await expect(db.execute('DELETE FROM t')).rejects.toMatchObject({
              code: 'cancelled',
            });
            const results = await db.transaction([{ sql: 'DELETE FROM t' }], {
              signal: info.signal,
            });
            expect(results).toEqual([{ changes: 1n, lastInsertRowId: 42n }]);
            await db.release({ signal: info.signal });
          },
        };
      },
    }),
    {
      callback: async () => {
        throw Error('unexpected');
      },
      emit: () => {},
      io: async (op, params, body) => {
        calls.push(op);
        let metadata: unknown = null;
        if (op === 'sqlite.open') metadata = { db: '12' };
        if (op === 'sqlite.query') {
          if (params.sql === 'SELECT ?, ?') {
            expect(body).toEqual(new Uint8Array([255]));
            expect(params.params).toEqual([
              { integer: '42' },
              { bytes: [0, 1] },
            ]);
            metadata = {
              cursor: '34',
              rows: [{ id: { integer: '42' }, b: { bytes: [0, 1] } }],
            };
          } else metadata = { rows: [] };
        }
        if (op === 'sqlite.transaction')
          metadata = [{ changes: '1', lastInsertRowId: '42' }];
        return { metadata, body };
      },
    }
  );
  await runtime.start({
    id: 'sqlite',
    generation: '1',
    config: {},
    dataDirectory: '/private',
    startReason: 'acquire',
  });
  await runtime.stop({ reason: 'reference-released' });
  expect(calls.slice(-2)).toEqual(['sqlite.transaction', 'sqlite.close']);
  for (const code of ['busy', 'constraint', 'sql-error', 'cursor-active'])
    expect(isServiceIoError({ code, message: code })).toBe(true);
});
