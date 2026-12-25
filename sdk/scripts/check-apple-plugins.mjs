// Build the sample plugins and service on Apple runners. Recheck the resulting archives
// on other hosts with --verify, without executing any target code.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import {
  getPluginTarget,
  packagePlugin,
  packageService,
  readPluginArtifact,
  readServiceArtifact,
  renderSdkTemplate,
} from '../dist/index.mjs';

const platform = process.argv[2];
const verify = process.argv[3] === '--verify';
const root = resolve('.build/apple-plugins', platform);
const targets =
  platform === 'macos'
    ? ['macos-arm64', 'macos-amd64']
    : ['ios-arm64', 'ios-simulator-arm64', 'ios-simulator-amd64'];
const run = (command, args, cwd = root) =>
  execFileSync(command, args, { cwd, stdio: 'inherit' });
const input = resolve('examples/apple');
const include = resolve('include');
const samples = [
  ['counter', 'muon.counter.increment'],
  ['echo', 'muon.echo.echo'],
  ['worker', undefined],
  ['notes', undefined],
];

const build = async (dir, name) => {
  const mac = platform === 'macos';
  const definitions = name === 'echo' ? ['-DMUON_SAMPLE_ECHO'] : [];
  const installName =
    '@rpath/' + name + (mac ? '.dylib' : '.framework/' + name);
  const inputs = {};
  const library = join(dir, name + '.xcframework');
  for (const target of targets) {
    const sdk = mac
      ? 'macosx'
      : target.startsWith('ios-simulator-')
        ? 'iphonesimulator'
        : 'iphoneos';
    const output = join(dir, target, name + '.dylib');
    await mkdir(join(dir, target));
    run('xcrun', [
      '--sdk',
      sdk,
      'clang',
      ...getPluginTarget(target).cflags,
      '-std=c99',
      '-Wall',
      '-Wextra',
      '-Wpedantic',
      '-Werror',
      '-fvisibility=hidden',
      '-dynamiclib',
      '-I' + include,
      ...definitions,
      name === 'worker'
        ? resolve('examples/services/native-echo.c')
        : name === 'notes'
          ? resolve('examples/services/native-sqlite.c')
          : join(input, 'plugin.c'),
      '-o',
      output,
      '-Wl,-install_name,' + installName,
    ]);
    inputs[target] = { language: 'c', library: mac ? output : library };
  }
  if (!mac) {
    const frameworks = [];
    for (const simulator of [false, true]) {
      const framework = join(
        dir,
        simulator ? 'simulator' : 'device',
        name + '.framework'
      );
      await mkdir(framework, { recursive: true });
      const members = targets.filter(
        (target) => target.startsWith('ios-simulator-') === simulator
      );
      run('xcrun', [
        'lipo',
        '-create',
        ...members.map((target) => join(dir, target, name + '.dylib')),
        '-output',
        join(framework, name),
      ]);
      await writeFile(
        join(framework, 'Info.plist'),
        await renderSdkTemplate(
          join(input, 'Info.plist.fc'),
          new Map([
            ['name', name],
            ['platform', simulator ? 'iPhoneSimulator' : 'iPhoneOS'],
          ])
        )
      );
      frameworks.push('-framework', framework);
    }
    run('xcodebuild', [
      '-create-xcframework',
      ...frameworks,
      '-output',
      library,
    ]);
  }
  return inputs;
};

await mkdir(root, { recursive: true });
const work = await mkdtemp(join(root, 'check-'));
try {
  const archives = [];
  for (const [name, method] of samples) {
    const packageName = 'muon-sample-' + name;
    const outputDirectory = join(root, name);
    if (!verify) {
      const dir = join(work, name);
      await mkdir(dir);
      const inputs = await build(dir, name);
      const options = { outputDirectory, name, targets: inputs };
      const manifestName = method ? 'muon-plugin.json' : 'muon-service.json';
      const exports = { './muon-plugin.json': './' + manifestName };
      if (method) {
        await packagePlugin({ ...options, functions: [method] });
      } else {
        const manifest = await packageService({ ...options, kind: 'service' });
        await rename(manifest, join(outputDirectory, manifestName));
        exports['./muon-service.json'] = './' + manifestName;
      }
      await writeFile(
        join(outputDirectory, 'package.json'),
        JSON.stringify({
          name: packageName,
          version: '1.0.0',
          exports,
          files: [manifestName, 'native'],
        })
      );
      run(
        'npm',
        ['pack', '--ignore-scripts', '--pack-destination', root],
        outputDirectory
      );
    }
    archives.push(join(root, packageName + '-1.0.0.tgz'));
  }
  const entry = join(work, 'package.json');
  await writeFile(entry, '{"private":true}');
  run(
    'npm',
    [
      'install',
      '--offline',
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
      ...archives,
    ],
    work
  );
  const require = createRequire(entry);
  for (const [name, method] of samples) {
    const manifest = require.resolve(
      'muon-sample-' + name + '/muon-plugin.json'
    );
    if (!method) {
      assert.equal(
        manifest,
        require.resolve('muon-sample-' + name + '/muon-service.json')
      );
      const service = await readServiceArtifact(manifest, targets);
      for (const target of targets) {
        assert.ok(
          service.targets[target].binary.exports.includes(
            'muon_get_service_factory'
          )
        );
      }
      await assert.rejects(
        readPluginArtifact(manifest, targets),
        /artifact kind/
      );
      console.log('Verified service ' + name + ' on ' + targets.join(', '));
      continue;
    }
    const artifact = await readPluginArtifact(manifest, targets);
    for (const target of targets) {
      assert.deepEqual(artifact.targets[target].binary.functions, [method]);
    }
    // The declared callback list must match the list in the signed slice.
    const changed = JSON.parse(await readFile(manifest, 'utf8'));
    changed.functions = ['muon.unlisted.call'];
    await writeFile(manifest, JSON.stringify(changed));
    await assert.rejects(readPluginArtifact(manifest, targets), /catalog/);
    console.log('Verified ' + name + ' on ' + targets.join(', '));
  }
} finally {
  await rm(work, { recursive: true, force: true });
}
