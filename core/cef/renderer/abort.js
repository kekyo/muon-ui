// muon - A multi-platform framework for building native applications with web technologies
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
