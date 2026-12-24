// Verify SDK distribution inputs without running target binaries or compilers.
import { access, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import {
  getSdkDirectory,
  getPluginTarget,
  inspectPluginBinary,
  muonPluginRuntimeTargets,
  muonPluginCardioHeaderSha256,
} from '../dist/index.mjs';

const sdk = getSdkDirectory();
const targets = process.argv.slice(2);
const selected = targets.length ? targets : muonPluginRuntimeTargets;
for (const path of [
  'dist/index.mjs',
  'dist/index.cjs',
  'dist/artifact.mjs',
  'dist/artifact.cjs',
  'dist/services.mjs',
  'dist/services.cjs',
  'dist/cli.mjs',
  'dist/types/index.d.ts',
  'dist/types/services.d.ts',
  'dist/types/service-connection.d.ts',
  'dist/types/service-runtime.d.ts',
  'dist/types/service-globals.d.ts',
  'dist/types/service-binding.d.ts',
  'dist/types/service-interface.d.ts',
  'dist/types/service-values.d.ts',
  'include/muon_plugin_api.h',
  'include/muon_service_api.h',
  'include/muon_service_lifecycle_types.h',
  'include/muon_service_io.h',
  'include/muon_service_io_cpp.h',
  'include/muon_service_value.h',
  'include/cardio.h',
  'make/plugin.mk',
  'templates/service.fc',
  'cmake/MuonPluginConfig.cmake',
  'src/runtime-profile.json',
  'LICENSE',
  'licenses/cardio.txt',
])
  await access(join(sdk, path));
const hash = createHash('sha256')
  .update(await readFile(join(sdk, 'include/cardio.h')))
  .digest('hex');
if (hash !== muonPluginCardioHeaderSha256)
  throw new Error('Packaged cardio header does not match the runtime profile.');
for (const target of selected) {
  const descriptor = getPluginTarget(target);
  const root = join(sdk, 'native', target);
  const metadata = JSON.parse(
    await readFile(join(root, 'target.json'), 'utf8')
  );
  if (JSON.stringify(metadata) !== JSON.stringify(descriptor))
    throw new Error('Stale SDK target metadata: ' + target);
  for (const name of ['muon-plugin', 'muon-plugin-cardio'])
    await access(join(root, 'lib/pkgconfig', name + '.pc'));
  await access(join(root, 'lib', descriptor.cardioLinkLibrary));
  inspectPluginBinary(
    await readFile(join(root, 'lib', descriptor.cardioLibrary)),
    target
  );
}
console.log('Verified SDK distribution: ' + selected.join(', '));
