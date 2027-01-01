// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { execFile } from "node:child_process";
import {
  access,
  chmod,
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

import * as ts from "typescript";
import { afterEach, describe, expect, it } from "vitest";

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);
const tscPath = require.resolve("typescript/bin/tsc");
const cleanupDirectories: string[] = [];

interface NpmPackEntry {
  files: {
    path: string;
  }[];
}

interface PublicDeclarationDefaultValueTarget {
  filePath: string;
  parentName: string;
  memberName: string;
}

interface PublicDeclarationCallableDefaultValueTarget {
  filePath: string;
  callableName: string;
}

const publicDeclarationDefaultValueTargets: PublicDeclarationDefaultValueTarget[] =
  [
    {
      filePath: "muon.d.ts",
      parentName: "MuonLauncherSettings",
      memberName: "cefVersionPolicy",
    },
    {
      filePath: "muon.d.ts",
      parentName: "MuonLauncherSettings",
      memberName: "cefExactVersion",
    },
    {
      filePath: "muon.d.ts",
      parentName: "MuonLauncherSettings",
      memberName: "catalogRefreshIntervalSeconds",
    },
    {
      filePath: "muon.d.ts",
      parentName: "MuonLauncherSettingsPatch",
      memberName: "cefVersionPolicy",
    },
    {
      filePath: "muon.d.ts",
      parentName: "MuonLauncherSettingsPatch",
      memberName: "cefExactVersion",
    },
    {
      filePath: "muon.d.ts",
      parentName: "MuonLauncherSettingsPatch",
      memberName: "catalogRefreshIntervalSeconds",
    },
    {
      filePath: "muon.d.ts",
      parentName: "MuonFsOperationOptions",
      memberName: "signal",
    },
    {
      filePath: "muon.d.ts",
      parentName: "MuonFsReadFileOptions",
      memberName: "position",
    },
    {
      filePath: "muon.d.ts",
      parentName: "MuonFsReadFileOptions",
      memberName: "length",
    },
    {
      filePath: "muon.d.ts",
      parentName: "MuonFsWriteFileOptions",
      memberName: "position",
    },
    {
      filePath: "muon.d.ts",
      parentName: "MuonFsAccessOptions",
      memberName: "mode",
    },
    {
      filePath: "muon.d.ts",
      parentName: "MuonFsReadDirectoryOptions",
      memberName: "withFileTypes",
    },
    {
      filePath: "muon.d.ts",
      parentName: "MuonFsMakeDirectoryOptions",
      memberName: "recursive",
    },
    {
      filePath: "muon.d.ts",
      parentName: "MuonFsRemoveOptions",
      memberName: "recursive",
    },
    {
      filePath: "muon.d.ts",
      parentName: "MuonFsRemoveOptions",
      memberName: "force",
    },
    {
      filePath: "muon.d.ts",
      parentName: "MuonFsCopyFileOptions",
      memberName: "overwrite",
    },
    {
      filePath: "muon.d.ts",
      parentName: "MuonFsGtkDialogOptions",
      memberName: "localOnly",
    },
    {
      filePath: "muon.d.ts",
      parentName: "MuonFsGtkDialogOptions",
      memberName: "createFolders",
    },
    {
      filePath: "muon.d.ts",
      parentName: "MuonFsGtkDialogOptions",
      memberName: "mimeTypes",
    },
    {
      filePath: "muon.d.ts",
      parentName: "MuonFsWin32DialogOptions",
      memberName: "forceFilesystem",
    },
    {
      filePath: "muon.d.ts",
      parentName: "MuonFsWin32DialogOptions",
      memberName: "noDereferenceLinks",
    },
    {
      filePath: "muon.d.ts",
      parentName: "MuonFsWin32DialogOptions",
      memberName: "dontAddToRecent",
    },
    {
      filePath: "muon.d.ts",
      parentName: "MuonFsWin32DialogOptions",
      memberName: "noValidate",
    },
    {
      filePath: "muon.d.ts",
      parentName: "MuonFsWin32DialogOptions",
      memberName: "strictFileTypes",
    },
    {
      filePath: "muon.d.ts",
      parentName: "MuonFsWin32DialogOptions",
      memberName: "pathMustExist",
    },
    {
      filePath: "muon.d.ts",
      parentName: "MuonFsWin32DialogOptions",
      memberName: "fileMustExist",
    },
    {
      filePath: "muon.d.ts",
      parentName: "MuonFsDialogOptions",
      memberName: "title",
    },
    {
      filePath: "muon.d.ts",
      parentName: "MuonFsDialogOptions",
      memberName: "defaultPath",
    },
    {
      filePath: "muon.d.ts",
      parentName: "MuonFsDialogOptions",
      memberName: "buttonLabel",
    },
    {
      filePath: "muon.d.ts",
      parentName: "MuonFsDialogOptions",
      memberName: "modal",
    },
    {
      filePath: "muon.d.ts",
      parentName: "MuonFsDialogOptions",
      memberName: "showHidden",
    },
    {
      filePath: "muon.d.ts",
      parentName: "MuonFsDialogOptions",
      memberName: "filters",
    },
    {
      filePath: "muon.d.ts",
      parentName: "MuonFsDialogOptions",
      memberName: "gtk",
    },
    {
      filePath: "muon.d.ts",
      parentName: "MuonFsDialogOptions",
      memberName: "win32",
    },
    {
      filePath: "muon.d.ts",
      parentName: "MuonFsSaveDialogOptions",
      memberName: "defaultName",
    },
    {
      filePath: "muon.d.ts",
      parentName: "MuonFsSaveDialogOptions",
      memberName: "confirmOverwrite",
    },
    {
      filePath: "muon.d.ts",
      parentName: "MuonExecutorSpawnOptions",
      memberName: "args",
    },
    {
      filePath: "muon.d.ts",
      parentName: "MuonExecutorSpawnOptions",
      memberName: "cwd",
    },
    {
      filePath: "muon.d.ts",
      parentName: "MuonExecutorSpawnOptions",
      memberName: "env",
    },
    {
      filePath: "muon.d.ts",
      parentName: "MuonExecutorSpawnOptions",
      memberName: "daemon",
    },
    {
      filePath: "vite.d.ts",
      parentName: "MuonViteBuildOptions",
      memberName: "targets",
    },
    {
      filePath: "vite.d.ts",
      parentName: "MuonViteBuildOptions",
      memberName: "allTargets",
    },
    {
      filePath: "vite.d.ts",
      parentName: "MuonViteBuildOptions",
      memberName: "appName",
    },
    {
      filePath: "vite.d.ts",
      parentName: "MuonViteBuildOptions",
      memberName: "appId",
    },
    {
      filePath: "vite.d.ts",
      parentName: "MuonViteBuildOptions",
      memberName: "outputRoot",
    },
    {
      filePath: "vite.d.ts",
      parentName: "MuonViteBuildOptions",
      memberName: "configPath",
    },
    {
      filePath: "vite.d.ts",
      parentName: "MuonViteBuildOptions",
      memberName: "iconPath",
    },
    {
      filePath: "vite.d.ts",
      parentName: "MuonViteBuildOptions",
      memberName: "windowsResource",
    },
    {
      filePath: "vite.d.ts",
      parentName: "MuonViteBuildOptions",
      memberName: "windowsCodeSigning",
    },
    {
      filePath: "vite.d.ts",
      parentName: "MuonViteBuildOptions",
      memberName: "linuxDesktop",
    },
    {
      filePath: "vite.d.ts",
      parentName: "MuonViteBuildOptions",
      memberName: "packageDirectory",
    },
    {
      filePath: "vite.d.ts",
      parentName: "MuonViteBuildOptions",
      memberName: "assetSalt",
    },
    {
      filePath: "vite.d.ts",
      parentName: "MuonVitePluginOptions",
      memberName: "muonPath",
    },
    {
      filePath: "vite.d.ts",
      parentName: "MuonVitePluginOptions",
      memberName: "cefPath",
    },
    {
      filePath: "vite.d.ts",
      parentName: "MuonVitePluginOptions",
      memberName: "stagePath",
    },
    {
      filePath: "vite.d.ts",
      parentName: "MuonVitePluginOptions",
      memberName: "open",
    },
    {
      filePath: "vite.d.ts",
      parentName: "MuonVitePluginOptions",
      memberName: "enableDebugger",
    },
    {
      filePath: "vite.d.ts",
      parentName: "MuonVitePluginOptions",
      memberName: "exitWithServer",
    },
    {
      filePath: "vite.d.ts",
      parentName: "MuonVitePluginOptions",
      memberName: "allowInsecureLocalhost",
    },
    {
      filePath: "vite.d.ts",
      parentName: "MuonVitePluginOptions",
      memberName: "dev",
    },
    {
      filePath: "vite.d.ts",
      parentName: "MuonVitePluginOptions",
      memberName: "build",
    },
  ];

