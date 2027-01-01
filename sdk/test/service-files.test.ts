// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo/mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { it, expect } from 'vitest';
import { createServiceRuntime, defineService } from '../src/service-runtime.ts';

it('copies files within grants without sending their contents to QuickJS', async () => {
  const paths: string[] = [];
  const runtime = createServiceRuntime(
    defineService({
      interface: { schemaVersion: 1, methods: {}, events: {} },
      start: async (context) => {
        const info = await context.fs.stat('large', { area: 'input' });
        expect(info.size).toBe(9007199254740993n);
        expect((await context.fs.getSpace()).available).toBe(null);
        await context.fs.copyFile('large', 'copy', {
          area: 'input',
          destinationArea: 'data',
        });
        await context.fs.unlink('copy');
        return { methods: {}, stop: () => {} };
      },
    }),
    {
      io: async (operation, options, body) => {
        paths.push(operation);
        expect(body.length).toBe(0);
        if (operation === 'fs.copyFile')
          expect(options).toEqual({
            area: 'input',
            path: 'large',
            destination: 'copy',
            destinationArea: 'data',
          });
        return {
          metadata:
            operation === 'fs.stat'
              ? { size: '9007199254740993', directory: false }
              : { available: null, total: null },
          body,
        };
      },
      emit: () => {},
      callback: async () => {
        throw Error('unexpected callback');
      },
    }
  );
  await runtime.start({
    id: 'file',
    generation: '1',
    config: {},
    dataDirectory: '/private',
    startReason: 'acquire',
  });
  expect(paths).toEqual(['fs.stat', 'fs.getSpace', 'fs.copyFile', 'fs.unlink']);
  await runtime.stop({ reason: 'reference-released' });
});
