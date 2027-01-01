// muon - Multi-platform GUI application framework that uses CEF as its backend
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

const createAbortReason = (signal) => {
  if ('reason' in signal && signal.reason !== undefined) {
    return signal.reason;
  }
  if (typeof globalThis.DOMException === 'function') {
    return new globalThis.DOMException(
      'The operation was aborted',
      'AbortError'
    );
  }
  const error = new Error('The operation was aborted');
  error.name = 'AbortError';
  return error;
};

const getAbortSignal = (options) => {
  if (options === undefined || options === null) {
    return null;
  }
  if (typeof options !== 'object') {
    throw new TypeError('options must be an object');
  }
  const signal = options.signal;
  if (signal === undefined || signal === null) {
    return null;
  }
  if (
    typeof signal.aborted !== 'boolean' ||
    typeof signal.addEventListener !== 'function' ||
    typeof signal.removeEventListener !== 'function'
  ) {
    throw new TypeError('options.signal must be an AbortSignal');
  }
  return signal;
};

const runAbortable = async (options, nativeCall) => {
  const signal = getAbortSignal(options);
  if (signal === null) {
    return await nativeCall(null);
  }
  if (signal.aborted) {
    throw createAbortReason(signal);
  }

  const nativeCancelRecords = new Map();
  let aborted = false;
  let settled = false;
  let rejectAbort = null;
  const abortPromise = new Promise((_resolve, reject) => {
    rejectAbort = reject;
  });

  const invokeNativeCancel = async (record) => {
    try {
      await record.cancel();
    } catch (_error) {}
  };
  const requestNativeCancel = async (record) => {
    if (record.released) {
      return;
    }
    if (record.cancelPromise === null) {
      record.cancelPromise = invokeNativeCancel(record);
    }
    await record.cancelPromise;
  };
  const releaseNativeCancel = async (record, shouldCancel) => {
    if (record.released) {
      return;
    }
    if (shouldCancel) {
      await requestNativeCancel(record);
    }
    try {
      record.cancel.release();
    } catch (_error) {}
    record.released = true;
    nativeCancelRecords.delete(record.cancel);
  };
  const getNativeCancelRecord = (cancel) => {
    const existing = nativeCancelRecords.get(cancel);
    if (existing !== undefined) {
      return existing;
    }
    const record = {
      cancel,
      cancelPromise: null,
      released: false,
    };
    nativeCancelRecords.set(cancel, record);
    return record;
  };
  const onAbort = async () => {
    if (aborted) {
      return;
    }
    aborted = true;
    rejectAbort(createAbortReason(signal));
    const records = Array.from(nativeCancelRecords.values());
    for (const record of records) {
      await requestNativeCancel(record);
    }
  };
  signal.addEventListener('abort', onAbort, { once: true });

  const abortWatcher = async (cancel) => {
    const record = getNativeCancelRecord(cancel);
    if (settled) {
      await releaseNativeCancel(record, aborted || signal.aborted);
      return;
    }
    if (aborted || signal.aborted) {
      await requestNativeCancel(record);
    }
  };

  const invokeNative = async () => {
    await Promise.resolve();
    if (aborted || signal.aborted) {
      throw createAbortReason(signal);
    }
    return await nativeCall(abortWatcher);
  };
  const nativePromise = invokeNative();
  try {
    return await Promise.race([nativePromise, abortPromise]);
  } finally {
    settled = true;
    signal.removeEventListener('abort', onAbort);
    const shouldCancel = aborted || signal.aborted;
    const records = Array.from(nativeCancelRecords.values());
    for (const record of records) {
      await releaseNativeCancel(record, shouldCancel);
    }
  }
};

const parseNativeJson = async (source) => JSON.parse(await source);

const getOptionsObject = (options) => {
  if (options === undefined || options === null) {
    return {};
  }
  if (typeof options !== 'object') {
    throw new TypeError('options must be an object');
  }
  return options;
};

