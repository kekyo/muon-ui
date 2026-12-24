import { execFile } from 'node:child_process';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { runScriptOnceToText } from 'funcity';
import {
  packagePlugin,
  packageService,
  readPluginArtifact,
  readServiceArtifact,
  type PackagePluginTargetInput,
} from './artifact.js';
import { getSdkDirectory, renderSdkTemplate } from './native.js';
import {
  diagnosePluginToolchain,
  formatPluginToolchainReport,
  type PluginToolchainOptions,
} from './prerequisites.js';
import {
  getPluginTarget,
  muonPluginAndroidApi,
  muonPluginRuntimeTargets,
  type MuonPluginTarget,
} from './targets.js';

/** One explicit custom build command, executed without a shell. */
export interface PluginBuildCommand {
  /** Executable path or name. */ readonly command: string;
  /** Arguments; funcity variables source, build, output, sdk and target are available. */ readonly args: readonly string[];
}
/** Source-owned authoring configuration. */
export interface PluginBuildConfig {
  /** Artifact role; omission means a page plugin. */ readonly kind?: 'plugin';
  /** Plugin-specific target development dependencies checked before building. */ readonly packages?: PluginToolchainOptions['packages'];
  /** Configuration revision. */ readonly schemaVersion: 1;
  /** Plugin registration name. */ readonly name: string;
  /** C99 or C++20; defaults to C++20. */ readonly language?: 'c' | 'c++';
  /** Uses shared cardio; defaults to true for C++. */ readonly cardio?: boolean;
  /** Minimum Android API used to compile and package every Android target. */ readonly androidApi?: number;
  /** Complete public function catalog. */ readonly functions: readonly string[];
  /** Targets supported by this source project. */ readonly targets: readonly MuonPluginTarget[];
  /** Source files for the standard Make build, relative to the configuration. */ readonly sources?: readonly string[];
  /** Build system and any explicit custom commands. */ readonly build?: {
    /** Defaults to Make. */ readonly system: 'make' | 'cmake' | 'custom';
    /** Build project directory, relative to this configuration. */ readonly directory?: string;
    /** Explicit custom build commands. */ readonly commands?: readonly PluginBuildCommand[];
    /** Additional executables checked before building. */ readonly tools?: readonly string[];
    /** Additional Make or CMake configuration arguments. */ readonly args?: readonly string[];
  };
  /** Header files relative to this configuration. */ readonly headers?: readonly string[];
  /** Type declarations relative to this configuration. */ readonly types?: readonly string[];
  /** License notices relative to this configuration. */ readonly licenses?: readonly string[];
  /** Ordinary shared libraries to copy; paths may use funcity build variables. */ readonly dependencies?: Partial<
    Record<MuonPluginTarget, readonly string[]>
  >;
  /** Development-only libraries to copy; paths may use funcity build variables. */ readonly linkLibraries?: Partial<
    Record<MuonPluginTarget, readonly string[]>
  >;
  /** Explicit packaged basenames of Android dependencies with no ELF DT_SONAME, by target. */
  readonly androidDependenciesWithoutSoname?: Partial<
    Record<MuonPluginTarget, readonly string[]>
  >;
}
/** Source configuration for an independent native service factory. */
export interface ServiceBuildConfig extends Omit<
  PluginBuildConfig,
  'kind' | 'functions'
> {
  /** Factory artifact name, independent of configured logical service IDs. */ readonly name: string;
  /** Required discriminator for service source projects. */ readonly kind: 'service';
  /** Service factories have no page plugin function catalog. */ readonly functions?: never;
}
/** Inputs to generate a minimal independent source project. */
export interface CreatePluginProjectOptions {
  /** Empty destination directory. */ readonly directory: string;
  /** Plugin registration name. */ readonly name: string;
  /** Defaults to C++20 with cardio. */ readonly language?: 'c' | 'c++';
  /** Standard Make or an independent CMake project. */ readonly buildSystem?:
    'make' | 'cmake';
}
/** Source destination, factory name, language and build system for a service. */
export interface CreateServiceProjectOptions extends Omit<
  CreatePluginProjectOptions,
  'name'
> {
  /** Factory artifact name, independent of configured logical service IDs. */ readonly name: string;
}

/**
 * Creates a runnable C or C++ plugin project with public type declarations.
 * @param options - Source directory, registration name, language and build system.
 * @returns Resolves when all source files have been written.
 */
export const createPluginProject = async (
  options: CreatePluginProjectOptions
): Promise<void> => await createProject(options, 'plugin');

