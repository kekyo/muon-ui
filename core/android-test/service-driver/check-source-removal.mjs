import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const runtime = new URL('../../android/runtime/src/main/', import.meta.url);
assert.equal(
  existsSync(new URL('java/dev/muon/runtime/MuonServiceSource.java', runtime)),
  false
);
assert.doesNotMatch(
  readFileSync(new URL('cpp/muon_android_services_jni.cpp', runtime), 'utf8'),
  /nativeForegroundReady\([^)]*jstring source/s
);