const validateSafeUint = (value, name) => {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(name + ' must be a non-negative safe integer');
  }
  return value;
};

const normalizeReadOptions = (options) => {
  const source = getOptionsObject(options);
  const target = {};
  if (source.position !== undefined && source.position !== null) {
    target.position = validateSafeUint(source.position, 'options.position');
  }
  if (source.length !== undefined && source.length !== null) {
    target.length = validateSafeUint(source.length, 'options.length');
  }
  return target;
};

const normalizeWriteOptions = (options) => {
  const source = getOptionsObject(options);
  const target = {};
  if (source.position !== undefined && source.position !== null) {
    target.position = validateSafeUint(source.position, 'options.position');
  }
  return target;
};

const normalizeBooleanOptions = (options, keys) => {
  const source = getOptionsObject(options);
  const target = {};
  for (const key of keys) {
    if (source[key] !== undefined && source[key] !== null) {
      if (typeof source[key] !== 'boolean') {
        throw new TypeError('options.' + key + ' must be a boolean');
      }
      target[key] = source[key];
    }
  }
  return target;
};

const normalizeAccessOptions = (options) => {
  const source = getOptionsObject(options);
  const target = {};
  if (source.mode !== undefined && source.mode !== null) {
    if (!Array.isArray(source.mode)) {
      throw new TypeError('options.mode must be an array');
    }
    target.mode = source.mode.map((entry) => {
      if (entry !== 'read' && entry !== 'write' && entry !== 'execute') {
        throw new TypeError(
          'options.mode entries must be read, write, or execute'
        );
      }
      return entry;
    });
  }
  return target;
};

const addTypeMethods = (value) => {
  Object.defineProperties(value, {
    isFile: {
      value: () => value.type === 'file',
    },
    isDirectory: {
      value: () => value.type === 'directory',
    },
    isSymbolicLink: {
      value: () => value.type === 'symlink',
    },
  });
  return value;
};

const parseStats = async (source) =>
  addTypeMethods(await parseNativeJson(source));

const parseDirents = async (source, withFileTypes) => {
  const entries = await parseNativeJson(source);
  return withFileTypes ? entries.map(addTypeMethods) : entries;
};

const emitWatchEvent = (listener, event) => {
  try {
    Promise.resolve(listener(event)).catch(() => undefined);
  } catch (_error) {}
};

const normalizeWatchSnapshot = (snapshot) => {
  snapshot.root = addTypeMethods(snapshot.root);
  snapshot.entries = snapshot.entries
    .map(addTypeMethods)
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return snapshot;
};

const statusKey = (entry) =>
  [entry.type, entry.size, entry.mtimeMs, entry.readonly].join(':');

const emitWatchDiff = (previous, next, listener) => {
  if (statusKey(previous.root) !== statusKey(next.root)) {
    emitWatchEvent(listener, { eventType: 'change', filename: null });
  }
  const previousEntries = new Map(
    previous.entries.map((entry) => [entry.name, entry])
  );
  const nextEntries = new Map(next.entries.map((entry) => [entry.name, entry]));
  for (const [name, entry] of previousEntries) {
    const nextEntry = nextEntries.get(name);
    if (nextEntry === undefined) {
      emitWatchEvent(listener, { eventType: 'rename', filename: name });
    } else if (statusKey(entry) !== statusKey(nextEntry)) {
      emitWatchEvent(listener, { eventType: 'change', filename: name });
    }
  }
  for (const name of nextEntries.keys()) {
    if (!previousEntries.has(name)) {
      emitWatchEvent(listener, { eventType: 'rename', filename: name });
    }
  }
};