const publicDeclarationCallableDefaultValueTargets: PublicDeclarationCallableDefaultValueTarget[] =
  [
    {
      filePath: "vite.d.ts",
      callableName: "muon",
    },
  ];

const readDeclarationSourceFile = async (
  filePath: string,
): Promise<ts.SourceFile> => {
  const declarationPath = resolve(filePath);
  const source = await readFile(declarationPath, "utf8");
  return ts.createSourceFile(
    declarationPath,
    source,
    ts.ScriptTarget.Latest,
    true,
  );
};

const getMemberName = (member: ts.TypeElement): string | undefined =>
  member.name === undefined ? undefined : member.name.getText();

const hasDefaultValueTag = (node: ts.Node): boolean =>
  ts.getJSDocTags(node).some((tag) => tag.tagName.getText() === "defaultValue");

const hasDefaultValueTagOnNodeOrParents = (node: ts.Node): boolean => {
  let current: ts.Node | undefined = node;
  while (current !== undefined) {
    if (hasDefaultValueTag(current)) {
      return true;
    }
    current = current.parent;
  }
  return false;
};

const findInterfaceMember = (
  sourceFile: ts.SourceFile,
  parentName: string,
  memberName: string,
): ts.TypeElement | undefined => {
  let found: ts.TypeElement | undefined = undefined;
  const visit = (node: ts.Node): void => {
    if (found !== undefined) {
      return;
    }
    if (ts.isInterfaceDeclaration(node) && node.name.text === parentName) {
      found = node.members.find(
        (member) => getMemberName(member) === memberName,
      );
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return found;
};

const findCallableDeclaration = (
  sourceFile: ts.SourceFile,
  callableName: string,
): ts.Node | undefined => {
  let found: ts.Node | undefined = undefined;
  const visit = (node: ts.Node): void => {
    if (found !== undefined) {
      return;
    }
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === callableName
    ) {
      found = node;
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return found;
};

const createConsumerProject = async (): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), "muon-consumer-"));
  cleanupDirectories.push(root);
  await mkdir(join(root, "node_modules"), { recursive: true });
  await symlink(resolve("."), join(root, "node_modules", "muon-ui"), "dir");
  await writeFile(
    join(root, "package.json"),
    `${JSON.stringify({ name: "muon-consumer", type: "module" }, null, 2)}\n`,
  );
  return root;
};

const runTypeScriptConsumer = async (
  source: string,
  types: readonly string[] = [],
): Promise<void> => {
  const root = await createConsumerProject();
  await mkdir(join(root, "src"), { recursive: true });
  await writeFile(join(root, "src", "main.ts"), source);
  await writeFile(
    join(root, "tsconfig.json"),
    `${JSON.stringify(
      {
        compilerOptions: {
          target: "ES2022",
          module: "ESNext",
          moduleResolution: "Bundler",
          lib: ["ES2022", "DOM"],
          types,
          strict: true,
          noEmit: true,
        },
        include: ["src/**/*.ts"],
      },
      null,
      2,
    )}\n`,
  );
  await execFileAsync(
    process.execPath,
    [tscPath, "--project", "tsconfig.json"],
    {
      cwd: root,
    },
  );
};

const runJavaScriptConsumer = async (
  source: string,
  extension: "cjs" | "mjs",
): Promise<void> => {
  const root = await createConsumerProject();
  const scriptPath = join(root, `main.${extension}`);
  await writeFile(scriptPath, source);
  await execFileAsync(process.execPath, [scriptPath], { cwd: root });
};

const exists = async (path: string): Promise<boolean> => {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
};

const getDryRunPackageFiles = async (): Promise<string[]> => {
  const { stdout } = await execFileAsync(
    "npm",
    ["pack", "--dry-run", "--ignore-scripts", "--json"],
    {
      cwd: resolve("."),
      encoding: "utf8",
    },
  );
  const [pack] = Object.values(JSON.parse(stdout)) as [NpmPackEntry];
  return pack.files.map((file) => file.path).sort();
};

const writeExecutableScript = async (
  path: string,
  source: string,
): Promise<void> => {
  await writeFile(path, source);
  await chmod(path, 0o755);
};

const createFakePackageBuildRoot = async (): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), "muon-package-build-"));
  cleanupDirectories.push(root);
  await copyFile(
    resolve("..", "build_package.sh"),
    join(root, "build_package.sh"),
  );
  await mkdir(join(root, "deps", "tra-ffic", "include"), { recursive: true });
  await mkdir(join(root, "deps", "cardio", "include"), { recursive: true });
  await mkdir(join(root, "deps", "engraver", "libengraver", "include"), {
    recursive: true,
  });
  await mkdir(join(root, "builder"), { recursive: true });
  await mkdir(join(root, "core/cef"), { recursive: true });
  await mkdir(join(root, "core/common"), { recursive: true });
  await writeFile(
    join(root, "core/common", "prepare-sqlite-source.mjs"),
    "process.exit(0);\n",
  );
  await mkdir(join(root, "ui", "scripts"), { recursive: true });
  await writeFile(join(root, "deps", "tra-ffic", "include", "tra_ffic.h"), "");
  await writeFile(join(root, "deps", "cardio", "include", "cardio.h"), "");
  await writeFile(
    join(root, "deps", "engraver", "libengraver", "include", "engraver.h"),
    "",
  );
  await writeFile(
    join(root, "builder", "package.json"),
    `${JSON.stringify({ version: "0.0.0" }, null, 2)}\n`,
  );
  await writeFile(
    join(root, "core/cef", "package.json"),
    `${JSON.stringify({ version: "0.0.0" }, null, 2)}\n`,
  );
  await writeFile(
    join(root, "ui", "package.json"),
    `${JSON.stringify({ version: "1.2.3" }, null, 2)}\n`,
  );
  await writeFile(
    join(root, "ui", "scripts", "stage-muon-builder.mjs"),
    "process.exit(0);\n",
  );
  await writeFile(
    join(root, "ui", "scripts", "stage-android-runtime.mjs"),
    "process.exit(0);\n",
  );
  await mkdir(join(root, "sdk", "scripts"), { recursive: true });
  for (const name of ["stage-package", "verify-package"]) {
    await writeFile(
      join(root, "sdk", "scripts", name + ".mjs"),
      'import { appendFileSync } from "node:fs";\nappendFileSync("sdk-stages.log", JSON.stringify({ script: process.argv[1].split("/").pop(), targets: process.argv.slice(2) }) + "\\n");\n',
    );
  }
  for (const dependency of ["yyjson", "llhttp", "wslay", "miniz"]) {
    await writeExecutableScript(
      join(root, "core/cef", `build_${dependency}.sh`),
      "#!/usr/bin/env bash\nset -euo pipefail\n",
    );
  }
  return root;
};

afterEach(async () => {
  for (const directory of cleanupDirectories.splice(0)) {
    await rm(directory, { recursive: true, force: true });
  }
});

