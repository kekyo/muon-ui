// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { describe, expect, it, vi } from 'vitest';

import {
  createMuonAndroidSimpleApi,
  expandMuonAndroidFunctionAllows,
  muonAndroidBuiltinFunctionPaths,
} from '../android/renderer/android-api.js';
import type { MuonWebViewRpcClient } from '../android/renderer/webview-rpc.js';

const expectedFunctionPaths = [
  'muon.share.getCapabilities',
  'muon.share.send',
  'muon.activation.getCapabilities',
  'muon.activation.getPendingEvents',
  'muon.activation.watchEvents',
  'muon.activation.acknowledgeEvent',
  'muon.activation.read',
  'muon.activation.copyTo',
  'muon.activation.release',
  'muon.app.getCapabilities',
  'muon.app.getState',
  'muon.app.watchState',
  'muon.browser.reload',
  'muon.browser.toggleFullscreen',
  'muon.browser.enterFullscreen',
  'muon.browser.exitFullscreen',
  'muon.browser.zoomIn',
  'muon.browser.zoomOut',
  'muon.browser.resetZoom',
  'muon.browser.close',
  'muon.browser.getFileDragCapabilities',
  'muon.environments.getVariables',
  'muon.environments.getConfigValues',
  'muon.environments.getProcessId',
  'muon.environments.getRuntimeInfo',
  'muon.fs.readFile',
  'muon.fs.writeFile',
  'muon.fs.readTextFile',
  'muon.fs.writeTextFile',
  'muon.fs.stat',
  'muon.fs.lstat',
  'muon.fs.exists',
  'muon.fs.access',
  'muon.fs.readdir',
  'muon.fs.mkdir',
  'muon.fs.rm',
  'muon.fs.unlink',
  'muon.fs.rmdir',
  'muon.fs.rename',
  'muon.fs.getCapabilities',
  'muon.fs.getSpace',
  'muon.fs.copyFile',
  'muon.fs.appendFile',
  'muon.fs.appendTextFile',
  'muon.fs.truncate',
  'muon.fs.realpath',
  'muon.fs.readlink',
  'muon.fs.symlink',
  'muon.fs.watch',
  'muon.documents.getCapabilities',
  'muon.documents.open',
  'muon.documents.openMultiple',
  'muon.documents.openDirectory',
  'muon.documents.importFile',
  'muon.documents.exportFile',
  'muon.documents.read',
  'muon.documents.write',
  'muon.documents.copyTo',
  'muon.documents.copyFrom',
  'muon.documents.list',
  'muon.documents.release',
  'muon.android.systemBars.configure',
  'muon.android.systemBars.getState',
  'muon.android.systemBars.getInsets',
  'muon.android.systemBars.watchInsets',
  'muon.android.settings.isAvailable',
  'muon.android.settings.open',
  'muon.android.notifications.getCapabilities',
  'muon.android.notifications.ensureChannel',
  'muon.android.notifications.getChannel',
  'muon.notifications.post',
  'muon.notifications.cancel',
  'muon.notifications.getStatus',
  'muon.notifications.getCapabilities',
  'muon.notifications.getPendingEvents',
  'muon.notifications.watchEvents',
  'muon.notifications.acknowledgeEvent',
  'muon.services.acquire',
  'muon.services.release',
  'muon.services.getState',
  'muon.services.setAutostart',
  'muon.services.requestHttpOrigin',
  'muon.services.getApprovedHttpOrigins',
  'muon.services.revokeHttpOrigin',
  'muon.services.watchState',
  'muon.services.rpc',
  'muon.sqlite.open',
] as const;

