// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { expect, it, vi } from 'vitest';
import { createMuonDocumentsApi } from '../common/renderer/documents.ts';

const item = {
  id: 'd1',
  name: 'photo',
  mimeType: null,
  size: null,
  directory: false,
  readable: true,
  writable: false,
};

it('distinguishes dismissal, unknown metadata, read-only and expired documents', async () => {
  const call = vi.fn(async (name: string) => {
    if (name === 'open') return JSON.stringify([item]);
    if (name === 'read') return new Uint8Array([1, 2]).buffer;
    return '[]';
  });
  const api = createMuonDocumentsApi(call);
  expect(await api.openMultiple()).toEqual([]);
  expect(await api.openDirectory()).toBeNull();
  const file = (await api.open())!;
  expect(file.name).toBe('photo');
  expect(file.size).toBeNull();
  expect(file.mimeType).toBeNull();
  expect(file.writable).toBe(false);
  expect(await file.read()).toEqual(new Uint8Array([1, 2]));
  await expect(file.write(new Uint8Array())).rejects.toThrow(/writ/i);
  await file.release();
  await file[Symbol.asyncDispose]();
  await expect(file.read()).rejects.toThrow(/released/i);
  expect(call.mock.calls.map(([name]) => name)).toEqual([
    'openMultiple',
    'openDirectory',
    'open',
    'read',
    'release',
  ]);
});

it('copies without reading into the page and releases the grant on failure', async () => {
  const call = vi.fn(async (name: string) => {
    if (name === 'importFile') return JSON.stringify([item]);
    if (name === 'copyTo') throw new Error('permission revoked');
    return '[]';
  });
  const api = createMuonDocumentsApi(call);
  expect(await api.open()).toBeNull();
  expect(await api.exportFile('file')).toBe(false);
  await expect(api.importFile('copy')).rejects.toThrow('permission revoked');
  expect(call.mock.calls.map(([name]) => name)).toEqual([
    'open',
    'exportFile',
    'importFile',
    'copyTo',
    'release',
  ]);
});

it('lists selected children and writes only the chosen buffer slice', async () => {
  let bytes: Uint8Array | undefined;
  const api = createMuonDocumentsApi(async (name, _options, data) => {
    if (name === 'openDirectory')
      return JSON.stringify([{ ...item, directory: true }]);
    if (name === 'list')
      return JSON.stringify([{ ...item, id: 'c1', size: '0', writable: true }]);
    if (name === 'write') bytes = data;
  });
  const folder = (await api.openDirectory())!;
  const [child] = await folder.list();
  expect(child!.size).toBe(0n);
  await child!.write(new Uint8Array([1, 2, 3, 4]).subarray(1, 3));
  expect(bytes).toEqual(new Uint8Array([2, 3]));
});
