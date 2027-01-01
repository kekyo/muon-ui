// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo/mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { it, expect, vi } from 'vitest';
import { createServiceRuntime } from '../src/service-runtime.ts';
// Load the consumer example after the SDK build has generated its self-reference.
const example = '../examples/services/retained-copy.ts';

it('holds overlapping copies until completion and restores the remaining Android foreground types', async () => {
  const { default: service } = await import(example);
  const history: boolean[] = [];
  const purposes: unknown[] = [];
  const notifications: unknown[] = [];
  const finish = new Map<string, () => void>();
  const runtime = createServiceRuntime(service, {
    setWorkActive: (active) => history.push(active),
    callback: async () => {
      throw Error('unexpected callback');
    },
    emit: () => {},
    io: async (operation, args, body, signal) => {
      if (operation.startsWith('notifications.'))
        notifications.push([operation, args.id]);
      else if (operation === 'android.setForegroundServiceTypes')
        purposes.push(args.types);
      else if (operation === 'fs.copyFile') {
        await new Promise<void>((resolve, reject) => {
          finish.set(String(args.path), resolve);
          signal.addEventListener(
            'abort',
            () => reject(new Error('cancelled')),
            { once: true }
          );
        });
      }
      return { body, metadata: { directory: false, size: '7' } };
    },
  });
  await runtime.start({
    id: 'jobs',
    generation: '1',
    config: { androidForeground: 'true', notify: 'true' },
    dataDirectory: '/private',
    startReason: 'acquire',
  });
  expect(await runtime.invoke('1', 'submit', ['first', 'one'])).toEqual({
    status: 'ok',
    value: '1',
  });
  expect(await runtime.invoke('2', 'submit', ['second', 'two'])).toEqual({
    status: 'ok',
    value: '2',
  });
  await vi.waitFor(() => expect(finish.size).toBe(2));
  expect(history).toEqual([true]);
  finish.get('first')!();
  await vi.waitFor(() => expect(purposes.length).toBe(3));
  expect(history).toEqual([true]);
  const snapshot = await runtime.invoke('3', 'snapshot', []);
  expect(JSON.stringify(snapshot)).toContain('completed');
  await runtime.invoke('4', 'cancel', ['2']);
  await vi.waitFor(() => expect(history).toEqual([true, false]));
  expect(purposes).toEqual([['dataSync'], ['dataSync'], ['dataSync'], []]);
  await runtime.invoke('6', 'dismiss', ['1']);
  expect(notifications).toEqual([
    ['notifications.post', 'copy-1'],
    ['notifications.cancel', 'copy-1'],
  ]);
  expect(JSON.stringify(await runtime.invoke('5', 'snapshot', []))).toContain(
    'cancelled'
  );
  await runtime.stop({ reason: 'reference-released' });
});