describe("muon-ui package root export", () => {
  it("uses screw-up package generation through the shared package builder", async () => {
    const rootPackageJson = JSON.parse(
      await readFile(resolve("..", "package.json"), "utf8"),
    ) as { scripts?: Record<string, string> };
    const packageJson = JSON.parse(
      await readFile(resolve("package.json"), "utf8"),
    ) as { name?: string; private?: boolean; scripts?: Record<string, string> };

    expect(packageJson.name).toBe("muon-ui");
    expect(packageJson.private).toBeUndefined();
    expect(rootPackageJson.scripts?.pack).toBe("bash ./build_package.sh");
    expect(packageJson.scripts?.pack).toBe("bash ../build_package.sh");
    expect(packageJson.scripts).not.toHaveProperty("prepack");

    const rootHelp = await execFileAsync(
      "npm",
      ["run", "pack", "--", "--help"],
      {
        cwd: resolve(".."),
        encoding: "utf8",
      },
    );
    const workspaceHelp = await execFileAsync(
      "npm",
      ["run", "pack", "--workspace", "muon-ui", "--", "--help"],
      {
        cwd: resolve(".."),
        encoding: "utf8",
      },
    );

    expect(rootHelp.stdout).toContain("Usage: ./build_package.sh");
    expect(workspaceHelp.stdout).toContain("Usage: ./build_package.sh");
  });

  it.each([
    { packOutput: [{ files: [{ path: "muon.d.ts" }] }] },
    { packOutput: { "muon-ui": { files: [{ path: "muon.d.ts" }] } } },
  ])(
    "reports the missing file from npm pack output %j",
    async ({ packOutput }) => {
      const root = await createFakePackageBuildRoot();
      const binDirectory = join(root, "bin");
      await mkdir(binDirectory);
      await writeFile(join(root, "pack.json"), JSON.stringify(packOutput));
      await writeExecutableScript(
        join(binDirectory, "npm"),
        `#!/usr/bin/env bash
set -euo pipefail
if [[ "$1" == "run" ]]; then
  exit 0
fi
if [[ "$1" == "pack" ]]; then
  cat pack.json
  exit 0
fi
printf 'Unexpected npm invocation: %s\\n' "$*" >&2
exit 99
`,
      );

      await expect(
        execFileAsync("bash", ["build_package.sh", "--target", "npm"], {
          cwd: root,
          env: {
            ...process.env,
            PATH: `${binDirectory}:${process.env.PATH ?? ""}`,
          },
        }),
      ).rejects.toMatchObject({
        code: 1,
        stderr: "npm pack dry run is missing required file: vite.d.ts\n",
      });
    },
  );

  it("preserves npm pack failures without reporting missing package files", async () => {
    const root = await createFakePackageBuildRoot();
    const binDirectory = join(root, "bin");
    await mkdir(binDirectory);
    await writeExecutableScript(
      join(binDirectory, "npm"),
      `#!/usr/bin/env bash
set -euo pipefail
if [[ "$1" == "run" ]]; then
  exit 0
fi
if [[ "$1" == "pack" ]]; then
  printf '[{"files": []}]\\n'
  printf 'npm pack failed\\n' >&2
  exit 42
fi
printf 'Unexpected npm invocation: %s\\n' "$*" >&2
exit 99
`,
    );

    await expect(
      execFileAsync("bash", ["build_package.sh", "--target", "npm"], {
        cwd: root,
        env: {
          ...process.env,
          PATH: `${binDirectory}:${process.env.PATH ?? ""}`,
        },
      }),
    ).rejects.toMatchObject({ code: 42, stderr: "npm pack failed\n" });
  });

  it("stages Linux runtime helpers and the Node service bridge without bundling a Node runtime", async () => {
    const root = await mkdtemp(join(tmpdir(), "muon-package-node-stage-"));
    cleanupDirectories.push(root);
    const workspaceDirectory = join(root, "ui");
    await mkdir(join(workspaceDirectory, "scripts"), { recursive: true });
    await mkdir(join(workspaceDirectory, "dist"), { recursive: true });
    await mkdir(join(root, "images"), { recursive: true });
    await copyFile(
      resolve("scripts", "stage-muon-builder.mjs"),
      join(workspaceDirectory, "scripts", "stage-muon-builder.mjs"),
    );
    await writeFile(join(workspaceDirectory, "dist", "cli.cjs"), "");
    await writeFile(join(root, "images", "muon-256.png"), "icon\n");

    for (const target of [
      "linux-amd64",
      "linux-armhf",
      "linux-arm64",
    ] as const) {
      const builderDirectory = join(root, "builder", `dist-${target}`);
      const runtimeDirectory = join(root, "core/cef", `dist-${target}`);
      await mkdir(builderDirectory, { recursive: true });
      await mkdir(runtimeDirectory, { recursive: true });
      const reference = JSON.stringify({
        target,
        artifact: { sha256: "a".repeat(64) },
      });
      await writeFile(join(builderDirectory, "cef-reference.json"), reference);
      for (const executableName of [
        "muon-builder",
        "muon-launcher",
        "muon-runtime-helper",
        "muon-plugin-inspector",
        "muon-quickjs-compiler",
      ]) {
        await writeExecutableScript(
          join(builderDirectory, executableName),
          `${executableName}\n`,
        );
      }
      await writeExecutableScript(
        join(runtimeDirectory, "muon-core"),
        "muon-core\n",
      );
      await writeExecutableScript(
        join(runtimeDirectory, "muon-executor-supervisor"),
        `${target} executor supervisor\n`,
      );
      await writeFile(join(runtimeDirectory, "libmuon-ui.so"), "muon-ui\n");
      await writeExecutableScript(
        join(runtimeDirectory, "muon-service-host"),
        `${target} service host\n`,
      );
      await writeFile(join(runtimeDirectory, "libcardio.so"), "cardio\n");
      await writeFile(join(runtimeDirectory, "CREDITS.md"), "credits\n");
      await writeFile(
        join(runtimeDirectory, "linux-dependencies.json"),
        "{}\n",
      );
      await writeFile(
        join(runtimeDirectory, "linux-dependencies.json.txt"),
        "audit\n",
      );
      await writeFile(
        join(runtimeDirectory, "node-service-bridge.mjs"),
        "node bridge\n",
      );
      await writeExecutableScript(join(runtimeDirectory, "node"), "node\n");
      await writeFile(
        join(runtimeDirectory, "node-v24.0.0-linux-x64.tar.xz"),
        "node archive\n",
      );

      await execFileAsync(
        process.execPath,
        ["scripts/stage-muon-builder.mjs", "--target", target, "--dist"],
        {
          cwd: workspaceDirectory,
        },
      );

      const stagedRuntimeDirectory = join(
        workspaceDirectory,
        "dist",
        "runtime",
        target,
      );
      await expect(
        readFile(
          join(workspaceDirectory, "dist/native", target, "cef-reference.json"),
          "utf8",
        ),
      ).resolves.toBe(reference);
      const supervisorPath = join(
        stagedRuntimeDirectory,
        "muon-executor-supervisor",
      );
      await expect(readFile(supervisorPath, "utf8")).resolves.toBe(
        `${target} executor supervisor\n`,
      );
      expect((await stat(supervisorPath)).mode & 0o111).not.toBe(0);
      await expect(
        readFile(
          join(stagedRuntimeDirectory, "linux-dependencies.json.txt"),
          "utf8",
        ),
      ).resolves.toBe("audit\n");
      await expect(
        readFile(
          join(stagedRuntimeDirectory, "node-service-bridge.mjs"),
          "utf8",
        ),
      ).resolves.toBe("node bridge\n");
      await expect(exists(join(stagedRuntimeDirectory, "node"))).resolves.toBe(
        false,
      );
      await expect(
        exists(join(stagedRuntimeDirectory, "node-v24.0.0-linux-x64.tar.xz")),
      ).resolves.toBe(false);
    }
  });

  it("requires Linux dependency reports with a libc6 minimum of 2.34 before publishing", async () => {
    const root = await mkdtemp(join(tmpdir(), "muon-package-verify-"));
    cleanupDirectories.push(root);
    const native = join(root, "dist/native/linux-amd64");
    const runtime = join(root, "dist/runtime/linux-amd64");
    await mkdir(native, { recursive: true });
    await mkdir(runtime, { recursive: true });
    await writeFile(join(root, "dist/native/muon-256.png"), "icon");
    for (const name of [
      "muon-builder",
      "muon-launcher",
      "muon-plugin-inspector",
      "muon-quickjs-compiler",
    ])
      await writeExecutableScript(join(native, name), "native");
    for (const name of [
      "muon-core",
      "libmuon-ui.so",
      "libcardio.so",
      "muon-executor-supervisor",
      "muon-service-host",
      "node-service-bridge.mjs",
      "CREDITS.md",
    ])
      await writeExecutableScript(join(runtime, name), "payload");
    const verify = async () =>
      await execFileAsync(
        process.execPath,
        [resolve("scripts/verify-package-runtime.mjs"), "linux-amd64"],
        { cwd: root },
      );
    const manifest = join(runtime, "linux-dependencies.json");
    const reference = join(native, "cef-reference.json");
    await expect(verify()).rejects.toThrow("cef-reference.json");
    await writeFile(reference, "{}");
    await expect(verify()).rejects.toThrow("Invalid CEF bundle reference");
    await writeFile(
      reference,
      JSON.stringify({
        target: "linux-amd64",
        artifact: { sha256: "a".repeat(64) },
      }),
    );
    await expect(verify()).rejects.toThrow("linux-dependencies.json");
    await writeFile(manifest, "{}\n");
    await expect(verify()).rejects.toThrow("no libc6 dependency");
    await writeFile(
      manifest,
      JSON.stringify({ debian: { depends: ["libc6 (>= 2.35)"] } }),
    );
    await expect(verify()).rejects.toThrow("found libc6 (>= 2.35)");
    await writeFile(
      manifest,
      JSON.stringify({ debian: { depends: ["libc6 (>= 2.34)"] } }),
    );
    await expect(verify()).rejects.toThrow("linux-dependencies.json.txt");
    await writeFile(join(runtime, "linux-dependencies.json.txt"), "audit\n");
    await expect(verify()).resolves.toMatchObject({ stderr: "" });
    await mkdir(join(runtime, "cef-bundle"));
    await expect(verify()).rejects.toThrow("cef-bundle");
    await rm(join(runtime, "cef-bundle"), { recursive: true });
    await writeFile(join(runtime, "libcef.so"), "CEF");
    await expect(verify()).rejects.toThrow("libcef.so");
  });

  it("builds packages with an unbuilt SDK, vendored native dependencies, and host-built renderers", async () => {
    const root = await createFakePackageBuildRoot();
    const binDirectory = join(root, "bin");
    const containerLog = join(root, "container.log");
    const npmLog = join(root, "npm.log");
    await copyFile(
      resolve("..", "sdk", "package.json"),
      join(root, "sdk", "package.json"),
    );
    await mkdir(join(root, "node_modules"));
    await symlink("../sdk", join(root, "node_modules", "muon-plugin-sdk"));
    await writeFile(
      join(root, "ui", "sdk-consumer.ts"),
      'import type * as sdk from "muon-plugin-sdk";\nimport type * as artifact from "muon-plugin-sdk/artifact";\n',
    );
    await mkdir(binDirectory, { recursive: true });
    await writeExecutableScript(
      join(binDirectory, "fake-container"),
      `#!/usr/bin/env bash
set -euo pipefail
if [[ "\${1:-}" == "image" && "\${2:-}" == "exists" ]]; then
  exit 0
fi
if [[ "\${1:-}" == "run" ]]; then
  printf '%s\\n' "$@" >> "\${MUON_FAKE_CONTAINER_LOG:?}"
  notification_header=""
  server_header=""
  for arg in "$@"; do
    case "\${arg}" in
      MUON_NOTIFICATION_RENDERER_HEADER=*)
        notification_header="\${arg#MUON_NOTIFICATION_RENDERER_HEADER=}"
        ;;
      MUON_SERVER_RENDERER_HEADER=*)
        server_header="\${arg#MUON_SERVER_RENDERER_HEADER=}"
        ;;
    esac
  done
  if [[ "\${notification_header}" != "/workspace/core/cef/.build/notification-renderer/muon_notification_renderer_generated.h" ]]; then
    printf 'Missing prebuilt notification renderer path\\n' >&2
    exit 1
  fi
  host_header="\${PWD}/\${notification_header#/workspace/}"
  if [[ ! -f "\${host_header}" ]]; then
    printf 'Notification renderer was not generated before starting the container\\n' >&2
    exit 1
  fi
  if [[ "$(<"\${host_header}")" != 'static constexpr char kMuonNotificationSetupScript[] = "host-built notification renderer";' ]]; then
    printf 'Unexpected prebuilt notification renderer content\\n' >&2
    exit 1
  fi
  if [[ "\${server_header}" != "/workspace/core/cef/.build/server-renderer/muon_server_renderer_generated.h" ]]; then
    printf 'Missing prebuilt server renderer path\\n' >&2
    exit 1
  fi
  host_header="\${PWD}/\${server_header#/workspace/}"
  if [[ ! -f "\${host_header}" ]] || [[ "$(<"\${host_header}")" != 'static constexpr char kMuonServerSetupScript[] = "host-built server renderer";' ]]; then
    printf 'Server renderer was not generated before starting the container\\n' >&2
    exit 1
  fi
  exit 0
fi
printf 'Unexpected fake container invocation: %s\\n' "$*" >&2
exit 1
`,
    );
    await writeExecutableScript(
      join(binDirectory, "npm"),
      `#!/usr/bin/env bash
set -euo pipefail
printf '%s\\n' "$*" >> "\${MUON_FAKE_NPM_LOG:?}"
if [[ "$*" == "run build:js --workspace muon-plugin-sdk" ]]; then
  mkdir -p sdk/dist/types
  for entry in index artifact; do
    printf 'export {};\\n' > "sdk/dist/types/\${entry}.d.ts"
  done
fi
if [[ "$*" == "run build:linux-dependencies --workspace muon-ui" ]]; then
  node "\${MUON_FAKE_TSC_PATH:?}" --noEmit --skipLibCheck --module ESNext --moduleResolution Bundler ui/sdk-consumer.ts >&2
fi
if [[ "$*" == "run build:notification-renderer --workspace muon-core" ]]; then
  mkdir -p core/cef/.build/notification-renderer
  printf '%s\\n' 'static constexpr char kMuonNotificationSetupScript[] = "host-built notification renderer";' > core/cef/.build/notification-renderer/muon_notification_renderer_generated.h
fi
if [[ "$*" == "run build:server-renderer --workspace muon-core" ]]; then
  mkdir -p core/cef/.build/server-renderer
  printf '%s\\n' 'static constexpr char kMuonServerSetupScript[] = "host-built server renderer";' > core/cef/.build/server-renderer/muon_server_renderer_generated.h
fi
if [[ "$*" == "run build:service-renderer --workspace muon-core" ]]; then
  mkdir -p core/cef/.build/service-renderer
  printf '%s\\n' 'static constexpr char kMuonServiceSetupScript[] = "host-built service renderer";' > core/cef/.build/service-renderer/muon_service_renderer_generated.h
fi
if [[ "\${1:-}" == "run" && "\${2:-}" == "generate:runtime-version-header" ]]; then
  output_path=""
  for arg in "$@"; do
    output_path="\${arg}"
  done
  mkdir -p "$(dirname "\${output_path}")"
  cat > "\${output_path}" <<'HEADER'
#ifndef MUON_CORE_VERSION_GENERATED_H
#define MUON_CORE_VERSION_GENERATED_H
#define MUON_CORE_VERSION "1.2.3"
#define MUON_CORE_GIT_COMMIT_HASH "fake-generated-hash"
#define MUON_CORE_BUILD_DATE "2026-07-07T00:00:00+09:00"
#define MUON_CORE_GIT_COMMIT_DATE "2026-07-01T00:00:00+09:00"
#endif
HEADER
fi
`,
    );
    await writeExecutableScript(
      join(binDirectory, "readelf"),
      `#!/usr/bin/env bash
set -euo pipefail
printf '  Class:                             ELF64\\n'
printf '  Machine:                           Advanced Micro Devices X86-64\\n'
`,
    );

    await execFileAsync(
      "bash",
      [
        "build_package.sh",
        "--target",
        "dist",
        "--arch",
        "amd64",
        "--jobs",
        "1",
      ],
      {
        cwd: root,
        encoding: "utf8",
        env: {
          ...process.env,
          PATH: `${binDirectory}:${process.env.PATH ?? ""}`,
          CONTAINER_ENGINE: join(binDirectory, "fake-container"),
          MUON_FAKE_CONTAINER_LOG: containerLog,
          MUON_FAKE_NPM_LOG: npmLog,
          MUON_FAKE_TSC_PATH: tscPath,
          CCACHE_DIR: join(root, "compiler cache"),
          CMAKE_C_COMPILER_LAUNCHER: "ccache",
          CMAKE_CXX_COMPILER_LAUNCHER: "ccache",
        },
      },
    );

    const containerInvocation = await readFile(containerLog, "utf8");
    expect(containerInvocation.split("\n")).toEqual(
      expect.arrayContaining([
        `${join(root, "compiler cache")}:/ccache:z`,
        "CCACHE_DIR=/ccache",
        "CMAKE_C_COMPILER_LAUNCHER=ccache",
        "CMAKE_CXX_COMPILER_LAUNCHER=ccache",
      ]),
    );
    expect(containerInvocation).toContain(
      `${join(root, "deps", "tra-ffic")}:/workspace-deps/tra-ffic:ro,Z`,
    );
    expect(containerInvocation).toContain(
      `${join(root, "deps", "cardio")}:/workspace-deps/cardio:ro,Z`,
    );
    expect(containerInvocation).toContain(
      "MUON_CORE_VERSION_HEADER=/workspace/core/cef/.build/package/muon_core_version_generated.h",
    );
    expect(containerInvocation).toContain(
      "MUON_NODE_SERVICE_BRIDGE_PREBUILT=1",
    );
    await expect(
      readFile(
        join(
          root,
          "core/cef",
          ".build",
          "package",
          "muon_core_version_generated.h",
        ),
        "utf8",
      ),
    ).resolves.toContain('#define MUON_CORE_VERSION "1.2.3"');
    const npmInvocations = await readFile(npmLog, "utf8");
    expect(npmInvocations).toContain("generate:runtime-version-header");
    expect(npmInvocations).toContain("run build --workspace muon-node");
    expect(npmInvocations).toContain(
      "run build:js --workspace muon-plugin-sdk",
    );
    const stages = (await readFile(join(root, "sdk-stages.log"), "utf8"))
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    expect(stages).toEqual(
      ["stage-package.mjs", "verify-package.mjs"].map((script) => ({
        script,
        targets: [
          "windows-i686",
          "windows-amd64",
          "android-arm64-v8a",
          "android-x86_64",
          "linux-amd64",
        ],
      })),
    );
  });

  it("reports the failed Linux package target and log path", async () => {
    const root = await createFakePackageBuildRoot();
    const binDirectory = join(root, "bin");
    await mkdir(binDirectory, { recursive: true });
    await writeExecutableScript(
      join(binDirectory, "fake-container"),
      `#!/usr/bin/env bash
set -euo pipefail
if [[ "\${1:-}" == "image" && "\${2:-}" == "exists" ]]; then
  exit 0
fi
if [[ "\${1:-}" == "run" ]]; then
  if [[ " $* " == *"MUON_PACKAGE_ARCH=arm64"* ]]; then
    printf 'fake arm64 failure\\n' >&2
    exit 42
  fi
  printf 'fake container success\\n'
  exit 0
fi
printf 'Unexpected fake container invocation: %s\\n' "$*" >&2
exit 1
`,
    );
    await writeExecutableScript(
      join(binDirectory, "npm"),
      `#!/usr/bin/env bash
set -euo pipefail
if [[ "\${1:-}" == "run" && "\${2:-}" == "generate:runtime-version-header" ]]; then
  output_path=""
  for arg in "$@"; do
    output_path="\${arg}"
  done
  mkdir -p "$(dirname "\${output_path}")"
  cat > "\${output_path}" <<'HEADER'
#ifndef MUON_CORE_VERSION_GENERATED_H
#define MUON_CORE_VERSION_GENERATED_H
#define MUON_CORE_VERSION "1.2.3"
#define MUON_CORE_GIT_COMMIT_HASH "fake-generated-hash"
#define MUON_CORE_BUILD_DATE "2026-07-07T00:00:00+09:00"
#define MUON_CORE_GIT_COMMIT_DATE "2026-07-01T00:00:00+09:00"
#endif
HEADER
  exit 0
fi
if [[ "\${1:-}" == "run" && "\${2:-}" == "build" && " $* " == *" --workspace muon-node "* ]]; then
  exit 0
fi
if [[ "$*" == "run build:js --workspace muon-plugin-sdk" ]]; then
  exit 0
fi
if [[ "$*" == "run build:notification-renderer --workspace muon-core" ]]; then
  mkdir -p core/cef/.build/notification-renderer
  printf '%s\\n' 'static constexpr char kMuonNotificationSetupScript[] = "host-built notification renderer";' > core/cef/.build/notification-renderer/muon_notification_renderer_generated.h
  exit 0
fi
if [[ "\${1:-}" == "run" && "\${2:-}" == "build:linux-dependencies" ]]; then
  exit 0
fi
if [[ "$*" == "run build:server-renderer --workspace muon-core" ]]; then
  mkdir -p core/cef/.build/server-renderer
  printf '%s\\n' 'static constexpr char kMuonServerSetupScript[] = "host-built server renderer";' > core/cef/.build/server-renderer/muon_server_renderer_generated.h
  exit 0
fi
if [[ "$*" == "run build:service-renderer --workspace muon-core" ]]; then
  mkdir -p core/cef/.build/service-renderer
  printf '%s\\n' 'static constexpr char kMuonServiceSetupScript[] = "host-built service renderer";' > core/cef/.build/service-renderer/muon_service_renderer_generated.h
  exit 0
fi
printf 'Unexpected fake npm invocation: %s\\n' "$*" >&2
exit 1
`,
    );

    let failure: unknown;
    try {
      await execFileAsync(
        "bash",
        [
          "build_package.sh",
          "--target",
          "dist",
          "--arch",
          "amd64,arm64",
          "--jobs",
          "2",
        ],
        {
          cwd: root,
          encoding: "utf8",
          env: {
            ...process.env,
            PATH: `${binDirectory}:${process.env.PATH ?? ""}`,
            CONTAINER_ENGINE: join(binDirectory, "fake-container"),
          },
        },
      );
    } catch (error) {
      failure = error;
    }

    expect(failure).toBeInstanceOf(Error);
    const execError = failure as Error & {
      code?: number;
      stderr?: string;
      stdout?: string;
    };
    const output = `${execError.stdout ?? ""}\n${execError.stderr ?? ""}`;
    const logPath = join(root, ".deps", "package-logs", "linux-arm64.log");
    expect(execError.code).toBe(1);
    expect(output).toContain("Linux package target failed: linux-arm64");
    expect(output).toContain("exit code 42");
    expect(output).toContain(logPath);
    await expect(readFile(logPath, "utf8")).resolves.toContain(
      "fake arm64 failure",
    );
  });

  it("publishes the muon CLI bin", async () => {
    const packageJson = JSON.parse(
      await readFile(resolve("package.json"), "utf8"),
    ) as { bin?: Record<string, string> };
    const cliStat = await stat(resolve("dist/cli.cjs"));
    const nativeBuilderStat = await stat(
      resolve("dist/native/linux-amd64/muon-builder"),
    );
    const nativeLauncherStat = await stat(
      resolve("dist/native/linux-amd64/muon-launcher"),
    );
    const nativeRuntimeHelperStat = await stat(
      resolve("dist/native/linux-amd64/muon-runtime-helper"),
    );
    const nativePluginInspectorStat = await stat(
      resolve("dist/native/linux-amd64/muon-plugin-inspector"),
    );
    const nativeDefaultIconStat = await stat(
      resolve("dist/native/muon-256.png"),
    );

    expect(packageJson.bin?.muon).toBe("./dist/cli.cjs");
    expect(cliStat.mode & 0o111).not.toBe(0);
    expect(nativeBuilderStat.mode & 0o111).not.toBe(0);
    expect(nativeLauncherStat.mode & 0o111).not.toBe(0);
    expect(nativeRuntimeHelperStat.mode & 0o111).not.toBe(0);
    expect(nativePluginInspectorStat.mode & 0o111).not.toBe(0);
    expect(
      (await stat(resolve("dist/native/linux-amd64/muon-quickjs-compiler")))
        .mode & 0o111,
    ).not.toBe(0);
    expect(nativeDefaultIconStat.size).toBeGreaterThan(0);
    await expect(exists(resolve("dist/cli.mjs"))).resolves.toBe(false);
    await expect(exists(resolve("dist/vite.d.ts"))).resolves.toBe(false);
    await expect(exists(resolve("dist/muon-builder"))).resolves.toBe(false);
    await expect(
      exists(resolve("dist", ["muon", "prepare"].join("-"))),
    ).resolves.toBe(false);
    await expect(exists(resolve("dist/muon-launcher"))).resolves.toBe(false);
    await expect(
      exists(resolve("dist/native/muon-launcher.png")),
    ).resolves.toBe(false);
  });

  it("shows help from the muon CLI bin", async () => {
    const { stdout, stderr } = await execFileAsync(
      process.execPath,
      [resolve("dist/cli.cjs"), "--help"],
      { encoding: "utf8" },
    );

    expect(stderr).toBe("");
    expect(stdout).toContain("Usage: muon [options] [command]");
    expect(stdout).toContain("build");
    expect(stdout).toMatch(/\n\s+run\s+/);
    expect(stdout).not.toMatch(/\n\s+dev\s+/);
    expect(stdout).toContain("pack");
    expect(stdout).toContain("init");
    expect(stdout).toContain("prepare");
    expect(stdout).toContain("embed-config");
  });

  it("adds muon generated directories through the muon CLI init command", async () => {
    const root = await mkdtemp(join(tmpdir(), "muon-init-"));
    cleanupDirectories.push(root);
    const cliPath = resolve("dist", "cli.cjs");
    const { stdout, stderr } = await execFileAsync(
      process.execPath,
      [cliPath, "init"],
      {
        cwd: root,
        encoding: "utf8",
      },
    );

    expect(stderr).toBe("");
    expect(stdout).toContain(".gitignore");
    await expect(readFile(join(root, ".gitignore"), "utf8")).resolves.toBe(
      ".muon/\ndist-muon/\nartifacts/\n",
    );
  });

  it("appends a missing muon dist gitignore entry when the muon CLI init command is repeated", async () => {
    const root = await mkdtemp(join(tmpdir(), "muon-init-existing-"));
    cleanupDirectories.push(root);
    await writeFile(join(root, ".gitignore"), "dist*/\n.muon/\n");
    const cliPath = resolve("dist", "cli.cjs");

    await execFileAsync(process.execPath, [cliPath, "init"], {
      cwd: root,
      encoding: "utf8",
    });

    await expect(readFile(join(root, ".gitignore"), "utf8")).resolves.toBe(
      "dist*/\n.muon/\ndist-muon/\nartifacts/\n",
    );
  });

  it("adds the current muon dist gitignore entry when a legacy entry exists", async () => {
    const root = await mkdtemp(join(tmpdir(), "muon-init-legacy-existing-"));
    cleanupDirectories.push(root);
    await writeFile(join(root, ".gitignore"), "dist*/\n.muon/\ndist-muon-*/\n");
    const cliPath = resolve("dist", "cli.cjs");

    await execFileAsync(process.execPath, [cliPath, "init"], {
      cwd: root,
      encoding: "utf8",
    });

    await expect(readFile(join(root, ".gitignore"), "utf8")).resolves.toBe(
      "dist*/\n.muon/\ndist-muon-*/\ndist-muon/\nartifacts/\n",
    );
  });

  it("keeps existing muon generated gitignore entries when the muon CLI init command is repeated", async () => {
    const root = await mkdtemp(join(tmpdir(), "muon-init-generated-existing-"));
    cleanupDirectories.push(root);
    await writeFile(
      join(root, ".gitignore"),
      "dist*/\n.muon/\ndist-muon/\nartifacts/\n",
    );
    const cliPath = resolve("dist", "cli.cjs");

    await execFileAsync(process.execPath, [cliPath, "init"], {
      cwd: root,
      encoding: "utf8",
    });

    await expect(readFile(join(root, ".gitignore"), "utf8")).resolves.toBe(
      "dist*/\n.muon/\ndist-muon/\nartifacts/\n",
    );
  });

  it("publishes only public TypeScript declaration files", async () => {
    const files = await getDryRunPackageFiles();

    expect(files).toContain("muon.d.ts");
    expect(files).toContain("muon-virtual-modules.d.ts");
    expect(files).toContain("vite.d.ts");
    expect(files).not.toContain("dist/cli.mjs");
    expect(files).not.toContain("dist/cli.d.ts");
    expect(files).not.toContain("dist/index.d.ts");
    expect(files).not.toContain("dist/prepare.d.ts");
    expect(files).not.toContain("dist/vite-internals.d.ts");
    expect(files).not.toContain("dist/vite.d.ts");
    expect(files).toContain("dist/native/linux-amd64/muon-launcher");
    expect(files).toContain("dist/native/linux-amd64/muon-plugin-inspector");
    expect(files).toContain("dist/native/linux-amd64/muon-quickjs-compiler");
    expect(files).not.toContain("dist/runtime/linux-amd64/muon-runtime.json");
    expect(files.some((file) => file.endsWith(".d.ts.map"))).toBe(false);
    expect(files).not.toContain("dist/muon-builder");
    expect(files).not.toContain(`dist/${["muon", "prepare"].join("-")}`);
    expect(files).not.toContain("dist/muon-launcher");
    await expect(readFile(resolve("vite.d.ts"), "utf8")).resolves.not.toContain(
      "sourceMappingURL",
    );
  });

  it("documents default values in public TypeScript declarations", async () => {
    const sourceFiles = new Map<string, ts.SourceFile>();
    const getSourceFile = async (filePath: string): Promise<ts.SourceFile> => {
      const cached = sourceFiles.get(filePath);
      if (cached !== undefined) {
        return cached;
      }
      const sourceFile = await readDeclarationSourceFile(filePath);
      sourceFiles.set(filePath, sourceFile);
      return sourceFile;
    };
    const missingTargets: string[] = [];

    for (const target of publicDeclarationDefaultValueTargets) {
      const sourceFile = await getSourceFile(target.filePath);
      const member = findInterfaceMember(
        sourceFile,
        target.parentName,
        target.memberName,
      );
      if (member === undefined || !hasDefaultValueTag(member)) {
        missingTargets.push(
          `${target.filePath}:${target.parentName}.${target.memberName}`,
        );
      }
    }
    for (const target of publicDeclarationCallableDefaultValueTargets) {
      const sourceFile = await getSourceFile(target.filePath);
      const declaration = findCallableDeclaration(
        sourceFile,
        target.callableName,
      );
      if (
        declaration === undefined ||
        !hasDefaultValueTagOnNodeOrParents(declaration)
      ) {
        missingTargets.push(`${target.filePath}:${target.callableName}()`);
      }
    }

    expect(missingTargets).toEqual([]);
  });

  it("supports typed and untyped service references through both page APIs", async () => {
    await runTypeScriptConsumer(`import type {} from "muon-ui";
import { acquire } from "muon:services";

interface Counter extends MuonServiceHandle {
  add(value: number): Promise<bigint>;
}
if (!window.muon.services) throw new Error("Missing services");
for (const get of [window.muon.services.acquire, acquire]) {
  const plain = await get("counter");
  const result: unknown = await plain.call("add", [1]);
  // @ts-expect-error No service-specific methods are inferred from the ID.
  await plain.add(1);
  await plain.release();
  const typed = await get<Counter>("counter");
  const value: bigint = await typed.add(1);
  // @ts-expect-error The caller's interface specifies a number.
  await typed.add("1");
  // @ts-expect-error The caller's return type is preserved.
  const invalid: string = await typed.add(1);
  await typed.release();
  // @ts-expect-error A service type must include the handle operations.
  await get<{ add(value: number): Promise<bigint> }>("counter");
}
`);
  });

  it("provides CEF HTTP server globals and capability module types", async () => {
    await expect(
      runTypeScriptConsumer(`import type {} from "muon-ui";
import { createServer } from "muon:server";

const allowedOrigins = ["asset://main", "http://localhost:5173"] as const;
const options: MuonServerOptions = {
  name: "automation", port: 8765, bearerToken: "example-token", allowedOrigins,
};
const server: MuonServer = await createServer(options);
const binding: MuonServerBinding = await server.attach({
  fetch: async (request) => {
    const signal: AbortSignal = request.signal;
    return new Response(await request.arrayBuffer(), { status: 200 });
  },
});
const address: MuonServerAddress = await server.listen();
const name: string = server.name;
const id: string = server.id;
const host: string = address.host;
await binding.detach();
await server.close();
await window.muon.server?.createServer({
  name: "simple", host: "127.0.0.1", port: 8766,
  bearerToken: "example-token", allowedOrigins,
});
await createServer({ name: "unauthenticated", port: 8767 });
// @ts-expect-error A fixed port is mandatory.
await createServer({ name: "missing-port" });
// @ts-expect-error Initial servers bind only numeric loopback addresses.
await createServer({ name: "public", port: 8765, host: "0.0.0.0" });
// @ts-expect-error Bearer tokens are strings.
await createServer({ name: "invalid-token", port: 8765, bearerToken: 42 });
// @ts-expect-error Allowed origins must be an array.
await createServer({ name: "invalid-origins", port: 8765, allowedOrigins: "asset://main" });
// @ts-expect-error HTTP handlers return Response objects.
await server.attach({ fetch: () => "hello" });
`),
    ).resolves.toBeUndefined();
  });

  it("provides muon globals through root TypeScript imports", async () => {
    await expect(
      runTypeScriptConsumer(`import "muon-ui";

const reloadResult: Promise<void> = window.muon.browser.reload();
const resetZoomResult: Promise<void> = window.muon.browser.resetZoom();
const recycleResult: Promise<void> = window.muon.browser.recycle();
const windowBoundsResult: Promise<MuonWindowBounds> = window.muon.browser.getWindowBounds();
const setWindowBoundsResult: Promise<void> = window.muon.browser.setWindowBounds({
  x: 0,
  y: 0,
  width: 800,
  height: 600,
});
const titleBarVisibilityResult: Promise<void> = window.muon.browser.setTitleBarVisibility(true);
const titleBarIconResult: Promise<void> = window.muon.browser.setTitleBarIcon("icons/app.png");
const trayIdResult: Promise<string> = window.muon.browser.createTray(
  {
    id: "main",
    icon: "icons/app.png",
    tooltip: "Ready",
    menu: [
      { id: "open", label: "Open" },
      { type: "checkbox", id: "mute", label: "Mute", checked: false },
      { type: "separator" },
    ],
  },
  (event) => {
    if (event.type === "menu") {
      const checked: boolean = event.checked;
      void checked;
    }
  },
);
const titleBarTrayIdResult: Promise<string> = window.muon.browser.createTray({
  id: "title-bar",
});
const trayMenuResult: Promise<void> = window.muon.browser.setTrayMenu(
  "main",
  [{ type: "radio", id: "mode-a", label: "Mode A", checked: true }],
);
const trayIconResult: Promise<void> = window.muon.browser.setTrayIcon("main", "icons/tray.png");
const trayTooltipResult: Promise<void> = window.muon.browser.setTrayTooltip("main", null);
const trayRemoveResult: Promise<void> = window.muon.browser.removeTray("main");
const existsResult: Promise<boolean> = window.muon.fs.exists("asset://main/file");
void reloadResult;
void resetZoomResult;
void recycleResult;
void windowBoundsResult;
void setWindowBoundsResult;
void titleBarVisibilityResult;
void titleBarIconResult;
void trayIdResult;
void titleBarTrayIdResult;
void trayMenuResult;
void trayIconResult;
void trayTooltipResult;
void trayRemoveResult;
void existsResult;
`),
    ).resolves.toBeUndefined();
    await expect(
      runTypeScriptConsumer(`import type {} from "muon-ui";

const reloadResult: Promise<void> = window.muon.browser.reload();
const resetZoomResult: Promise<void> = window.muon.browser.resetZoom();
const recycleResult: Promise<void> = window.muon.browser.recycle();
const windowBoundsResult: Promise<MuonWindowBounds> = window.muon.browser.getWindowBounds();
const setWindowBoundsResult: Promise<void> = window.muon.browser.setWindowBounds({
  x: 0,
  y: 0,
  width: 800,
  height: 600,
});
const titleBarVisibilityResult: Promise<void> = window.muon.browser.setTitleBarVisibility(false);
const clearTitleBarIconResult: Promise<void> = window.muon.browser.setTitleBarIcon(null);
const trayIdResult: Promise<string> = window.muon.browser.createTray({
  icon: "icons/app.png",
});
const trayMenuResult: Promise<void> = window.muon.browser.setTrayMenu(
  "main",
  [{ id: "open", label: "Open" }],
  (event) => {
    const trayId: string = event.trayId;
    void trayId;
  },
);
const trayIconResult: Promise<void> = window.muon.browser.setTrayIcon("main", "icons/tray.png");
const trayTooltipResult: Promise<void> = window.muon.browser.setTrayTooltip("main", "Ready");
const trayRemoveResult: Promise<void> = window.muon.browser.removeTray("main");
const existsResult: Promise<boolean> = window.muon.fs.exists("asset://main/file");
void reloadResult;
void resetZoomResult;
void recycleResult;
void windowBoundsResult;
void setWindowBoundsResult;
void titleBarVisibilityResult;
void clearTitleBarIconResult;
void trayIdResult;
void trayMenuResult;
void trayIconResult;
void trayTooltipResult;
void trayRemoveResult;
void existsResult;
`),
    ).resolves.toBeUndefined();
  });

  it("provides releasable SQLite handles in both page modes", async () => {
    await expect(
      runTypeScriptConsumer(`import type {} from "muon-ui";
import { open } from "muon:sqlite";

await using db = await open("notes");
await using cursor = db.query<{ id: bigint }>("SELECT id FROM notes");
const handles: Releaseable[] = [db, cursor];
const asyncHandles: AsyncReleaseable[] = [db, cursor];
const released: Promise<void> = db.release({ signal: new AbortController().signal });
using other = await window.muon.sqlite!.open("notes");
using rows = other.query("SELECT 1");
await rows.release();
await released;
`),
    ).resolves.toBeUndefined();
  });

  it("provides disposable plugin function proxy types", async () => {
    await expect(
      runTypeScriptConsumer(`import type {} from "muon-ui";

declare const proxy: MuonPluginFunctionProxy<
  readonly [number, string],
  string
>;

const result: Promise<string> = proxy(123, "value");
const releaseable: Releaseable = proxy;
const disposable: Disposable = proxy;
const released: void = proxy.release();
const symbolReleased: void = proxy[Symbol.dispose]();
proxy.release();

// @ts-expect-error release is synchronous.
const releasePromise: Promise<void> = proxy.release();
// @ts-expect-error The proxy argument tuple is enforced.
proxy("123", "value");
// @ts-expect-error release cannot be replaced.
proxy.release = () => {};
// @ts-expect-error The old dispose member is not exposed.
proxy.dispose();

void result;
void releaseable;
void disposable;
void released;
void symbolReleased;
void releasePromise;
`),
    ).resolves.toBeUndefined();
  });

  it("provides Android system bar, settings and permission types in simple and validate modes", async () => {
    await expect(
      runTypeScriptConsumer(
        `import { configure, getState, getInsets, watchInsets } from "muon:android.systemBars";
import { open, isAvailable } from "muon:android.settings";
import { ensureChannel, getChannel } from "muon:android.notifications";
import { getState as getPermissionState, request } from "muon:permissions";
import { post, cancel, getStatus, getCapabilities, getPendingEvents, watchEvents, acknowledgeEvent } from "muon:notifications";
await post({id:"order",title:"Ready",body:"Collect",data:{order:42},actions:[{id:"open",title:"View order"}]});
const pending: readonly MuonNotificationEvent[] = await getPendingEvents();
const events: MuonNotificationWatcher = await watchEvents(async event => {
  const operation: "activate" | "action" = event.type;
  const action: string | null = event.actionId;
  await acknowledgeEvent(event.eventId);
  void operation; void action;
});
await events.close();
await window.muon.notifications?.getPendingEvents();
void pending;
await cancel("order");
const notificationStatus: MuonNotificationStatus = await getStatus("orders");
const notificationCapabilities: MuonNotificationCapabilities = await getCapabilities();
const channel: MuonAndroidNotificationChannel = await ensureChannel({id:"orders",name:"Orders",importance:"default"});
await getChannel("orders");
await open({type:"notification-channel",channelId:"orders"});
// @ts-expect-error channel settings require a channel ID
await open({type:"notification-channel"});
const available: boolean = await isAvailable("notifications");
const opened: MuonAndroidSettingsResult = await open("notifications", { fallback: "app-details" });
const permission: MuonPermissionState = await getPermissionState("notifications");
const permissionResult: MuonPermissionState = await request("notifications");
await window.muon.android?.settings.open("app-details");
await window.muon.permissions?.getState("notifications");
// @ts-expect-error Settings can only target this application's supported screens.
await open("wifi");
// @ts-expect-error Fallback must be explicitly app-details.
await open("notifications", { fallback: true });
void available;
void opened;
void permission;
void permissionResult;
await configure({ statusBar: { visible: false, icons: "light" }, contentLayout: "edge-to-edge" });
await window.muon.android?.systemBars.configure({ navigationBar: { visible: true } });
const state = await getState();
const insets = await getInsets();
const unit: "css-px" = insets.unit;
const watcher = await watchInsets(async (snapshot) => { const bottom: number = snapshot.contentSafeArea.bottom; void bottom; });
await watcher.close();
const requested: boolean = state.requested.statusBar.visible;
const observed: boolean | null = state.actual.navigationBar.visible;
// @ts-expect-error Visibility is a boolean request, never a string.
await configure({ statusBar: { visible: "false" } });
// @ts-expect-error Unsupported layout modes are rejected.
await configure({ contentLayout: "fit" });
// @ts-expect-error Observations must account for insets not being available yet.
const guaranteed: boolean = state.actual.statusBar.visible;
void requested;
void observed;
void guaranteed;
void unit;
`,
        ["muon-ui"],
      ),
    ).resolves.toBeUndefined();
  });

  it("provides muon virtual modules through configured TypeScript types", async () => {
    await expect(
      runTypeScriptConsumer(
        `import * as executorModule from "muon:executor";
import {
  boolType,
  bufferViewType,
  float32Type,
  float64Type,
  int16Type,
  int32Type,
  int64Type,
  int8Type,
  loadLibrary,
  pointerType,
  spawn,
  stringType,
  uint16Type,
  uint32Type,
  uint64Type,
  uint8Type,
  usizeType,
  voidType,
} from "muon:executor";

type RemovedTypeName =
  | "bool"
  | "int8"
  | "uint8"
  | "int16"
  | "uint16"
  | "int32"
  | "uint32"
  | "int64"
  | "uint64"
  | "float32"
  | "float64"
  | "pointer"
  | "bufferView"
  | "usize";
type AssertNever<T extends never> = T;
type ModuleOldNamesAreRemoved = AssertNever<
  Extract<keyof typeof executorModule, RemovedTypeName>
>;
type GlobalOldNamesAreRemoved = AssertNever<
  Extract<keyof typeof window.muon.executor, RemovedTypeName>
>;

const typeDescriptors: readonly MuonAdhocType[] = [
  voidType,
  boolType,
  int8Type,
  uint8Type,
  int16Type,
  uint16Type,
  int32Type,
  uint32Type,
  int64Type,
  uint64Type,
  float32Type,
  float64Type,
  stringType,
  pointerType,
  bufferViewType,
  usizeType,
];
const globalTypeDescriptors: readonly MuonAdhocType[] = [
  window.muon.executor.voidType,
  window.muon.executor.boolType,
  window.muon.executor.int8Type,
  window.muon.executor.uint8Type,
  window.muon.executor.int16Type,
  window.muon.executor.uint16Type,
  window.muon.executor.int32Type,
  window.muon.executor.uint32Type,
  window.muon.executor.int64Type,
  window.muon.executor.uint64Type,
  window.muon.executor.float32Type,
  window.muon.executor.float64Type,
  window.muon.executor.stringType,
  window.muon.executor.pointerType,
  window.muon.executor.bufferViewType,
  window.muon.executor.usizeType,
];

const run = async (): Promise<void> => {
  const process = await spawn({ command: "node", args: ["--version"] });
  const daemonProcess = await spawn({
    command: "node",
    args: ["daemon.mjs"],
    daemon: true,
  });
  const foregroundProcess = await window.muon.executor.spawn({
    command: "node",
    daemon: false,
  });
  const releaseable: AsyncReleaseable = process;
  const disposable: AsyncDisposable = releaseable;
  const result: MuonExecutorSpawnResult = await process.wait();
  await releaseable.release();
  await daemonProcess.release();
  await foregroundProcess.release();

  // @ts-expect-error daemon only accepts boolean values.
  await spawn({ command: "node", daemon: "true" });

  const library: MuonAdhocLibrary = await loadLibrary("libc.so");
  const mallocSignature: MuonAdhocSignature = {
    argTypes: [usizeType],
    returnType: pointerType,
  };
  const freeSignature: MuonAdhocSignature = {
    argTypes: [pointerType],
    returnType: voidType,
  };
  const addSignature: MuonAdhocSignature = {
    argTypes: [int32Type, int32Type],
    returnType: int32Type,
  };
  const malloc: (
    size: MuonAdhocIntegerValue,
  ) => Promise<MuonNativePointer> = await library.getFunction(
    "malloc",
    mallocSignature,
  );
  const free: (p: MuonNativePointer) => Promise<void> =
    await library.getFunction("free", freeSignature);
  const add: (a: number, b: number) => Promise<number> =
    await library.getFunction("add", addSignature);
  const pointerValue = await malloc(123n);
  await free(pointerValue);
  await library.release();
  void disposable;
  void result;
  void add;
};
void globalTypeDescriptors;
void typeDescriptors;
void run;
`,
        ["muon-ui"],
      ),
    ).resolves.toBeUndefined();
  });

  it("provides application config types for simple and validate modes", async () => {
    await expect(
      runTypeScriptConsumer(
        `import { getConfigValues } from "muon:environments";

const fromWindow: Promise<Record<string, string>> =
  window.muon.environments.getConfigValues();
const fromModule: Promise<Record<string, string>> = getConfigValues();

void fromWindow;
void fromModule;
`,
        ["muon-ui"],
      ),
    ).resolves.toBeUndefined();
  });

  it("provides backend-discriminated runtime information types", async () => {
    await expect(
      runTypeScriptConsumer(
        `import type {} from "muon-ui";

const inspectRuntime = async (): Promise<string> => {
  const runtime = await window.muon.environments.getRuntimeInfo();
  if (runtime.backend === "cef") {
    const version: string = runtime.cefRuntime.version;
    // @ts-expect-error Android application metadata is not present on CEF.
    void runtime.applicationId;
    return version;
  }
  const applicationId: string = runtime.applicationId;
  const provider: string = runtime.webViewPackage;
  // @ts-expect-error CEF runtime metadata is not present on Android.
  void runtime.cefRuntime;
  return applicationId + ":" + provider;
};

void inspectRuntime;
`,
        ["muon-ui"],
      ),
    ).resolves.toBeUndefined();
  });

  it("provides the Vite plugin with separated muon and CEF paths", async () => {
    await expect(
      runTypeScriptConsumer(`import muon from "muon-ui/vite";

const defaultPlugin = muon();
const plugin = muon({
  muonPath: "../core/cef/.run/dev-linux-amd64-debug",
  cefPath: "../core/cef/.cef/cef_binary_fake_linux64_minimal",
  open: false,
  enableDebugger: false,
  exitWithServer: false,
  dev: {
    config: {
      apiBaseUrl: "/api",
      environmentName: "vite-development",
    },
  },
  build: {
    targets: ["linux-amd64"],
    iconPath: "icons/app.png",
    windowsResource: {
      iconPath: "icons/app.png",
      productName: "Package Test App",
      fileDescription: "Package test app",
      companyName: "muon Tester",
      version: "1.2.3",
      copyright: "Copyright muon Tester",
      language: 1033,
      codePage: 1200,
    },
    linuxDesktop: {
      desktopId: "com.example.PackageTest",
      name: "Package Test App",
      comment: "Package test app",
      iconPath: "icons/app.png",
      categories: ["Utility", "Development"],
      startupNotify: true,
    },
  },
});
const explicitOpenPlugin = muon({ open: true });
void defaultPlugin;
void plugin;
void explicitOpenPlugin;
`),
    ).resolves.toBeUndefined();
  });

  it("resolves the root package import at runtime", async () => {
    await expect(
      runJavaScriptConsumer(`import "muon-ui";\n`, "mjs"),
    ).resolves.toBeUndefined();
    await expect(
      runJavaScriptConsumer(`require("muon-ui");\n`, "cjs"),
    ).resolves.toBeUndefined();
  });

  it.each(["cjs", "android-host"])(
    "builds loadable %s Node.js modules without losing import metadata",
    async (mode) => {
      await mkdir(resolve(".build"), { recursive: true });
      const output = await mkdtemp(resolve(".build/node-package-"));
      cleanupDirectories.push(output);
      const built = await execFileAsync(
        process.execPath,
        [
          resolve("../node_modules/vite/bin/vite.js"),
          "build",
          "--mode",
          mode,
          "--outDir",
          output,
        ],
        { maxBuffer: 16 * 1024 * 1024 },
      );
      expect(`${built.stdout}\n${built.stderr}`).not.toContain(
        "EMPTY_IMPORT_META",
      );
      const loaded = await execFileAsync(process.execPath, [
        "-e",
        mode === "cjs"
          ? "process.stdout.write(typeof require(process.argv[1]));"
          : "process.stdout.write(typeof require(process.argv[1]).buildAndroidApplication);",
        join(output, mode === "cjs" ? "vite.cjs" : "index.cjs"),
      ]);
      expect(loaded.stdout).toBe("function");
    },
  );
});
