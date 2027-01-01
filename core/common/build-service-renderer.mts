// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build, type BuildOptions } from 'vite';

/** Bundle shared services and the CEF installer without runtime imports. */
export const muonServiceRendererBuildOptions: BuildOptions = {
  minify: false,
  sourcemap: false,
  target: 'es2022',
  lib: {
    entry: fileURLToPath(new URL('../cef/renderer/services.ts', import.meta.url)),
    name: 'MuonServiceRenderer',
    formats: ['iife'],
    fileName: () => 'services.js',
  },
};

/** Bundle a self-contained renderer facade for inclusion in a virtual module.
 * @param options - Single-entry library build settings.
 * @returns The resulting JavaScript chunk.
 */
export const buildMuonRendererSource = async (options: BuildOptions): Promise<string> => {
  const result = await build({
    configFile: false,
    logLevel: 'warn',
    publicDir: false,
    build: { ...options, write: false },
  });
  const outputs = Array.isArray(result) ? result : [result];
  if (outputs.length !== 1 || !('output' in outputs[0]!))
    throw new Error('Unexpected renderer build output');
  const chunks = outputs[0].output;
  if (chunks.length !== 1 || chunks[0]?.type !== 'chunk')
    throw new Error('Renderer must be one self-contained script');
  return chunks[0].code;
};

/** Build the services facade used by native setup and capability imports. */
export const buildMuonServiceRenderer = async (): Promise<string> =>
  await buildMuonRendererSource(muonServiceRendererBuildOptions);

/**
 * @returns The same file operation scripts for the native and virtual CEF namespaces.
 */
export const readMuonFileRenderers = async () => ({
  drops: await readFile(new URL('../cef/renderer/file-drops.js', import.meta.url), 'utf8'),
  abort: await readFile(new URL('../cef/renderer/abort.js', import.meta.url), 'utf8'),
  fs: await readFile(new URL('../cef/renderer/fs-setup.js', import.meta.url), 'utf8'),
});

/**
 * @returns Vite definitions required whenever the capability resolver builds CEF imports.
 */
export const buildMuonFileRendererDefines = async () => {
  const { drops, abort, fs } = await readMuonFileRenderers();
  return {
    __MUON_FILE_DROPS_SOURCE__: JSON.stringify(drops),
    __MUON_ABORT_SOURCE__: JSON.stringify(abort),
    __MUON_FS_SETUP_SOURCE__: JSON.stringify(fs),
  };
};
