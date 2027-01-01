// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo/mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import {
  defineService,
  defineServiceInterface,
} from 'muon-plugin-sdk/services';

/** Grant read access to the named input area and read-write access to data. */
export default defineService({
  interface: defineServiceInterface({
    schemaVersion: 1,
    methods: {
      copy: { parameters: ['string', 'string'], returns: 'string', errors: [] },
      remove: { parameters: ['string'], returns: 'void', errors: [] },
    },
    events: {},
  }),
  start: (context) => ({
    methods: {
      copy: async (call, source, destination) => {
        const { available } = await context.fs.getSpace('', {
          signal: call.signal,
        });
        const { size } = await context.fs.stat(source, {
          area: 'input',
          signal: call.signal,
        });
        if (size === null || (available !== null && available < size))
          throw new Error('Cannot copy this file');
        await context.fs.copyFile(source, destination, {
          area: 'input',
          destinationArea: 'data',
          signal: call.signal,
        });
        return String((await context.fs.stat(destination)).size);
      },
      remove: async (call, path) =>
        await context.fs.unlink(path, { signal: call.signal }),
    },
    stop: () => {},
  }),
});
