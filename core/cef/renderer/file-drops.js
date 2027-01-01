// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

// Use the actual File from the trusted drop. A path captured on dragenter
// would also be available after a canceled drag or a different same-name drop.
const handledFileDrops = new WeakSet();
const watchMuonFileDrops = async (authorize, listener, options) => {
  if (typeof listener !== 'function')
    throw new TypeError('Expected a drop listener');
  await authorize();
  const fs = options?.fs ?? globalThis.muon?.fs;
  const active = new Set();
  const reference = (file) => {
    const record = { file };
    active.add(record);
    const ensureLive = () => {
      if (!record.file) throw new Error('Document was released');
      return record.file;
    };
    const release = async () => {
      active.delete(record);
      record.file = undefined;
    };
    return Object.freeze({
      name: file.name,
      mimeType: file.type || null,
      size: BigInt(file.size),
      directory: false,
      readable: true,
      writable: false,
      release,
      [Symbol.asyncDispose ?? Symbol.for('Symbol.asyncDispose')]: release,
      read: async ({ signal } = {}) => {
        const source = ensureLive();
        signal?.throwIfAborted();
        if (source.size > 67108864)
          throw new RangeError('Use copyTo for large files');
        const bytes = new Uint8Array(await source.arrayBuffer());
        signal?.throwIfAborted();
        ensureLive();
        return bytes;
      },
      write: async () => {
        throw new Error('Dropped documents are read-only');
      },
      list: async () => {
        throw new Error('Expected a directory');
      },
      copyTo: async (destination, { signal, overwrite, onProgress } = {}) => {
        const source = ensureLive();
        if (!fs?.writeFile || !fs?.copyFile || !fs?.unlink)
          throw new Error(
            'File copy requires filesystem writeFile, copyFile and unlink'
          );
        if (
          typeof destination !== 'string' ||
          !destination ||
          destination.includes('\0')
        )
          throw new TypeError('Expected a destination path');
        signal?.throwIfAborted();
        const suffix = crypto.getRandomValues(new Uint32Array(4)).join('-');
        const temporary = destination + '.muon-drop-' + suffix;
        let created = false;
        try {
          let offset = 0;
          do {
            signal?.throwIfAborted();
            ensureLive();
            const chunk = await source
              .slice(offset, offset + 1048576)
              .arrayBuffer();
            if (chunk.byteLength === 0 && offset < source.size)
              throw new Error('Incomplete drop');
            await fs.writeFile(temporary, chunk, { position: offset, signal });
            created = true;
            offset += chunk.byteLength;
            if (offset < source.size)
              onProgress?.({
                transferred: BigInt(offset),
                total: BigInt(source.size),
              });
          } while (offset < source.size);
          await fs.copyFile(temporary, destination, { overwrite, signal });
          onProgress?.({ transferred: BigInt(offset), total: BigInt(offset) });
        } finally {
          if (created) await fs.unlink(temporary);
        }
      },
    });
  };
  const accepts = (event) =>
    event.isTrusted &&
    (!event.defaultPrevented || handledFileDrops.has(event)) &&
    !event
      .composedPath()
      .some(
        (item) => item instanceof HTMLInputElement && item.type === 'file'
      ) &&
    event.dataTransfer?.types.includes('Files');
  const over = (event) => {
    if (!accepts(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  };
  const drop = (event) => {
    if (!accepts(event) || !event.dataTransfer.files.length) return;
    handledFileDrops.add(event);
    event.preventDefault();
    const documents = Array.from(event.dataTransfer.files, reference);
    listener({ documents, x: event.clientX, y: event.clientY });
  };
  const close = async () => {
    globalThis.removeEventListener('dragover', over);
    globalThis.removeEventListener('drop', drop);
  };
  globalThis.addEventListener('dragover', over);
  globalThis.addEventListener('drop', drop);
  globalThis.addEventListener(
    'pagehide',
    () => {
      void close();
      for (const record of active) record.file = undefined;
      active.clear();
    },
    { once: true }
  );
  return Object.freeze({
    close,
    [Symbol.asyncDispose ?? Symbol.for('Symbol.asyncDispose')]: close,
  });
};
