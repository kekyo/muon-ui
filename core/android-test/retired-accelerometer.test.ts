import { expect, it } from 'vitest';
import { getMuonAndroidBuiltinFunctionPaths } from '../android/function-paths.ts';
import { bootstrapMuonAndroid } from '../android/renderer/bootstrap.ts';

it('omits the built-in accelerometer namespace in simple mode', () => {
  const target: Record<string, unknown> = {};
  const dispose = bootstrapMuonAndroid(
    { onmessage: null, postMessage: () => {} },
    {
      version: 1,
      contextId: 1,
      mode: 'simple',
      namespaces: [],
      functions: [],
      builtinFunctions: getMuonAndroidBuiltinFunctionPaths(false),
    },
    target
  );
  expect((target.muon as { android: object }).android).not.toHaveProperty(
    'accelerometer'
  );
  dispose();
});