describe('muon Android API metadata', () => {
  it('contains exactly the APIs implemented for Android', () => {
    expect(muonAndroidBuiltinFunctionPaths).toEqual(expectedFunctionPaths);
  });

  it('expands wildcard allows without exposing unsupported desktop APIs', () => {
    expect(
      expandMuonAndroidFunctionAllows([
        'muon.browser.*',
        'muon.environments.getProcessId',
      ])
    ).toEqual([
      'muon.browser.reload',
      'muon.browser.toggleFullscreen',
      'muon.browser.enterFullscreen',
      'muon.browser.exitFullscreen',
      'muon.browser.zoomIn',
      'muon.browser.zoomOut',
      'muon.browser.resetZoom',
      'muon.browser.close',
      'muon.browser.getFileDragCapabilities',
      'muon.environments.getProcessId',
    ]);
    expect(() =>
      expandMuonAndroidFunctionAllows(['muon.browser.hardReload'])
    ).toThrow(
      'Muon function is unavailable for Android: muon.browser.hardReload'
    );
  });

  it('creates only supported simple-mode functions', async () => {
    const call = vi.fn<MuonWebViewRpcClient['call']>().mockResolvedValue(null);
    const client: MuonWebViewRpcClient = {
      call,
      dispose: () => {},
      getPendingCallCount: () => 0,
    };
    const api = createMuonAndroidSimpleApi(client, {
      'muon.browser': 'browser-capability',
      'muon.environments': 'environment-capability',
      'muon.fs': 'fs-capability',
      'muon.services': 'services-capability',
      'muon.sqlite': 'sqlite-capability',
      'muon.android.systemBars': 'system-bars-capability',
      'muon.android.settings': 'settings-capability',
      'muon.android.notifications': 'android-notifications-capability',
      'muon.notifications': 'notifications-capability',
    });

    expect(Object.keys(api)).toEqual([
      'share',
      'activation',
      'app',
      'browser',
      'environments',
      'fs',
      'documents',
      'services',
      'sqlite',
      'notifications',
      'android',
    ]);
    expect(Object.keys(api.browser)).toEqual([
      'reload',
      'toggleFullscreen',
      'enterFullscreen',
      'exitFullscreen',
      'zoomIn',
      'zoomOut',
      'resetZoom',
      'close',
      'getFileDragCapabilities',
    ]);
    expect(Reflect.has(api.browser, 'hardReload')).toBe(false);
    expect(Reflect.has(api, 'launcher')).toBe(false);
    expect(Reflect.has(api, 'executor')).toBe(false);
    expect(Object.keys(api.fs)).toEqual(
      expectedFunctionPaths
        .filter((path) => path.startsWith('muon.fs.'))
        .map((path) => path.slice('muon.fs.'.length))
    );
    expect(Reflect.has(api.fs, 'dialogs')).toBe(false);

    call.mockResolvedValueOnce(
      '{"files":false,"urls":true,"launch":"supported"}'
    );
    await expect(api.activation.getCapabilities()).resolves.toMatchObject({
      openFiles: { state: 'unsupported' },
      openUrl: { state: 'supported', reason: null },
      launch: { state: 'supported' },
      whileRunning: { state: 'supported' },
      persistence: { state: 'unsupported' },
    });
    expect(call).toHaveBeenCalledWith(
      'activation-capability',
      'muon.activation.getCapabilities',
      [{}]
    );
    call.mockResolvedValueOnce(
      '{"files":false,"urls":false,"launch":"unsupported"}'
    );
    await expect(api.activation.getCapabilities()).resolves.toMatchObject({
      launch: { state: 'unsupported' },
      whileRunning: { state: 'unsupported' },
    });

    await expect(api.browser.reload()).resolves.toBeUndefined();
    expect(call).toHaveBeenCalledWith(
      'browser-capability',
      'muon.browser.reload',
      []
    );

    call.mockResolvedValueOnce('{"channel":"android"}');
    await expect(api.environments.getConfigValues()).resolves.toEqual({
      channel: 'android',
    });
    expect(call).toHaveBeenLastCalledWith(
      'environment-capability',
      'muon.environments.getConfigValues',
      []
    );
  });

  it('preserves filesystem values while separating cancellation options', async () => {
    const binaryResult = new Uint8Array([4, 5, 6]).buffer;
    const call = vi
      .fn<MuonWebViewRpcClient['call']>()
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(binaryResult)
      .mockResolvedValueOnce(
        '{"type":"file","size":3,"mtimeMs":10,"readonly":false}'
      );
    const client: MuonWebViewRpcClient = {
      call,
      dispose: () => {},
      getPendingCallCount: () => 0,
    };
    const api = createMuonAndroidSimpleApi(client, {
      'muon.browser': 'browser-capability',
      'muon.environments': 'environment-capability',
      'muon.fs': 'fs-capability',
      'muon.services': 'services-capability',
      'muon.sqlite': 'sqlite-capability',
      'muon.android.systemBars': 'system-bars-capability',
      'muon.android.settings': 'settings-capability',
      'muon.android.notifications': 'android-notifications-capability',
      'muon.notifications': 'notifications-capability',
    });
    const controller = new AbortController();
    const source = new Uint8Array([1, 2, 3]);

    await expect(
      api.fs.writeFile('/data/value.bin', source, {
        position: 4,
        signal: controller.signal,
      })
    ).resolves.toBeUndefined();
    expect(call).toHaveBeenLastCalledWith(
      'fs-capability',
      'muon.fs.writeFile',
      ['/data/value.bin', source, { position: 4 }],
      { signal: controller.signal }
    );

    await expect(
      api.fs.readFile('/data/value.bin', {
        position: 1,
        length: 2,
        signal: controller.signal,
      })
    ).resolves.toBe(binaryResult);
    expect(call).toHaveBeenLastCalledWith(
      'fs-capability',
      'muon.fs.readFile',
      ['/data/value.bin', { position: 1, length: 2 }],
      { signal: controller.signal }
    );

    const stats = await api.fs.stat('/data/value.bin');
    expect(stats).toMatchObject({
      type: 'file',
      size: 3,
      mtimeMs: 10,
      readonly: false,
    });
    expect(stats.isFile()).toBe(true);
    expect(stats.isDirectory()).toBe(false);
    expect(stats.isSymbolicLink()).toBe(false);
    call.mockResolvedValueOnce('{"total":"9007199254740993","available":"0"}');
    expect(await api.fs.getSpace('/data')).toEqual({
      total: 9007199254740993n,
      available: 0n,
    });
  });

  it('rejects Android-inapplicable symbolic link types before RPC', async () => {
    const call = vi.fn<MuonWebViewRpcClient['call']>();
    const client: MuonWebViewRpcClient = {
      call,
      dispose: () => {},
      getPendingCallCount: () => 0,
    };
    const api = createMuonAndroidSimpleApi(client, {
      'muon.browser': 'browser-capability',
      'muon.environments': 'environment-capability',
      'muon.fs': 'fs-capability',
      'muon.services': 'services-capability',
      'muon.sqlite': 'sqlite-capability',
      'muon.android.systemBars': 'system-bars-capability',
      'muon.android.settings': 'settings-capability',
      'muon.android.notifications': 'android-notifications-capability',
      'muon.notifications': 'notifications-capability',
    });

    await expect(
      api.fs.symlink('target', '/data/link', 'junction')
    ).rejects.toThrow('junction symbolic links are unavailable on Android');
    expect(call).not.toHaveBeenCalled();
  });

  it('releases an aborted filesystem watch while its initial scan is still queued', async () => {
    const controller = new AbortController();
    let markQueued!: () => void;
    const queued = new Promise<void>((resolve) => {
      markQueued = resolve;
    });
    let resume!: () => void;
    let released = false;
    const client: MuonWebViewRpcClient = {
      call: async (_capability, _path, args, options) => {
        const request = args[0] as Record<string, unknown>;
        if (request.path) {
          markQueued();
          await new Promise<void>((resolve, reject) => {
            resume = resolve;
            options?.signal?.addEventListener('abort', () =>
              reject(
                new DOMException('The operation was aborted', 'AbortError')
              )
            );
          });
        }
        if (request.operation === 'acquire') return '{"token":"watch-slot"}';
        if (request.operation === 'release') released = true;
        return '{}';
      },
      dispose: () => {},
      getPendingCallCount: () => 0,
    };
    const api = createMuonAndroidSimpleApi(client, {
      'muon.browser': '',
      'muon.environments': '',
      'muon.fs': 'fs-capability',
      'muon.services': '',
      'muon.sqlite': '',
      'muon.android.systemBars': '',
      'muon.android.settings': '',
      'muon.android.notifications': '',
      'muon.notifications': '',
    });
    let failure: unknown;
    const watch = async () => {
      try {
        await api.fs.watch('/data', () => {}, { signal: controller.signal });
      } catch (error) {
        failure = error;
      }
    };
    const settled = watch();
    try {
      await queued;
      controller.abort();
      // Let all RPC continuations run while the file executor is still occupied.
      await new Promise<void>((resolve) => setImmediate(resolve));
      expect(failure).toBe(controller.signal.reason);
      expect(released).toBe(true);
    } finally {
      resume();
      await settled;
    }
  });

  it('waits for filesystem events without idle traffic and closes inside a listener', async () => {
    vi.useFakeTimers();
    try {
      let deliver!: (batch: string) => void;
      const waiting = new Promise<string>((resolve) => {
        deliver = resolve;
      });
      const operations: unknown[] = [];
      const call = vi.fn<MuonWebViewRpcClient['call']>(
        async (_capabilityId, functionPath, arguments_) => {
          expect(functionPath).toBe('muon.fs.watch');
          const request = arguments_[0] as Readonly<Record<string, unknown>>;
          operations.push(request.operation);
          if (request.operation === 'acquire') {
            return '{"token":"watch-token"}';
          }
          expect(request.token).toBe('watch-token');
          if (request.operation === 'start') {
            expect(request.path).toBe('/data');
            return '{}';
          }
          if (request.operation === 'next') return await waiting;
          if (request.operation === 'release') return '{"released":true}';
          throw new Error('Unexpected filesystem watch operation');
        }
      );
      const client: MuonWebViewRpcClient = {
        call,
        dispose: () => {},
        getPendingCallCount: () => 0,
      };
      const api = createMuonAndroidSimpleApi(client, {
        'muon.browser': 'browser-capability',
        'muon.environments': 'environment-capability',
        'muon.fs': 'fs-capability',
        'muon.services': 'services-capability',
        'muon.sqlite': 'sqlite-capability',
        'muon.android.systemBars': 'system-bars-capability',
        'muon.android.settings': 'settings-capability',
        'muon.android.notifications': 'android-notifications-capability',
        'muon.notifications': 'notifications-capability',
      });
      let finished!: () => void;
      const delivered = new Promise<void>((resolve) => {
        finished = resolve;
      });
      const observed: Array<string | null> = [];
      const watcher = await api.fs.watch('/data', async (event) => {
        observed.push(event.filename);
        if (event.filename === 'throws') throw new Error('listener failed');
        await watcher.close();
        finished();
      });
      await vi.advanceTimersByTimeAsync(1000);
      expect(operations).toEqual(['acquire', 'start', 'next']);
      deliver(
        JSON.stringify({
          events: [
            { eventType: 'change', filename: 'throws' },
            { eventType: 'rename', filename: 'value.txt' },
            { eventType: 'change', filename: 'after-close' },
          ],
        })
      );
      await delivered;
      await watcher.close();
      expect(observed).toEqual(['throws', 'value.txt']);
      expect(operations).toEqual(['acquire', 'start', 'next', 'release']);
    } finally {
      vi.useRealTimers();
    }
  });
});
