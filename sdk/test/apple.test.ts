import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';
import {
  getPluginTarget,
  inspectPluginBinary,
  packagePlugin,
  readPluginArtifact,
  validatePluginLibraryDependencies,
} from '../src/index.ts';

it('accepts the Apple plugin catalog declaration in a portable C99 build', async () => {
  await promisify(execFile)('cc', [
    '-std=c99',
    '-Wall',
    '-Wextra',
    '-Wpedantic',
    '-Werror',
    '-fsyntax-only',
    '-Iinclude',
    'examples/apple/plugin.c',
  ]);
});

// A small, non-executable loader fixture. The Apple runner repeats these
// assertions with linked dylibs and xcodebuild-created XCFrameworks.
const thin = (platform: number, cpu = 0x100000c): Buffer => {
  const data = Buffer.alloc(512);
  const words = (offset: number, ...values: number[]): void => {
    values.forEach((value, index) =>
      data.writeUInt32LE(value, offset + index * 4)
    );
  };
  words(0, 0xfeedfacf, cpu, 0, 6, 4, 168);
  words(32, 0x32, 24, platform, (platform === 1 ? 12 : 15) << 16);
  words(56, 0xd, 64, 24);
  data.write(
    platform === 1 ? '@rpath/demo.dylib' : '@rpath/demo.framework/demo',
    80
  );
  words(120, 0xc, 56, 24);
  data.write('/usr/lib/libSystem.B.dylib', 144);
  words(176, 2, 24, 208, 1, 224, 32);
  words(208, 1, 0x10f);
  data.write('_muon_init_plugin', 225);
  return data;
};

it('distinguishes Apple CPUs, simulator and device, and deployment versions', () => {
  expect(getPluginTarget('macos-amd64').extension).toBe('.dylib');
  const device = thin(2);
  expect(inspectPluginBinary(device, 'ios-arm64').exports).toEqual([
    'muon_init_plugin',
  ]);
  expect(() => inspectPluginBinary(device, 'ios-simulator-arm64')).toThrow(
    /platform/
  );
  expect(() => inspectPluginBinary(thin(7), 'ios-arm64')).toThrow(/platform/);
  expect(() => inspectPluginBinary(device, 'macos-arm64')).toThrow(/platform/);
  expect(() => inspectPluginBinary(device, 'ios-simulator-amd64')).toThrow(
    /CPU/
  );
  device.writeUInt32LE(16 << 16, 44);
  expect(() => inspectPluginBinary(device, 'ios-arm64')).toThrow(/minimum/);
  expect(inspectPluginBinary(thin(1, 0x1000007), 'macos-amd64').soname).toBe(
    '@rpath/demo.dylib'
  );
});

it('checks the requested slice of universal libraries and rejects out-of-range offsets', () => {
  const header = Buffer.alloc(48);
  [0xcafebabe, 2, 0x1000007, 3, 48, 512, 0, 0x100000c, 0, 560, 512, 0].forEach(
    (value, i) => header.writeUInt32BE(value, 4 * i)
  );
  const data = Buffer.concat([header, thin(7, 0x1000007), thin(7)]);
  for (const target of [
    'ios-simulator-arm64',
    'ios-simulator-amd64',
  ] as const) {
    expect(inspectPluginBinary(data, target).exports).toContain(
      'muon_init_plugin'
    );
  }
  data.writeUInt32BE(0xffffffff, 36);
  expect(() => inspectPluginBinary(data, 'ios-simulator-arm64')).toThrow(
    /slice/
  );
  const bad = thin(1);
  bad.writeUInt32LE(0, 36);
  expect(() => inspectPluginBinary(bad, 'macos-arm64')).toThrow(/command/);
});

it('requires packaged @rpath dependencies and refuses development paths', () => {
  const info = inspectPluginBinary(thin(1), 'macos-arm64');
  const check = (needed: string[], runpath: string[] = []): void =>
    validatePluginLibraryDependencies(
      [{ path: 'demo.dylib', info: { ...info, needed, runpath } }],
      'macos-arm64'
    );
  check([
    ...info.needed,
    '@rpath/libcardio.dylib',
    '/System/Library/Frameworks/AppKit.framework/AppKit',
  ]);
  expect(() => check(['@rpath/missing.dylib'])).toThrow(/unpackaged/);
  expect(() => check(['/opt/homebrew/lib/test.dylib'])).toThrow(/dependency/);
  expect(() => check(['/usr/lib/../../tmp/test.dylib'])).toThrow(/dependency/);
  expect(() => check([], ['/Users/dev/lib'])).toThrow(/search path/);
});

it('selects and verifies the XCFramework member for the requested destination', async () => {
  const root = await mkdtemp(join(tmpdir(), 'muon-apple-test-'));
  try {
    const library = join(root, 'demo.xcframework');
    for (const [member, platform] of [
      ['ios-arm64', 2],
      ['ios-arm64-simulator', 7],
    ] as const) {
      const dir = join(library, member, 'demo.framework');
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, 'demo'), thin(platform));
      await writeFile(join(dir, 'Info.plist'), '<plist/>');
    }
    await writeFile(join(library, 'Info.plist'), '<plist/>');
    const path = await packagePlugin({
      name: 'demo',
      functions: ['muon.demo.run'],
      outputDirectory: join(root, 'out'),
      targets: {
        'ios-arm64': { library, language: 'c' },
        'ios-simulator-arm64': { library, language: 'c' },
      },
    });
    const member = (await readPluginArtifact(path, ['ios-simulator-arm64']))
      .targets['ios-simulator-arm64']!;
    expect(member.library).toContain('ios-arm64-simulator/demo.framework/demo');
    const plist = join(dirname(member.library), 'Info.plist');
    const original = await readFile(plist);
    await writeFile(plist, 'tampered');
    await expect(
      readPluginArtifact(path, ['ios-simulator-arm64'])
    ).rejects.toThrow(/SHA-256/);
    await writeFile(plist, original);
    await writeFile(member.library, thin(2));
    await expect(
      readPluginArtifact(path, ['ios-simulator-arm64'])
    ).rejects.toThrow(/SHA-256/);
    const bad = thin(1);
    bad.writeUInt8(0x01, 212);
    const dylib = join(root, 'demo.dylib');
    await writeFile(dylib, bad);
    await expect(
      packagePlugin({
        name: 'demo',
        functions: ['muon.demo.run'],
        outputDirectory: join(root, 'invalid'),
        targets: { 'macos-arm64': { library: dylib, language: 'c' } },
      })
    ).rejects.toThrow(/must export muon_init_plugin/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it('requires Xcode for custom iOS builds without requiring Linux pkg-config inputs', async () => {
  const { diagnosePluginToolchain } = await import('../src/index.ts');
  const report = await diagnosePluginToolchain({
    target: 'ios-arm64',
    buildSystem: 'custom',
    language: 'c',
    environment: { PATH: '' },
  });
  expect(report.issues.map((issue) => issue.id)).toContain('xcrun');
  expect(report.issues.some((issue) => issue.id.includes('pkgconfig'))).toBe(
    false
  );
  expect(
    report.issues.some((issue) => issue.install.includes('apt install'))
  ).toBe(false);
});