/**
 * Creates a C99 or C++20 service factory with independent instance ownership.
 * @param options - Source directory, artifact name, language and build system.
 * @returns Resolves when the source and build configuration have been written.
 */
export const createServiceProject = async (
  options: CreateServiceProjectOptions
): Promise<void> => await createProject(options, 'service');

const createProject = async (
  options: CreatePluginProjectOptions,
  kind: 'plugin' | 'service'
): Promise<void> => {
  if (
    !/^[A-Za-z_][A-Za-z0-9_]*$/.test(options.name) ||
    options.name === 'internal'
  )
    throw new Error('Invalid plugin name.');
  await mkdir(options.directory, { recursive: true });
  if ((await readdir(options.directory)).length)
    throw new Error('Plugin project directory must be empty.');
  const language = options.language ?? 'c++';
  const build = options.buildSystem ?? 'make';
  const extension = language === 'c' ? 'c' : 'cpp';
  const sourceFile = `${kind}.${extension}`;
  const variables = new Map<string, unknown>([
    ['name', options.name],
    ['language', language],
    ['sourceFile', sourceFile],
    ['cmakeLanguage', language === 'c' ? 'C' : 'CXX'],
    ['cmakeTarget', language === 'c' ? 'Plugin' : 'Cardio'],
    ['components', language === 'c' ? '' : 'COMPONENTS Cardio'],
  ]);
  for (const file of [
    sourceFile,
    build === 'make' ? 'Makefile' : 'CMakeLists.txt',
    ...(kind === 'plugin' ? ['index.d.ts'] : []),
  ])
    await writeFile(
      join(options.directory, file),
      await renderSdkTemplate(
        join(
          getSdkDirectory(),
          'templates',
          kind === 'service' && file === sourceFile
            ? 'service.fc'
            : file + '.fc'
        ),
        variables
      )
    );
  const config: PluginBuildConfig | ServiceBuildConfig = {
    schemaVersion: 1,
    name: options.name,
    language,
    ...(kind === 'service'
      ? { kind: 'service' as const }
      : { functions: [`muon.${options.name}.increment`] }),
    targets: muonPluginRuntimeTargets,
    sources: [sourceFile],
    build: { system: build },
    ...(kind === 'plugin' ? { types: ['index.d.ts'] } : {}),
  };
  await writeFile(
    join(options.directory, 'muon-plugin.build.json'),
    JSON.stringify(config, null, 2) + '\n'
  );
  await writeFile(join(options.directory, '.gitignore'), '.muon-plugin/\n');
};

/** Selected source project and output environment. */
export interface BuildPluginOptions extends Omit<
  PluginToolchainOptions,
  'language' | 'cardio' | 'buildSystem' | 'tools' | 'androidApi'
> {
  /** Explicit source configuration file. */ readonly configPath: string;
  /** Artifact output directory, defaults to .muon-plugin next to the config. */ readonly outputDirectory?: string;
}
/** Source configuration and explicit target/toolchain for a native service. */
export type BuildServiceOptions = BuildPluginOptions;

/**
 * Builds one explicitly selected target and packages its final outputs.
 * @param options - Source config and toolchain selection.
 * @returns Absolute common artifact manifest path.
 * @remarks Set outputDirectory when referencing a vendor or installed package's
 * configuration. Application integration always supplies an application-owned output.
 */
export const buildPlugin = async (
  options: BuildPluginOptions
): Promise<string> => await buildArtifact(options, 'plugin');

/**
 * Builds and packages one target of a native service factory project.
 * @param options - Service source configuration and explicit toolchain selection.
 * @returns Absolute muon-plugin.json path with kind service.
 * @remarks Existing targets are retained only when the factory identity matches.
 */
export const buildService = async (
  options: BuildServiceOptions
): Promise<string> => await buildArtifact(options, 'service');

