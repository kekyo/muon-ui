// Bundled once as source and once as QuickJS bytecode.
export default {
  interface: {
    schemaVersion: 1,
    methods: {
      echo: { parameters: ["string"], returns: "string", errors: [] },
      get: { parameters: [], returns: "bytes", errors: [] },
      set: { parameters: ["bytes"], returns: "void", errors: [] },
    },
    events: {},
  },
  start: async (context) => {
    const db = await context.sqlite.open("notes", { create: false });
    return {
      methods: {
        echo: (_call, value) => value,
        get: async ({ signal }) =>
          (await db.get("SELECT payload FROM notes WHERE id=1", [], { signal }))
            .payload,
        set: async ({ signal }, value) => {
          await db.execute("UPDATE notes SET payload=? WHERE id=1", [value], {
            signal,
          });
        },
      },
      stop: async () => await db.release(),
    };
  },
};
