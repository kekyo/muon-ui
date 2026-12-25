import { expect, it } from 'vitest';
import { createServiceRuntime, defineService } from '../src/service-runtime.ts';
import { isServiceIoError } from '../src/service-io.ts';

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
            await db.close({ signal: info.signal });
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