const buildArtifact = async (
  options: BuildPluginOptions,
  kind: 'plugin' | 'service'
): Promise<string> => {
  const configPath = resolve(options.configPath);
  const source = dirname(configPath);
  const config = JSON.parse(await readFile(configPath, 'utf8')) as
    PluginBuildConfig | ServiceBuildConfig;
  if ((config.kind === undefined ? 'plugin' : config.kind) !== kind)
    throw new Error(`Expected ${kind} build configuration kind: ${configPath}`);
  if (kind === 'service' && 'functions' in config)
    throw new Error('Service build configurations must not contain functions.');
  if (
    config.schemaVersion !== 1 ||
    !Array.isArray(config.targets) ||
    (kind === 'plugin' && !Array.isArray(config.functions)) ||
    !/^[A-Za-z_][A-Za-z0-9_]*$/.test(config.name)
  )
    throw new Error(`Invalid plugin build configuration: ${configPath}`);
  if (!config.targets.includes(options.target))
    throw new Error(
      `Plugin ${config.name} does not support ${options.target}.`
    );
  const language = config.language ?? 'c++';
  if (language !== 'c' && language !== 'c++')
    throw new Error('Plugin language must be c or c++.');
  const cardio = config.cardio ?? language === 'c++';
  const system = config.build?.system ?? 'make';
  if (!['make', 'cmake', 'custom'].includes(system))
    throw new Error(`Unsupported plugin build system: ${system}`);
  const target = getPluginTarget(options.target);
  if (target.os === 'ios' && system !== 'custom')
    throw new Error(
      'iOS source builds require a custom build that produces a dynamic XCFramework.'
    );
  const workingDirectory = resolve(source, config.build?.directory ?? '.');
  const androidApi =
    config.androidApi === undefined ? muonPluginAndroidApi : config.androidApi;
  const report = await diagnosePluginToolchain({
    ...options,
    androidApi,
    language,
    cardio,
    buildSystem: system,
    ...(config.packages === undefined ? {} : { packages: config.packages }),
    tools: [
      ...(config.build?.tools ?? []),
      ...(config.build?.commands?.map((item) => item.command) ?? []),
    ].map((tool) =>
      tool.includes('/') ? resolve(workingDirectory, tool) : tool
    ),
  });
  if (!report.ready) throw new Error(formatPluginToolchainReport(report));
  const outputDirectory = resolve(
    options.outputDirectory ?? join(source, '.muon-plugin')
  );
  const build = join(outputDirectory, '.build', options.target);
  const filename =
    target.os === 'ios'
      ? config.name + '.xcframework'
      : (target.os === 'android' ? 'lib' : '') + config.name + target.extension;
  const output = join(build, filename);
  const sdk = options.sdkDirectory ?? getSdkDirectory();
  await mkdir(build, { recursive: true });
  const variables = new Map<string, unknown>([
    ['source', source],
    ['build', build],
    ['output', output],
    ['sdk', sdk],
    ['target', options.target],
  ]);
  const render = async (value: string): Promise<string> => {
    const rendered = await runScriptOnceToText(value, {
      sourceId: configPath,
      variables,
    });
    if (rendered === undefined)
      throw new Error(`Invalid build argument: ${value}`);
    return rendered;
  };
  const environment: NodeJS.ProcessEnv = {
    ...report.environment,
    MUON_SOURCE: source,
    MUON_BUILD: build,
    MUON_OUTPUT: output,
  };
  const execute = async (
    command: string,
    args: readonly string[]
  ): Promise<void> => {
    try {
      await promisify(execFile)(command, [...args], {
        cwd: workingDirectory,
        env: environment,
        maxBuffer: 16 * 1024 * 1024,
      });
    } catch (error) {
      const failure = error as Error & { stdout?: string; stderr?: string };
      throw new Error(
        `Plugin ${config.name} (${options.target}): ${failure.message}\n${failure.stdout ?? ''}\n${failure.stderr ?? ''}`
      );
    }
  };
  const args: string[] = [];
  for (const value of config.build?.args ?? []) args.push(await render(value));
  if (system === 'make') {
    const sources = config.sources ?? [];
    if (!sources.length)
      throw new Error('Standard Make build requires sources.');
    if (
      [...sources.map((path) => resolve(source, path)), sdk, output].some(
        (path) => /[^A-Za-z0-9_./+-]/.test(path)
      )
    )
      throw new Error(
        'Standard Make paths support letters, digits, _, ., /, + and -; use CMake or a custom build for other paths.'
      );
    await execute('make', [
      '-f',
      join(sdk, 'make/plugin.mk'),
      `SOURCES=${sources.map((path) => resolve(source, path)).join(' ')}`,
      `OUTPUT=${output}`,
      `LANGUAGE=${language}`,
      `CARDIO=${cardio ? 1 : 0}`,
      ...args,
    ]);
  } else if (system === 'cmake') {
    const platform: string[] = [];
    if (target.os === 'android') {
      const ndk = resolve(dirname(environment.CC!), '../../../../..');
      platform.push(
        `-DCMAKE_TOOLCHAIN_FILE=${join(ndk, 'build/cmake/android.toolchain.cmake')}`,
        `-DANDROID_ABI=${options.target.slice(8)}`,
        `-DANDROID_PLATFORM=${androidApi}`,
        '-DANDROID_STL=c++_shared'
      );
    } else {
      platform.push(
        `-DCMAKE_C_COMPILER=${environment.CC}`,
        `-DCMAKE_CXX_COMPILER=${environment.CXX}`
      );
      if (target.os === 'windows') platform.push('-DCMAKE_SYSTEM_NAME=Windows');
      if (options.sysroot) platform.push(`-DCMAKE_SYSROOT=${options.sysroot}`);
    }
    await execute('cmake', [
      '-S',
      workingDirectory,
      '-B',
      join(build, 'cmake'),
      `-DMuonPlugin_DIR=${join(sdk, 'cmake')}`,
      `-DMUON_PLUGIN_TARGET=${options.target}`,
      `-DMUON_PLUGIN_OUTPUT_DIRECTORY=${build}`,
      `-DMUON_PLUGIN_OUTPUT_NAME=${basename(filename, target.extension)}`,
      '-DCMAKE_BUILD_TYPE=Release',
      ...platform,
      ...args,
    ]);
    await execute('cmake', ['--build', join(build, 'cmake')]);
  } else {
    if (!config.build?.commands?.length)
      throw new Error('Custom plugin builds require explicit commands.');
    for (const command of config.build.commands) {
      const values: string[] = [];
      for (const value of command.args) values.push(await render(value));
      await execute(command.command, values);
    }
  }
  const resources = (paths: readonly string[] | undefined): string[] =>
    (paths ?? []).map((path) => resolve(source, path));
  const renderedPaths = async (
    paths: readonly string[] | undefined
  ): Promise<string[]> => {
    const result: string[] = [];
    for (const path of paths ?? [])
      result.push(resolve(source, await render(path)));
    return result;
  };
  const inputs: Partial<Record<MuonPluginTarget, PackagePluginTargetInput>> =
    {};
  const manifestPath = join(outputDirectory, 'muon-plugin.json');
  // Preserve independently built targets when assembling a multi-target package.
  try {
    const previous = JSON.parse(await readFile(manifestPath, 'utf8'));
    const artifact = await (
      kind === 'service' ? readServiceArtifact : readPluginArtifact
    )(manifestPath, Object.keys(previous.targets) as MuonPluginTarget[]);
    if (
      artifact.manifest.name !== config.name ||
      (Object.keys(artifact.targets).some(
        (target) => target !== options.target
      ) &&
        JSON.stringify(artifact.manifest.functions) !==
          JSON.stringify(config.functions))
    )
      throw new Error(
        'Existing plugin output has a different name or catalog; select a fresh output directory.'
      );
    for (const [key, entry] of Object.entries(artifact.targets)) {
      const metadata = artifact.manifest.targets[key as MuonPluginTarget]!;
      // Repackage the original XCFramework, not an individual selected slice.
      const input = (path: string) =>
        key.startsWith('ios-') ? dirname(dirname(dirname(path))) : path;
      inputs[key as MuonPluginTarget] = {
        library: input(entry.library),
        dependencies: entry.dependencies.map(input),
        androidDependenciesWithoutSoname: metadata.dependencies
          .filter((file) => file.androidSoname === 'absent')
          .map((file) => basename(file.path)),
        linkLibraries: metadata.linkLibraries.map((file) =>
          join(outputDirectory, file.path)
        ),
        language: metadata.runtime.cpp ? 'c++' : 'c',
        cardio: metadata.runtime.cardio,
        ...(metadata.runtime.androidApi === undefined
          ? {}
          : { androidApi: metadata.runtime.androidApi }),
      };
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  inputs[options.target] = {
    library: output,
    ...(target.os === 'android' ? { androidApi } : {}),
    dependencies: await renderedPaths(config.dependencies?.[options.target]),
    androidDependenciesWithoutSoname:
      config.androidDependenciesWithoutSoname?.[options.target] ?? [],
    linkLibraries: await renderedPaths(config.linkLibraries?.[options.target]),
    language,
    cardio,
  };
  const packaged = {
    outputDirectory,
    name: config.name,
    headers: resources(config.headers),
    types: resources(config.types),
    licenses: resources(config.licenses),
    targets: inputs,
  };
  return config.kind === 'service'
    ? await packageService({ ...packaged, kind: 'service' })
    : await packagePlugin({ ...packaged, functions: config.functions });
};
