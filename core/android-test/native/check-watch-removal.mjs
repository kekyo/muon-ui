import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
const runtime = new URL('../../android/runtime/src/main/', import.meta.url);
assert.equal(
  existsSync(
    new URL('java/dev/muon/runtime/MuonAndroidFilesystemService.java', runtime)
  ),
  false
);
assert.doesNotMatch(
  readFileSync(new URL('cpp/muon_android_rpc_jni.cpp', runtime), 'utf8'),
  /CreateJavaBinaryArguments/
);
assert.doesNotMatch(
  readFileSync(
    new URL('../../android/renderer/android-api.ts', import.meta.url),
    'utf8'
  ),
  /operation: 'snapshot'/
);
