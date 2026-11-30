import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const root =
  process.argv[2] ?? 'core/android/runtime/src/main/java/dev/muon/runtime';
assert.doesNotMatch(
  readFileSync(root + '/MuonRpcBridge.java', 'utf8'),
  /completeBinary\(/
);
assert.doesNotMatch(
  readFileSync(root + '/MuonAndroidFilesystemService.java', 'utf8'),
  /case "muon.fs.(readFile|writeFile)"/
);
