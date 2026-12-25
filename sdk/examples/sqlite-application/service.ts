import {
  defineService,
  defineServiceInterface,
} from 'muon-plugin-sdk/services';

export default defineService({
  interface: defineServiceInterface({
    schemaVersion: 1,
    methods: {
      append: { parameters: ['string'], returns: 'void', errors: [] },
    },
    events: {},
  }),
  start: async (context) => {
    // The page creates the table before enabling the form.
    const db = await context.sqlite.open('notes', { create: false });
    return {
      methods: {
        append: async (call, text) => {
          await db.execute(
            'INSERT INTO notes(source, text) VALUES(?, ?)',
            ['service', text],
            { signal: call.signal }
          );
        },
      },
      stop: async (info) => await db.release({ signal: info.signal }),
    };
  },
});
