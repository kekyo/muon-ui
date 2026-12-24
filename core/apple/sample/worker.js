// Bundled once as source and once as QuickJS bytecode.
export default {
  interface: {
    schemaVersion: 1,
    methods: { echo: { parameters: ["string"], returns: "string", errors: [] } },
    events: {},
  },
  start: () => ({
    methods: { echo: (_call, value) => value },
    stop: async () => {},
  }),
};