const properties = {};
if (isAllowed('readFile')) {
  properties.readFile = {
    enumerable: true,
    configurable: false,
    writable: false,
    value: (path, options) =>
      runAbortable(options, (abortWatcher) => {
        const nativeOptions = normalizeReadOptions(options);
        return namespace.__readFile(
          path,
          JSON.stringify(nativeOptions),
          abortWatcher
        );
      }),
  };
}
if (isAllowed('writeFile')) {
  properties.writeFile = {
    enumerable: true,
    configurable: false,
    writable: false,
    value: (path, data, options) =>
      runAbortable(options, (abortWatcher) => {
        const nativeOptions = normalizeWriteOptions(options);
        return namespace.__writeFile(
          path,
          data,
          JSON.stringify(nativeOptions),
          abortWatcher
        );
      }),
  };
}
if (isAllowed('readTextFile')) {
  properties.readTextFile = {
    enumerable: true,
    configurable: false,
    writable: false,
    value: (path, encoding, options) =>
      runAbortable(options, (abortWatcher) =>
        namespace.__readTextFile(path, encoding, abortWatcher)
      ),
  };
}
if (isAllowed('writeTextFile')) {
  properties.writeTextFile = {
    enumerable: true,
    configurable: false,
    writable: false,
    value: (path, data, encoding, options) =>
      runAbortable(options, (abortWatcher) =>
        namespace.__writeTextFile(path, data, encoding, abortWatcher)
      ),
  };
}
if (isAllowed('getCapabilities')) {
  properties.getCapabilities = {
    enumerable: true,
    value: () => parseNativeJson(namespace.__getCapabilities()),
  };
}
if (isAllowed('getSpace')) {
  properties.getSpace = {
    enumerable: true,
    value: async (directory, options) => {
      const space = await runAbortable(options, (watch) =>
        parseNativeJson(namespace.__getSpace(directory, watch))
      );
      return {
        total: space.total === null ? null : BigInt(space.total),
        available: space.available === null ? null : BigInt(space.available),
      };
    },
  };
}
if (isAllowed('stat')) {
  properties.stat = {
    enumerable: true,
    configurable: false,
    writable: false,
    value: (path, options) =>
      runAbortable(options, (abortWatcher) =>
        parseStats(namespace.__stat(path, abortWatcher))
      ),
  };
}
if (isAllowed('lstat')) {
  properties.lstat = {
    enumerable: true,
    configurable: false,
    writable: false,
    value: (path, options) =>
      runAbortable(options, (abortWatcher) =>
        parseStats(namespace.__lstat(path, abortWatcher))
      ),
  };
}
if (isAllowed('exists')) {
  properties.exists = {
    enumerable: true,
    configurable: false,
    writable: false,
    value: (path, options) =>
      runAbortable(options, (abortWatcher) =>
        namespace.__exists(path, abortWatcher)
      ),
  };
}
if (isAllowed('access')) {
  properties.access = {
    enumerable: true,
    configurable: false,
    writable: false,
    value: (path, options) =>
      runAbortable(options, (abortWatcher) =>
        namespace.__access(
          path,
          JSON.stringify(normalizeAccessOptions(options)),
          abortWatcher
        )
      ),
  };
}
if (isAllowed('readdir')) {
  properties.readdir = {
    enumerable: true,
    configurable: false,
    writable: false,
    value: (path, options) =>
      runAbortable(options, (abortWatcher) => {
        const nativeOptions = normalizeBooleanOptions(options, [
          'withFileTypes',
        ]);
        return parseDirents(
          namespace.__readdir(
            path,
            JSON.stringify(nativeOptions),
            abortWatcher
          ),
          nativeOptions.withFileTypes === true
        );
      }),
  };
}
if (isAllowed('mkdir')) {
  properties.mkdir = {
    enumerable: true,
    configurable: false,
    writable: false,
    value: (path, options) =>
      runAbortable(options, (abortWatcher) =>
        namespace.__mkdir(
          path,
          JSON.stringify(normalizeBooleanOptions(options, ['recursive'])),
          abortWatcher
        )
      ),
  };
}
if (isAllowed('rm')) {
  properties.rm = {
    enumerable: true,
    configurable: false,
    writable: false,
    value: (path, options) =>
      runAbortable(options, (abortWatcher) =>
        namespace.__rm(
          path,
          JSON.stringify(
            normalizeBooleanOptions(options, ['recursive', 'force'])
          ),
          abortWatcher
        )
      ),
  };
}
if (isAllowed('unlink')) {
  properties.unlink = {
    enumerable: true,
    configurable: false,
    writable: false,
    value: (path, options) =>
      runAbortable(options, (abortWatcher) =>
        namespace.__unlink(path, abortWatcher)
      ),
  };
}
if (isAllowed('rmdir')) {
  properties.rmdir = {
    enumerable: true,
    configurable: false,
    writable: false,
    value: (path, options) =>
      runAbortable(options, (abortWatcher) =>
        namespace.__rmdir(path, abortWatcher)
      ),
  };
}
if (isAllowed('rename')) {
  properties.rename = {
    enumerable: true,
    configurable: false,
    writable: false,
    value: (oldPath, newPath, options) =>
      runAbortable(options, (abortWatcher) =>
        namespace.__rename(oldPath, newPath, abortWatcher)
      ),
  };
}
if (isAllowed('copyFile')) {
  properties.copyFile = {
    enumerable: true,
    configurable: false,
    writable: false,
    value: async (source, destination, options) => {
      const observe = options?.onProgress;
      if (observe !== undefined && typeof observe !== 'function') {
        throw new TypeError('onProgress must be a function');
      }
      let active = true;
      const report = observe
        ? (json) => {
            if (!active || options?.signal?.aborted) return;
            const progress = JSON.parse(json);
            observe({
              transferred: BigInt(progress.transferred),
              total: progress.total === null ? null : BigInt(progress.total),
            });
          }
        : null;
      try {
        const final = await runAbortable(options, (abortWatcher) =>
          namespace.__copyFile(
            source,
            destination,
            JSON.stringify(normalizeBooleanOptions(options, ['overwrite'])),
            report,
            abortWatcher
          )
        );
        if (report && final) report(final);
      } finally {
        active = false;
      }
    },
  };
}
if (isAllowed('appendFile')) {
  properties.appendFile = {
    enumerable: true,
    configurable: false,
    writable: false,
    value: (path, data, options) =>
      runAbortable(options, (abortWatcher) =>
        namespace.__appendFile(path, data, abortWatcher)
      ),
  };
}
if (isAllowed('appendTextFile')) {
  properties.appendTextFile = {
    enumerable: true,
    configurable: false,
    writable: false,
    value: (path, data, encoding, options) =>
      runAbortable(options, (abortWatcher) =>
        namespace.__appendTextFile(path, data, encoding, abortWatcher)
      ),
  };
}
if (isAllowed('truncate')) {
  properties.truncate = {
    enumerable: true,
    configurable: false,
    writable: false,
    value: (path, length, options) => {
      let nativeLength = 0;
      let operationOptions = options;
      if (
        length !== undefined &&
        length !== null &&
        typeof length === 'object'
      ) {
        operationOptions = length;
      } else if (length !== undefined && length !== null) {
        nativeLength = validateSafeUint(length, 'length');
      }
      return runAbortable(operationOptions, (abortWatcher) =>
        namespace.__truncate(
          path,
          JSON.stringify({ length: nativeLength }),
          abortWatcher
        )
      );
    },
  };
}
if (isAllowed('realpath')) {
  properties.realpath = {
    enumerable: true,
    configurable: false,
    writable: false,
    value: (path, options) =>
      runAbortable(options, (abortWatcher) =>
        namespace.__realpath(path, abortWatcher)
      ),
  };
}
if (isAllowed('readlink')) {
  properties.readlink = {
    enumerable: true,
    configurable: false,
    writable: false,
    value: (path, options) =>
      runAbortable(options, (abortWatcher) =>
        namespace.__readlink(path, abortWatcher)
      ),
  };
}
if (isAllowed('symlink')) {
  properties.symlink = {
    enumerable: true,
    configurable: false,
    writable: false,
    value: (target, path, type, options) => {
      let linkType = 'file';
      let operationOptions = options;
      if (type !== undefined && type !== null && typeof type === 'object') {
        operationOptions = type;
      } else if (type !== undefined && type !== null) {
        if (type !== 'file' && type !== 'dir' && type !== 'junction') {
          throw new TypeError('type must be file, dir, or junction');
        }
        linkType = type;
      }
      return runAbortable(operationOptions, (abortWatcher) =>
        namespace.__symlink(target, path, linkType, abortWatcher)
      );
    },
  };
}
if (isAllowed('watch')) {
  properties.watch = {
    enumerable: true,
    configurable: false,
    writable: false,
    value: async (path, listener, options) => {
      if (typeof listener !== 'function') {
        throw new TypeError('listener must be a function');
      }
      const signal = getAbortSignal(options);
      if (signal !== null && signal.aborted) {
        throw createAbortReason(signal);
      }
      const runWatchRpc = async (request, operationOptions) =>
        await runAbortable(operationOptions, (abortWatcher) =>
          parseNativeJson(
            namespace.__watchRpc(JSON.stringify(request), 0, abortWatcher)
          )
        );
      const lease = await runWatchRpc({ operation: 'acquire' }, undefined);
      const leaseToken = lease.token;
      let released = false;
      const releaseLease = async () => {
        if (released) {
          return;
        }
        released = true;
        try {
          await runWatchRpc(
            { operation: 'release', token: leaseToken },
            undefined
          );
        } catch (_error) {}
      };
      if (signal !== null && signal.aborted) {
        await releaseLease();
        throw createAbortReason(signal);
      }
      let snapshot;
      try {
        snapshot = normalizeWatchSnapshot(
          await runWatchRpc(
            { operation: 'snapshot', path, token: leaseToken },
            options
          )
        );
      } catch (error) {
        await releaseLease();
        throw error;
      }
      let closed = false;
      let polling = false;
      let pollPromise = null;
      let timer = null;
      let closePromise = null;
      const beginClose = async (waitForPoll) => {
        if (closePromise !== null) {
          await closePromise;
          return;
        }
        const pendingPoll = waitForPoll ? pollPromise : null;
        closePromise = (async () => {
          if (closed) {
            return;
          }
          closed = true;
          if (timer !== null) {
            clearInterval(timer);
            timer = null;
          }
          if (signal !== null) {
            signal.removeEventListener('abort', onAbort);
          }
          if (pendingPoll !== null) {
            try {
              await pendingPoll;
            } catch (_error) {}
          }
          await releaseLease();
        })();
        await closePromise;
      };
      const close = async () => {
        await beginClose(true);
      };
      const onAbort = () => {
        void close();
      };
      const runPoll = async () => {
        try {
          const next = normalizeWatchSnapshot(
            await runWatchRpc(
              { operation: 'snapshot', path, token: leaseToken },
              undefined
            )
          );
          if (closed) {
            return;
          }
          emitWatchDiff(snapshot, next, listener);
          snapshot = next;
        } catch (error) {
          if (closed) {
            return;
          }
          emitWatchEvent(listener, {
            eventType: 'error',
            filename: null,
            message: String(error && error.message ? error.message : error),
          });
          await beginClose(false);
        }
      };
      const poll = async () => {
        if (closed) {
          return;
        }
        if (polling) {
          return;
        }
        polling = true;
        const currentPoll = runPoll();
        pollPromise = currentPoll;
        try {
          await currentPoll;
        } finally {
          if (pollPromise === currentPoll) {
            pollPromise = null;
          }
          polling = false;
        }
      };
      timer = setInterval(() => {
        void poll();
      }, 100);
      if (signal !== null) {
        signal.addEventListener('abort', onAbort, { once: true });
        if (signal.aborted) {
          await close();
          throw createAbortReason(signal);
        }
      }
      return { close };
    },
  };
}
Object.defineProperties(namespace, properties);
