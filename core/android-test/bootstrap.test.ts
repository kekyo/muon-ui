import { describe, expect, it } from 'vitest';
import { bootstrapMuonAndroid } from '../android/renderer/bootstrap.js';
import { muonAndroidBuiltinFunctionPaths } from '../android/renderer/android-api.js';
import type { MuonWebViewJavaScriptBridge } from '../android/renderer/webview-rpc.js';

describe('packaged Android renderer', () => {
  it('dispatches a resource grant to the package that registered the target', async () => {
    const sent: string[] = [];
    const bridge: MuonWebViewJavaScriptBridge = {
      onmessage: null,
      postMessage: (m) => {
        sent.push(String(m));
      },
    };
    const target: Record<PropertyKey, unknown> = {};
    const namespace = 'muon.permissions.attachments';
    const dispose = bootstrapMuonAndroid(
      bridge,
      {
        version: 1,
        contextId: 1,
        mode: 'simple',
        builtinFunctions: [],
        namespaces: [
          { namespace, setupScript: '', allowedFunctions: ['request'] },
        ],
        functions: [
          {
            id: 7,
            namespace,
            capabilityId: 'fixture-cap',
            name: 'request',
            publicName: 'request',
            args: [{ type: 'string' }],
            returnType: { type: 'string' },
          },
        ],
      },
      target
    );
    const api = (
      target.muon as {
        permissions: {
          request(target: { id: string; resourceId: string }): Promise<string>;
        };
      }
    ).permissions;
    expect(Object.keys(api)).toEqual(['request']);
    await expect(
      api.request({ id: 'attachments', resourceId: '' })
    ).rejects.toThrow();
    const reply = api.request({
      id: 'attachments',
      resourceId: 'second-connection',
    });
    const call = JSON.parse(sent[0]!);
    expect(call.capabilityId).toBe('fixture-cap');
    expect(call.functionPath).toBe(namespace + '.request');
    expect(call.arguments).toEqual(['second-connection']);
    bridge.onmessage?.({
      data: JSON.stringify({
        version: 1,
        type: 'result',
        callId: call.callId,
        success: true,
        valueType: 'string',
        value: 'granted',
      }),
    });
    await expect(reply).resolves.toBe('granted');
    dispose();
  });
  it('dispatches a permission request only for the published target', async () => {
    const sent: string[] = [];
    const bridge: MuonWebViewJavaScriptBridge = {
      onmessage: null,
      postMessage: (message) => {
        sent.push(String(message));
      },
    };
    const target: Record<PropertyKey, unknown> = {};
    const dispose = bootstrapMuonAndroid(
      bridge,
      {
        version: 1,
        contextId: 1,
        mode: 'simple',
        namespaces: [],
        functions: [],
        builtinFunctions: ['muon.permissions.mic.request'],
      },
      target
    );
    const muon = target.muon as {
      permissions: { request(target: string): Promise<string> };
    };
    await expect(muon.permissions.request('camera')).rejects.toThrow();
    expect(sent).toHaveLength(0);
    const pending = muon.permissions.request('mic');
    const request = JSON.parse(sent[0]!);
    expect(request.functionPath).toBe('muon.permissions.mic.request');
    bridge.onmessage?.({
      data: JSON.stringify({
        version: 1,
        type: 'result',
        callId: request.callId,
        success: true,
        value: 'granted',
      }),
    });
    await expect(pending).resolves.toBe('granted');
    dispose();
  });
  it.each([
    [
      'muon.browser.getFileDragCapabilities',
      [],
      [],
      {
        send: { state: 'unsupported', reason: 'Use document export' },
        receive: { state: 'unsupported', reason: 'Use document selection' },
      },
    ],
    [
      'muon.android.settings.open',
      ['notifications', { fallback: 'app-details' }],
      ['{"target":"notifications","fallback":"app-details"}'],
      {
        requestedTarget: 'notifications',
        target: 'app-details',
        fallbackUsed: true,
      },
    ],
  ])(
    'converts enabled validate calls with their page capability: %s',
    async (path, args, wire, expected) => {
      const sent: string[] = [];
      const bridge: MuonWebViewJavaScriptBridge = {
        onmessage: null,
        postMessage: (message) => {
          sent.push(String(message));
        },
      };
      const target: Record<PropertyKey, unknown> = {};
      const dispose = bootstrapMuonAndroid(
        bridge,
        {
          version: 1,
          contextId: 1,
          mode: 'validate',
          namespaces: [],
          functions: [],
          builtinFunctions: [path],
        },
        target
      );
      const call = target.__muon_plugin_call as (
        id: string,
        path: string,
        args: unknown[]
      ) => Promise<unknown>;
      const pending = call('generated-settings', path, args);
      const request = JSON.parse(sent[0]!);
      expect(request.capabilityId).toBe('generated-settings');
      expect(request.arguments).toEqual(wire);
      bridge.onmessage?.({
        data: JSON.stringify({
          version: 1,
          type: 'result',
          callId: request.callId,
          success: true,
          value: JSON.stringify(expected),
        }),
      });
      await expect(pending).resolves.toEqual(expected);
      expect(target.muon).toBeUndefined();
      dispose();
    }
  );
  it('publishes only permitted leaves of the nested Android namespace', async () => {
    const sent: string[] = [];
    const bridge: MuonWebViewJavaScriptBridge = {
      onmessage: null,
      postMessage: (message) => {
        sent.push(String(message));
      },
    };
    const target: Record<PropertyKey, unknown> = {};
    const dispose = bootstrapMuonAndroid(
      bridge,
      {
        version: 1,
        contextId: 1,
        mode: 'simple',
        namespaces: [],
        functions: [],
        builtinFunctions: ['muon.android.systemBars.configure'],
      },
      target
    );
    const api = target.muon as {
      android: { systemBars: { configure(options: unknown): Promise<void> } };
    };
    expect(Object.keys(api)).toEqual(['android']);
    expect(Object.keys(api.android)).toEqual(['systemBars']);
    expect(Object.keys(api.android.systemBars)).toEqual(['configure']);
    const pending = api.android.systemBars.configure({
      navigationBar: { visible: false },
    });
    const request = JSON.parse(sent[0]!);
    expect(request.capabilityId).toBe('system-bars-capability');
    expect(request.functionPath).toBe('muon.android.systemBars.configure');
    expect(request.arguments).toEqual(['{"navigationBar":{"visible":false}}']);
    bridge.onmessage?.({
      data: JSON.stringify({
        version: 1,
        type: 'result',
        callId: request.callId,
        success: true,
        value: null,
      }),
    });
    await expect(pending).resolves.toBeUndefined();
    dispose();
  });

  it('routes nested validate functions with their generated capability and JSON conversion', async () => {
    const sent: string[] = [];
    const bridge: MuonWebViewJavaScriptBridge = {
      onmessage: null,
      postMessage: (message) => {
        sent.push(String(message));
      },
    };
    const target: Record<PropertyKey, unknown> = {};
    const dispose = bootstrapMuonAndroid(
      bridge,
      {
        version: 1,
        contextId: 1,
        mode: 'validate',
        namespaces: [],
        functions: [],
        builtinFunctions: ['muon.android.systemBars.getState'],
      },
      target
    );
    const call = target.__muon_plugin_call as (
      id: string,
      path: string,
      args: unknown[]
    ) => Promise<unknown>;
    const result = call(
      'generated-bars',
      'muon.android.systemBars.getState',
      []
    );
    const request = JSON.parse(sent[0]!);
    expect(request.capabilityId).toBe('generated-bars');
    const state = {
      requested: { statusBar: { visible: false } },
      actual: { statusBar: { visible: true } },
    };
    bridge.onmessage?.({
      data: JSON.stringify({
        version: 1,
        type: 'result',
        callId: request.callId,
        success: true,
        value: JSON.stringify(state),
      }),
    });
    await expect(result).resolves.toEqual(state);
    expect(target.muon).toBeUndefined();
    dispose();
  });

  it('adapts public validate calls while preserving their capability id', async () => {
    const sent: string[] = [];
    const bridge: MuonWebViewJavaScriptBridge = {
      onmessage: null,
      postMessage: (message) => {
        sent.push(String(message));
      },
    };
    const target: Record<PropertyKey, unknown> = {};
    const dispose = bootstrapMuonAndroid(
      bridge,
      {
        version: 1,
        contextId: 1,
        mode: 'validate',
        namespaces: [],
        functions: [],
        builtinFunctions: ['muon.environments.getConfigValues'],
      },
      target
    );
    expect(target.muon).toBeUndefined();
    const call = target.__muon_plugin_call as (
      id: string,
      path: string,
      args: unknown[]
    ) => Promise<unknown>;
    const result = call(
      'cap-generated',
      'muon.environments.getConfigValues',
      []
    );
    const request = JSON.parse(sent[0]!);
    expect(request.capabilityId).toBe('cap-generated');
    bridge.onmessage?.({
      data: JSON.stringify({
        version: 1,
        type: 'result',
        callId: request.callId,
        success: true,
        value: '{"channel":"android"}',
      }),
    });
    await expect(result).resolves.toEqual({ channel: 'android' });
    dispose();
  });
  it('publishes the basic API before app code and completes calls without QuickJS', async () => {
    const sent: string[] = [];
    const bridge: MuonWebViewJavaScriptBridge = {
      onmessage: null,
      postMessage: (value) => {
        sent.push(String(value));
      },
    };
    const target: Record<PropertyKey, unknown> = {};
    const dispose = bootstrapMuonAndroid(
      bridge,
      {
        version: 1,
        contextId: 1,
        mode: 'simple',
        builtinFunctions: muonAndroidBuiltinFunctionPaths,
        namespaces: [],
        functions: [],
      },
      target
    );
    const api = target.muon as {
      activation: { getPendingEvents(): Promise<unknown> };
      app: { getState(): Promise<unknown> };
      environments: { getConfigValues(): Promise<unknown> };
      share: { send(options: { text: string }): Promise<unknown> };
    };
    expect(Object.keys(api).sort()).toEqual([
      'activation',
      'android',
      'app',
      'browser',
      'documents',
      'environments',
      'fs',
      'notifications',
      'services',
      'share',
      'sqlite',
    ]);
    expect(api.activation.getPendingEvents).toBeTypeOf('function');
    expect(api.app.getState).toBeTypeOf('function');
    expect(api.share.send).toBeTypeOf('function');
    const result = api.environments.getConfigValues();
    const call = JSON.parse(sent[0]!);
    expect(call.functionPath).toBe('muon.environments.getConfigValues');
    bridge.onmessage?.({
      data: JSON.stringify({
        version: 1,
        type: 'result',
        callId: call.callId,
        success: true,
        value: '{"channel":"consumer"}',
      }),
    });
    await expect(result).resolves.toEqual({ channel: 'consumer' });
    dispose();
    expect(target.muon).toBeUndefined();
  });
  it('exposes only the configured built-in functions', () => {
    const target: Record<PropertyKey, unknown> = {};
    const dispose = bootstrapMuonAndroid(
      { onmessage: null, postMessage: () => {} },
      {
        version: 1,
        contextId: 1,
        mode: 'simple',
        namespaces: [],
        functions: [],
        builtinFunctions: ['muon.environments.getConfigValues'],
      },
      target
    );
    expect(Object.keys(target.muon as object)).toEqual(['environments']);
    expect(
      Object.keys((target.muon as { environments: object }).environments)
    ).toEqual(['getConfigValues']);
    dispose();
  });
});
