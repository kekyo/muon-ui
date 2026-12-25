import {
  defineService,
  defineServiceInterface,
} from 'muon-plugin-sdk/services';

/** Reads the current note from the application database on every invocation. */
export default defineService({
  interface: defineServiceInterface({
    schemaVersion: 1,
    methods: {
      get: { parameters: [], returns: 'bytes', errors: [] },
      set: { parameters: ['bytes'], returns: 'void', errors: [] },
    },
    events: {},
  }),
  start: async (context) => {
    const db = await context.sqlite.open('notes', { busyTimeoutMs: 2000 });
    await db.execute(
      'CREATE TABLE IF NOT EXISTS notes(id INTEGER PRIMARY KEY, payload BLOB NOT NULL)'
    );
    return {
      methods: {
        get: async (call) => {
          const row = await db.get<{ payload: Uint8Array }>(
            'SELECT payload FROM notes WHERE id=?',
            [1],
            { signal: call.signal }
          );
          return row?.payload ?? new Uint8Array();
        },
        set: async (call, value) => {
          await db.execute(
            'INSERT OR REPLACE INTO notes VALUES(?,?)',
            [1, value],
            { signal: call.signal }
          );
        },
      },
      stop: async (info) => await db.release({ signal: info.signal }),
    };
  },
});
