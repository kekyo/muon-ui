// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { basename, join, resolve, win32 } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

import { saveDiagnostics, type RemoteAgent } from "agent-rover";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createConnection } from "@playwright/mcp";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { discoverWindowsTestNetwork } from "../../core/cef-test/plugin-e2e/windows-network.js";

import type { MuonDesktopTarget as MuonBuildTarget } from "../common/targets.js";
import {
  createMuonLauncherEmbeddedConfigSlot,
  createMuonEmbeddedConfigSlot,
} from "../cef/embed-config.js";
import { packMuonApp } from "../common/pack.js";
import {
  getMuonTargetDescriptor,
  getMuonTargetRuntimeAppId,
} from "../common/targets.js";

import {
  connectWindowsE2eAgent,
  resolveWindowsE2eEnvironment,
  type WindowsE2eEnvironment,
} from "../../scripts/windows-e2e-environment.js";

const execFileAsync = promisify(execFile);
const windowsPowerShellPath = String.raw`C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe`;
const localCleanupDirectories: string[] = [];

interface WindowsCommandResult {
  exitCode: number | null;
  stderr: string;
  stdout: string;
}

interface WindowsNsisInstallIdentity {
  displayName: string;
  installDirectoryName: string;
  runtimeAppId: string;
}

interface MuonPackCliJsonResult {
  artifacts: readonly {
    path: string;
    target: string;
    type: string;
  }[];
}

const createTemporaryDirectory = async (prefix: string): Promise<string> => {
  const directory = await mkdtemp(join(tmpdir(), prefix));
  localCleanupDirectories.push(directory);
  return directory;
};

const expectMakensisAvailable = async (): Promise<void> => {
  try {
    await execFileAsync("makensis", ["-VERSION"]);
  } catch (error) {
    throw new Error(
      `makensis is required on PATH for Windows NSIS e2e: ${String(error)}`,
    );
  }
};

const writeExecutable = async (
  path: string,
  content: Buffer | string,
): Promise<void> => {
  await mkdir(join(path, ".."), { recursive: true });
  await writeFile(path, content);
  await chmod(path, 0o755);
};

const joinWindowsPath = (...paths: string[]): string => win32.join(...paths);

const quotePowerShellString = (value: string): string =>
  `'${value.replaceAll("'", "''")}'`;

const writeRemoteFile = async (
  agent: RemoteAgent,
  path: string,
  content: Buffer | string,
): Promise<void> => {
  await agent.files.mkdir(win32.dirname(path), { recursive: true });
  await agent.files.writeFile(
    path,
    Buffer.isBuffer(content) ? content : Buffer.from(content),
  );
};

const writeRemoteTextFile = async (
  agent: RemoteAgent,
  path: string,
  content: string,
): Promise<void> => {
  await writeRemoteFile(agent, path, content);
};

const copyLocalFileToRemote = async (
  agent: RemoteAgent,
  localPath: string,
  remotePath: string,
): Promise<void> => {
  await writeRemoteFile(agent, remotePath, await readFile(localPath));
};

const copyLocalDirectoryToRemote = async (
  agent: RemoteAgent,
  localDirectory: string,
  remoteDirectory: string,
): Promise<void> => {
  await agent.files.syncDirectory({
    checksum: "sha256",
    localPath: localDirectory,
    mode: "mirror",
    remotePath: remoteDirectory,
  });
};

const runWindowsProcess = async (
  agent: RemoteAgent,
  remoteDirectory: string,
  label: string,
  commandPath: string,
  commandArguments: readonly string[],
  timeoutMs: number,
): Promise<WindowsCommandResult> => {
  const processInfo = await agent.processes.launchManaged({
    arguments: commandArguments,
    captureStderr: true,
    captureStdout: true,
    createNoWindow: true,
    path: commandPath,
    workingDirectory: remoteDirectory,
  });
  try {
    const snapshot = await processInfo.waitForExit({
      intervalMs: 250,
      timeoutMs,
    });
    return {
      exitCode: snapshot.root.exitCode,
      stderr: await processInfo.stderrText(),
      stdout: await processInfo.stdoutText(),
    };
  } finally {
    await processInfo.releaseAsync();
  }
};

const runWindowsPowerShell = async (
  agent: RemoteAgent,
  remoteDirectory: string,
  label: string,
  script: string,
  timeoutMs: number,
): Promise<WindowsCommandResult> => {
  const scriptPath = joinWindowsPath(remoteDirectory, `${label}.ps1`);
  await agent.files.writeFile(
    scriptPath,
    Buffer.concat([
      Buffer.from([0xef, 0xbb, 0xbf]),
      Buffer.from(
        "[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)\n",
      ),
      Buffer.from(script),
    ]),
  );
  return await runWindowsProcess(
    agent,
    remoteDirectory,
    label,
    windowsPowerShellPath,
    ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", scriptPath],
    timeoutMs,
  );
};

const isWindowsCommandSucceeded = (result: WindowsCommandResult): boolean =>
  result.exitCode === 0 ||
  (result.exitCode === null && result.stderr.trim() === "");

const expectWindowsCommandSucceeded = (
  result: WindowsCommandResult,
  label: string,
): void => {
  expect(
    isWindowsCommandSucceeded(result),
    `${label} failed.\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`,
  ).toBe(true);
};

const writeRemoteSharpStub = async (
  agent: RemoteAgent,
  remoteNodeModulesDirectory: string,
): Promise<void> => {
  const sharpDirectory = joinWindowsPath(remoteNodeModulesDirectory, "sharp");
  await writeRemoteTextFile(
    agent,
    joinWindowsPath(sharpDirectory, "package.json"),
    `${JSON.stringify({ name: "sharp", version: "0.0.0", main: "index.js" }, null, 2)}\n`,
  );
  await writeRemoteTextFile(
    agent,
    joinWindowsPath(sharpDirectory, "index.js"),
    [
      "module.exports = (input) => {",
      "  const source = Buffer.isBuffer(input) ? Buffer.from(input) : Buffer.from(input ?? []);",
      "  let width = 256;",
      "  let height = 256;",
      "  const chain = {",
      "    metadata: async () => ({ format: 'png' }),",
      "    resize: (nextWidth, nextHeight) => {",
      "      width = Number(nextWidth) || width;",
      "      height = Number(nextHeight) || height;",
      "      return chain;",
      "    },",
      "    ensureAlpha: () => chain,",
      "    png: () => chain,",
      "    raw: () => chain,",
      "    toBuffer: async (options) => {",
      "      if (options?.resolveWithObject === true) {",
      "        return {",
      "          data: Buffer.alloc(width * height * 4),",
      "          info: { width, height, channels: 4 },",
      "        };",
      "      }",
      "      return source;",
      "    },",
      "  };",
      "  return chain;",
      "};",
      "",
    ].join("\n"),
  );
};

const stageRemoteMuonPackCli = async (
  agent: RemoteAgent,
  remoteDirectory: string,
): Promise<void> => {
  const remoteNodeModulesDirectory = joinWindowsPath(
    remoteDirectory,
    "node_modules",
  );
  const remoteMuonUiDirectory = joinWindowsPath(
    remoteNodeModulesDirectory,
    "muon-ui",
  );
  await writeRemoteTextFile(
    agent,
    joinWindowsPath(remoteMuonUiDirectory, "package.json"),
    `${JSON.stringify(
      {
        name: "muon-ui",
        version: "0.0.0",
        type: "module",
        bin: { muon: "./dist/cli.cjs" },
      },
      null,
      2,
    )}\n`,
  );
  await copyLocalDirectoryToRemote(
    agent,
    resolve("dist"),
    joinWindowsPath(remoteMuonUiDirectory, "dist"),
  );
  for (const packageName of [
    "adm-zip",
    "chokidar",
    "commander",
    "funcity",
    "readdirp",
    "tar-vern",
  ] as const) {
    await copyLocalDirectoryToRemote(
      agent,
      resolve("..", "node_modules", packageName),
      joinWindowsPath(remoteNodeModulesDirectory, packageName),
    );
  }
  await writeRemoteSharpStub(agent, remoteNodeModulesDirectory);
};

const createRemotePlainAssetsProject = async (
  agent: RemoteAgent,
  remoteDirectory: string,
  packageName: string,
): Promise<void> => {
  await writeRemoteTextFile(
    agent,
    joinWindowsPath(remoteDirectory, "package.json"),
    `${JSON.stringify(
      {
        author: "muon Tester",
        description: "muon pack Windows e2e sample",
        name: packageName,
        version: "1.2.3",
      },
      null,
      2,
    )}\n`,
  );
  await writeRemoteTextFile(
    agent,
    joinWindowsPath(remoteDirectory, "assets", "index.html"),
    "<!doctype html><title>windows pack e2e</title>",
  );
  await writeRemoteTextFile(
    agent,
    joinWindowsPath(remoteDirectory, "muon.json"),
    `${JSON.stringify({ network: { allow: ["asset://main/**"] } }, null, 2)}\n`,
  );
};

const createRemoteFakeLinuxPackageDist = async (
  agent: RemoteAgent,
  remoteDirectory: string,
): Promise<string> => {
  const target: MuonBuildTarget = "linux-amd64";
  const descriptor = getMuonTargetDescriptor(target);
  const packageDirectory = joinWindowsPath(remoteDirectory, "package-dist");
  const runtimeDirectory = joinWindowsPath(packageDirectory, "runtime", target);
  const nativeDirectory = joinWindowsPath(packageDirectory, "native", target);
  await writeRemoteFile(
    agent,
    joinWindowsPath(runtimeDirectory, descriptor.runtimeExecutableName),
    Buffer.concat([
      Buffer.from("core prefix\n"),
      createMuonEmbeddedConfigSlot(),
      Buffer.from("\ncore suffix\n"),
    ]),
  );
  for (const fileName of [
    ...descriptor.runtimeLibraryNames,
    "muon-service-host.exe",
  ]) {
    await writeRemoteTextFile(
      agent,
      joinWindowsPath(runtimeDirectory, fileName),
      `${fileName}\n`,
    );
  }
  await writeRemoteTextFile(
    agent,
    joinWindowsPath(runtimeDirectory, "CREDITS.md"),
    "notices\n",
  );
  await writeRemoteFile(
    agent,
    joinWindowsPath(nativeDirectory, descriptor.launcherExecutableName),
    Buffer.concat([
      Buffer.from("launcher prefix\n"),
      createMuonLauncherEmbeddedConfigSlot(),
      Buffer.from("\nlauncher suffix\n"),
    ]),
  );
  await copyLocalFileToRemote(
    agent,
    resolve("dist", "native", "muon-256.png"),
    joinWindowsPath(packageDirectory, "native", "muon-256.png"),
  );
  return packageDirectory;
};

const createMuonPackCliScript = (
  packageDirectory: string,
  nodePath: string,
): string => `
$ErrorActionPreference = 'Stop'
$cliPath = Join-Path $PWD 'node_modules\\muon-ui\\dist\\cli.cjs'
$nodePath = ${quotePowerShellString(nodePath)}
$packageDirectory = ${quotePowerShellString(packageDirectory)}
$arguments = @(
  $cliPath,
  'pack',
  '--target',
  'linux-amd64',
  '--json',
  '--package-directory',
  $packageDirectory
)
& $nodePath @arguments
if ($LASTEXITCODE -ne 0) {
  exit $LASTEXITCODE
}
`;

const createFakeMuonPackageDist = async (
  root: string,
  targets: readonly MuonBuildTarget[],
): Promise<string> => {
  const packageDirectory = join(root, "package-dist");
  for (const target of targets) {
    const runtimeDirectory = join(packageDirectory, "runtime", target);
    const nativeDirectory = join(packageDirectory, "native", target);
    await mkdir(runtimeDirectory, { recursive: true });
    await mkdir(nativeDirectory, { recursive: true });
    await writeExecutable(
      join(runtimeDirectory, "muon-core.exe"),
      Buffer.concat([
        Buffer.from("core prefix\n"),
        createMuonEmbeddedConfigSlot(),
        Buffer.from("\ncore suffix\n"),
      ]),
    );
    await writeFile(join(runtimeDirectory, "libmuon-ui.dll"), "ui\n");
    await writeFile(join(runtimeDirectory, "libcardio.dll"), "cardio\n");
    await writeFile(
      join(runtimeDirectory, "muon-service-host.exe"),
      "service host\n",
    );
    await writeFile(join(runtimeDirectory, "CREDITS.md"), "notices\n");
    await writeExecutable(
      join(nativeDirectory, "muon-launcher.exe"),
      Buffer.concat([
        Buffer.from("launcher prefix\n"),
        createMuonLauncherEmbeddedConfigSlot(),
        Buffer.from("\nlauncher suffix\n"),
      ]),
    );
  }
  return packageDirectory;
};

const createWindowsNsisInstallIdentity = (
  packageName: string,
  appId: string,
  target: MuonBuildTarget,
): WindowsNsisInstallIdentity => {
  const descriptor = getMuonTargetDescriptor(target);
  if (descriptor.os !== "windows") {
    throw new Error(`Unsupported NSIS e2e target: ${target}`);
  }
  return {
    displayName: `${packageName} (${descriptor.arch})`,
    installDirectoryName: `${packageName}-${descriptor.arch}`,
    runtimeAppId: getMuonTargetRuntimeAppId(appId, target),
  };
};

const createPowerShellIdentityObjects = (
  identities: readonly WindowsNsisInstallIdentity[],
): string =>
  identities
    .map(
      (identity) =>
        `[pscustomobject]@{ DisplayName = ${quotePowerShellString(identity.displayName)}; InstallDirectoryName = ${quotePowerShellString(identity.installDirectoryName)}; RuntimeAppId = ${quotePowerShellString(identity.runtimeAppId)} }`,
    )
    .join(",\n");

const writeViteProject = async (
  root: string,
  packageDirectory: string,
  targets: readonly MuonBuildTarget[],
  packageName: string,
): Promise<void> => {
  const vitePluginUrl = pathToFileURL(resolve("dist", "vite.mjs")).href;
  await writeFile(
    join(root, "package.json"),
    `${JSON.stringify(
      {
        author: "muon Tester",
        description: "muon NSIS e2e sample",
        name: packageName,
        type: "module",
        version: "1.2.3",
      },
      null,
      2,
    )}\n`,
  );
  await writeFile(
    join(root, "index.html"),
    '<!doctype html><title>nsis e2e</title><script type="module" src="/src/main.ts"></script>',
  );
  await mkdir(join(root, "src"), { recursive: true });
  await writeFile(
    join(root, "src", "main.ts"),
    "document.body.textContent = 'nsis e2e';\n",
  );
  await writeFile(
    join(root, "muon.json"),
    `${JSON.stringify({ network: { allow: ["asset://main/**"] } }, null, 2)}\n`,
  );
  await writeFile(
    join(root, "vite.config.mjs"),
    [
      `import muon from ${JSON.stringify(vitePluginUrl)};`,
      "export default {",
      "  build: { outDir: 'web-dist' },",
      "  plugins: [",
      `    muon({ build: { targets: ${JSON.stringify(targets)}, packageDirectory: ${JSON.stringify(packageDirectory)} } }),`,
      "  ],",
      "};",
    ].join("\n"),
  );
};

const createRemoteTestDirectory = async (
  agent: RemoteAgent,
  environment: WindowsE2eEnvironment,
  packageName: string,
): Promise<string> => {
  const remoteDirectory = joinWindowsPath(
    environment.workDir,
    "muon-ui-nsis",
    packageName,
  );
  if (await agent.files.exists(remoteDirectory)) {
    await agent.files.remove(remoteDirectory, { recursive: true });
  }
  await agent.files.mkdir(remoteDirectory, { recursive: true });
  return remoteDirectory;
};

const removeRemoteDirectoryIfExists = async (
  agent: RemoteAgent,
  directory: string,
): Promise<void> => {
  if (await agent.files.exists(directory)) {
    await agent.files.remove(directory, { recursive: true });
  }
};

const createCleanupScript = (
  identities: readonly WindowsNsisInstallIdentity[],
): string => `
$ErrorActionPreference = 'Stop'
Stop-Process -Name SystemSettings -Force -ErrorAction SilentlyContinue
$identities = @(
${createPowerShellIdentityObjects(identities)}
)
foreach ($identity in $identities) {
  $installDir = Join-Path $env:LOCALAPPDATA ('Programs\\' + $identity.InstallDirectoryName)
  $stateDir = Join-Path $env:LOCALAPPDATA $identity.RuntimeAppId
  $shortcutPath = Join-Path $env:APPDATA ('Microsoft\\Windows\\Start Menu\\Programs\\' + $identity.DisplayName + '.lnk')
  $registryPath = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\' + $identity.RuntimeAppId
  $uninstaller = Join-Path $installDir 'Uninstall.exe'
  if (Test-Path -LiteralPath $uninstaller) {
    $process = Start-Process -FilePath $uninstaller -ArgumentList '/S' -Wait -PassThru
    if ($process.ExitCode -ne 0) {
      Write-Output ('cleanup uninstaller exited with ' + $process.ExitCode)
    }
  }
  Remove-Item -LiteralPath $registryPath -Recurse -Force -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath $shortcutPath -Force -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath $installDir -Recurse -Force -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath $stateDir -Recurse -Force -ErrorAction SilentlyContinue
}
`;

const createInstallStateAssertionScript = (
  identities: readonly WindowsNsisInstallIdentity[],
): string => `
$ErrorActionPreference = 'Stop'
$identities = @(
${createPowerShellIdentityObjects(identities)}
)
$errors = New-Object System.Collections.Generic.List[string]
foreach ($identity in $identities) {
  $installDir = Join-Path $env:LOCALAPPDATA ('Programs\\' + $identity.InstallDirectoryName)
  $shortcutPath = Join-Path $env:APPDATA ('Microsoft\\Windows\\Start Menu\\Programs\\' + $identity.DisplayName + '.lnk')
  $registryPath = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\' + $identity.RuntimeAppId
  if (-not (Test-Path -LiteralPath $installDir)) {
    $errors.Add('install directory is missing: ' + $installDir)
  }
  if (-not (Test-Path -LiteralPath $shortcutPath)) {
    $errors.Add('start menu shortcut is missing: ' + $shortcutPath)
  }
  if (-not (Test-Path -LiteralPath $registryPath)) {
    $errors.Add('registry key is missing: ' + $registryPath)
  } else {
    $displayName = (Get-ItemProperty -LiteralPath $registryPath).DisplayName
    if ($displayName -ne $identity.DisplayName) {
      $errors.Add('registry DisplayName mismatch: ' + $displayName)
    }
  }
}
if ($errors.Count -gt 0) {
  $errors | ForEach-Object { Write-Error $_ }
  exit 1
}
Write-Output 'installed'
`;

const createInstallerScript = (installerPath: string): string => `
$ErrorActionPreference = 'Stop'
$installerPath = ${quotePowerShellString(installerPath)}
$process = Start-Process -FilePath $installerPath -ArgumentList '/S' -Wait -PassThru
if ($null -ne $process.ExitCode -and $process.ExitCode -ne 0) {
  Write-Error ('installer exited with ' + $process.ExitCode)
  exit $process.ExitCode
}
Write-Output 'installer completed'
`;

const createRemovalStateAssertionScript = (
  removed: WindowsNsisInstallIdentity,
  remaining: WindowsNsisInstallIdentity,
): string => `
$ErrorActionPreference = 'Stop'
$removed = ${createPowerShellIdentityObjects([removed])}
$remaining = ${createPowerShellIdentityObjects([remaining])}
$installDir = Join-Path $env:LOCALAPPDATA ('Programs\\' + $removed.InstallDirectoryName)
$stateDir = Join-Path $env:LOCALAPPDATA $removed.RuntimeAppId
$shortcutPath = Join-Path $env:APPDATA ('Microsoft\\Windows\\Start Menu\\Programs\\' + $removed.DisplayName + '.lnk')
$registryPath = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\' + $removed.RuntimeAppId
$remainingInstallDir = Join-Path $env:LOCALAPPDATA ('Programs\\' + $remaining.InstallDirectoryName)
$remainingRegistryPath = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\' + $remaining.RuntimeAppId
$errors = New-Object System.Collections.Generic.List[string]
if (Test-Path -LiteralPath $installDir) {
  $errors.Add('install directory still exists: ' + $installDir)
}
if (Test-Path -LiteralPath $shortcutPath) {
  $errors.Add('start menu shortcut still exists: ' + $shortcutPath)
}
if (Test-Path -LiteralPath $registryPath) {
  $errors.Add('registry key still exists: ' + $registryPath)
}
if (Test-Path -LiteralPath $stateDir) {
  $errors.Add('runtime state directory still exists: ' + $stateDir)
}
if (-not (Test-Path -LiteralPath $remainingInstallDir)) {
  $errors.Add('remaining install directory is missing: ' + $remainingInstallDir)
}
if (-not (Test-Path -LiteralPath $remainingRegistryPath)) {
  $errors.Add('remaining registry key is missing: ' + $remainingRegistryPath)
}
if ($errors.Count -gt 0) {
  $errors | ForEach-Object { Write-Error $_ }
  exit 1
}
Write-Output 'removed'
`;

const createRuntimeStateFixtureScript = (appId: string): string => `
$ErrorActionPreference = 'Stop'
$appId = ${quotePowerShellString(appId)}
$stateDir = Join-Path $env:LOCALAPPDATA $appId
$targetStateDir = Join-Path $stateDir 'runtime'
New-Item -ItemType Directory -Force -Path $targetStateDir | Out-Null
Set-Content -LiteralPath (Join-Path $targetStateDir 'state.txt') -Value 'state' -Encoding UTF8
Write-Output 'runtime state fixture created'
`;

const createSettingsUninstallScript = (
  identity: WindowsNsisInstallIdentity,
): string => `
$ErrorActionPreference = 'Stop'
$displayName = ${quotePowerShellString(identity.displayName)}
$installDirectoryName = ${quotePowerShellString(identity.installDirectoryName)}
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -AssemblyName System.Windows.Forms
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class MuonMouse {
  [DllImport("user32.dll")]
  public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")]
  public static extern void mouse_event(uint dwFlags, uint dx, uint dy, uint dwData, UIntPtr dwExtraInfo);
}
'@
$automationRoot = [System.Windows.Automation.AutomationElement]::RootElement
$conditionTrue = [System.Windows.Automation.Condition]::TrueCondition
$controlTypeButton = [System.Windows.Automation.ControlType]::Button
$controlTypeEdit = [System.Windows.Automation.ControlType]::Edit
$controlTypeMenuItem = [System.Windows.Automation.ControlType]::MenuItem
$invokePatternId = [System.Windows.Automation.InvokePattern]::Pattern
$processIdProperty = [System.Windows.Automation.AutomationElement]::ProcessIdProperty
$treeScopeChildren = [System.Windows.Automation.TreeScope]::Children
$treeScopeDescendants = [System.Windows.Automation.TreeScope]::Descendants
$valuePatternId = [System.Windows.Automation.ValuePattern]::Pattern

function Wait-Until([scriptblock] $operation, [int] $timeoutMs, [string] $message) {
  $deadline = [DateTime]::UtcNow.AddMilliseconds($timeoutMs)
  while ([DateTime]::UtcNow -lt $deadline) {
    $result = & $operation
    if ($null -ne $result -and $false -ne $result) {
      return $result
    }
    Start-Sleep -Milliseconds 200
  }
  throw $message
}

function Test-VisibleElement($element) {
  if ($null -eq $element) {
    return $false
  }
  $rectangle = $element.Current.BoundingRectangle
  return (-not $element.Current.IsOffscreen) -and $rectangle.Width -gt 1 -and $rectangle.Height -gt 1
}

function Get-ElementCenterX($element) {
  $rectangle = $element.Current.BoundingRectangle
  return $rectangle.X + ($rectangle.Width / 2)
}

function Get-ElementCenterY($element) {
  $rectangle = $element.Current.BoundingRectangle
  return $rectangle.Y + ($rectangle.Height / 2)
}

function Get-SettingsWindow() {
  $processes = @(Get-Process -Name SystemSettings -ErrorAction SilentlyContinue)
  foreach ($process in $processes) {
    $propertyCondition = New-Object System.Windows.Automation.PropertyCondition($processIdProperty, $process.Id)
    $windows = @($automationRoot.FindAll($treeScopeChildren, $propertyCondition))
    foreach ($window in $windows) {
      if (Test-VisibleElement $window) {
        return $window
      }
    }
  }
  $topLevelWindows = @($automationRoot.FindAll($treeScopeChildren, $conditionTrue))
  foreach ($window in $topLevelWindows) {
    if ((Test-VisibleElement $window) -and ($window.Current.Name -match 'Settings|設定')) {
      return $window
    }
  }
  return $null
}

function Get-VisibleDescendants($root) {
  $items = @($root.FindAll($treeScopeDescendants, $conditionTrue))
  return @($items | Where-Object { Test-VisibleElement $_ })
}

function Click-Element($element) {
  if ($null -eq $element) {
    throw 'Cannot click a missing UI element.'
  }
  try {
    $element.SetFocus()
  } catch {
  }
  $rectangle = $element.Current.BoundingRectangle
  $x = [int] ($rectangle.X + ($rectangle.Width / 2))
  $y = [int] ($rectangle.Y + ($rectangle.Height / 2))
  [void] [MuonMouse]::SetCursorPos($x, $y)
  [MuonMouse]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 50
  [MuonMouse]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
}

function Invoke-Element($element) {
  if ($null -eq $element) {
    throw 'Cannot invoke a missing UI element.'
  }
  $pattern = $null
  if ($element.TryGetCurrentPattern($invokePatternId, [ref] $pattern)) {
    $pattern.Invoke()
    return
  }
  Click-Element $element
}

function Test-NamePattern($name, [string[]] $patterns) {
  foreach ($pattern in $patterns) {
    if ($name -match $pattern) {
      return $true
    }
  }
  return $false
}

function Find-SearchAppsEdit($window) {
  $searchPatterns = @('Search apps', 'search.*apps', 'apps.*search', 'アプリ.*検索', '検索.*アプリ')
  $edits = @(Get-VisibleDescendants $window | Where-Object { $_.Current.ControlType -eq $controlTypeEdit })
  # The app filter can be named only "Search" while Settings also has a global search box.
  $appFilters = @($edits | Where-Object { $_.Current.AutomationId -eq 'SystemSettings_StorageSense_AppSizesListFilter_DisplayStringValue' })
  if ($appFilters.Count -gt 0) {
    return $appFilters[0]
  }
  $named = @($edits | Where-Object { Test-NamePattern $_.Current.Name $searchPatterns })
  if ($named.Count -gt 0) {
    return $named[0]
  }
  return $null
}

function Set-EditValue($edit, [string] $value) {
  $edit.SetFocus()
  $pattern = $null
  if ($edit.TryGetCurrentPattern($valuePatternId, [ref] $pattern)) {
    $pattern.SetValue($value)
    return
  }
  [System.Windows.Forms.SendKeys]::SendWait('^a')
  [System.Windows.Forms.SendKeys]::SendWait($value)
}

function Find-AppNameElement($window) {
  $items = Get-VisibleDescendants $window
  $exact = @($items | Where-Object { $_.Current.Name -eq $displayName })
  if ($exact.Count -gt 0) {
    return $exact[0]
  }
  $contains = @($items | Where-Object { $_.Current.Name -like ('*' + $displayName + '*') })
  if ($contains.Count -gt 0) {
    return $contains[0]
  }
  return $null
}

function Find-MoreOptionsButton($window, $appElement) {
  $appCenterX = Get-ElementCenterX $appElement
  $appCenterY = Get-ElementCenterY $appElement
  $buttons = @(Get-VisibleDescendants $window | Where-Object { $_.Current.ControlType -eq $controlTypeButton })
  $named = @($buttons | Where-Object {
    (Test-NamePattern $_.Current.Name @('More options', 'その他のオプション', '詳細', 'オプション')) -and
      ([Math]::Abs((Get-ElementCenterY $_) - $appCenterY) -lt 120)
  } | Sort-Object { Get-ElementCenterX $_ } -Descending)
  if ($named.Count -gt 0) {
    return $named[0]
  }
  $near = @($buttons | Where-Object {
    (Get-ElementCenterX $_) -gt $appCenterX -and
      ([Math]::Abs((Get-ElementCenterY $_) - $appCenterY) -lt 120)
  } | Sort-Object { Get-ElementCenterX $_ } -Descending)
  if ($near.Count -gt 0) {
    return $near[0]
  }
  return $null
}

function Find-NamedControl([string[]] $patterns, $acceptedControlTypes) {
  $items = Get-VisibleDescendants $automationRoot
  $matches = @($items | Where-Object {
    (Test-NamePattern $_.Current.Name $patterns) -and
      ($acceptedControlTypes -contains $_.Current.ControlType)
  })
  if ($matches.Count -gt 0) {
    return $matches[0]
  }
  return $null
}

Stop-Process -Name SystemSettings -Force -ErrorAction SilentlyContinue
Start-Process -FilePath 'explorer.exe' -ArgumentList 'ms-settings:appsfeatures'
$window = Wait-Until { Get-SettingsWindow } 30000 'Timed out waiting for Windows Settings.'
try {
  $window.SetFocus()
} catch {
}
Start-Sleep -Milliseconds 1200
$search = Wait-Until { Find-SearchAppsEdit $window } 30000 'Timed out waiting for the Installed apps search field.'
Set-EditValue $search $displayName
Start-Sleep -Milliseconds 1200
$appElement = Wait-Until { Find-AppNameElement $window } 30000 ('Timed out waiting for installed app in Settings: ' + $displayName)
$moreOptions = Wait-Until { Find-MoreOptionsButton $window $appElement } 30000 'Timed out waiting for the app options button.'
Invoke-Element $moreOptions
Start-Sleep -Milliseconds 500
$uninstallMenuItem = Wait-Until {
  Find-NamedControl @('^Uninstall$', '^アンインストール$') @($controlTypeMenuItem, $controlTypeButton)
} 15000 'Timed out waiting for the Settings uninstall menu item.'
Invoke-Element $uninstallMenuItem
Start-Sleep -Milliseconds 800
$confirmButton = Wait-Until {
  Find-NamedControl @('^Uninstall$', '^アンインストール$') @($controlTypeButton)
} 15000 'Timed out waiting for the Settings uninstall confirmation button.'
Click-Element $confirmButton
$installDir = Join-Path $env:LOCALAPPDATA ('Programs\\' + $installDirectoryName)
$null = Wait-Until { -not (Test-Path -LiteralPath $installDir) } 90000 'Timed out waiting for the app to be removed.'
Stop-Process -Name SystemSettings -Force -ErrorAction SilentlyContinue
[ordered] @{
  clickedConfirm = $true
  clickedOptions = $true
  clickedUninstall = $true
  foundInSettings = $true
} | ConvertTo-Json -Compress
`;

const saveWindowsDiagnostics = async (
  agent: RemoteAgent,
  packageName: string,
): Promise<void> => {
  const diagnosticsDirectory = resolve(
    "test-results",
    "windows-nsis-e2e",
    packageName,
  );
  await mkdir(diagnosticsDirectory, { recursive: true });
  await saveDiagnostics(diagnosticsDirectory, {
    agent,
    captureOptions: {
      includeDescendants: true,
      maxDescendantDepth: 8,
    },
  });
};

const windowsE2eEnvironment = resolveWindowsE2eEnvironment(process.env);
const connection = await connectWindowsE2eAgent(windowsE2eEnvironment);
const describeWindowsNsis =
  connection.status === "connected" ? describe : describe.skip;
const suiteName =
  connection.status === "connected"
    ? "NSIS Windows Settings uninstall e2e"
    : `NSIS Windows Settings uninstall e2e (${connection.reason})`;

const windowsAgent =
  connection.status === "connected" ? connection.agent : undefined;

if (connection.status === "skip") {
  process.stderr.write(`Skipping ${suiteName}\n`);
}

if (windowsAgent !== undefined) {
  vi.setConfig({
    hookTimeout: 300000,
    testTimeout: 300000,
  });
}

afterEach(async () => {
  for (const directory of localCleanupDirectories.splice(0)) {
    await rm(directory, { recursive: true, force: true });
  }
});

afterAll(async () => {
  await windowsAgent?.release();
});

describeWindowsNsis(suiteName, { concurrent: false }, () => {
  it.each(["windows-i686", "windows-amd64"] as const)(
    "owns notification launch registration across updates and old-path uninstall (%s)",
    async (target) => {
      if (windowsAgent === undefined)
        throw new Error("Windows e2e environment is not configured.");
      const agent = windowsAgent;
      const suffix = randomUUID().replaceAll("-", "").slice(0, 12);
      const packageName = `muon-notification-install-${suffix}`;
      const appId = `dev.muon.notificationtest.install.${suffix}`;
      const identity = createWindowsNsisInstallIdentity(
        packageName,
        appId,
        target,
      );
      const localRoot = await createTemporaryDirectory(
        "muon-notification-install-",
      );
      const remoteRoot = await createRemoteTestDirectory(
        agent,
        windowsE2eEnvironment,
        packageName,
      );
      const packageDirectory = await createFakeMuonPackageDist(localRoot, [
        target,
      ]);
      // Keep packing small while exercising the real launcher's early
      // maintenance entry. No runtime initialization is needed for uninstall.
      await writeExecutable(
        join(packageDirectory, "native", target, "muon-launcher.exe"),
        await readFile(
          resolve("..", "builder", `dist-${target}`, "muon-launcher.exe"),
        ),
      );
      await writeViteProject(
        localRoot,
        packageDirectory,
        [target],
        packageName,
      );
      await writeFile(
        join(localRoot, "muon.json"),
        JSON.stringify({ notifications: { enabled: true } }),
      );
      const firstPath = joinWindowsPath(remoteRoot, "installed 日本語");
      const nextPath = joinWindowsPath(remoteRoot, "updated 日本語");
      let clsid = "";
      const run = async (label: string, script: string): Promise<string> => {
        const result = await runWindowsPowerShell(
          agent,
          remoteRoot,
          label,
          `$ErrorActionPreference='Stop'\n${script}`,
          90000,
        );
        expectWindowsCommandSucceeded(result, label);
        return result.stdout.trim();
      };
      try {
        const packed = await packMuonApp({
          appId,
          packageName,
          packageVersion: "1.2.3",
          author: "muon Tester",
          environment: process.env,
          packageDirectory,
          root: localRoot,
          targets: [target],
          types: ["nsis"],
        });
        const built = packed.targets[0]!;
        if (built.target === "android")
          throw new Error("Expected desktop package");
        const registration = (
          built.embeddedConfig.launcher as {
            notificationRegistration: { activatorClsid: string };
          }
        ).notificationRegistration;
        clsid = registration.activatorClsid;
        const installer = joinWindowsPath(remoteRoot, "setup.exe");
        await agent.files.writeFile(
          installer,
          await readFile(packed.artifacts[0]!.path),
        );
        const launcherName = basename(built.launcherPath);
        const serverKey = `Software\\Classes\\CLSID\\${clsid}\\LocalServer32`;
        const appKey = `Software\\Classes\\AppUserModelId\\${identity.runtimeAppId}`;
        const registryBase = `[Microsoft.Win32.RegistryKey]::OpenBaseKey([Microsoft.Win32.RegistryHive]::CurrentUser,[Microsoft.Win32.RegistryView]::Registry64)`;
        const assertOwner = async (path: string): Promise<void> => {
          const launcher = joinWindowsPath(path, launcherName);
          const state = JSON.parse(
            await run(
              "read-owner",
              `
$root=${registryBase}
$server=$root.OpenSubKey(${quotePowerShellString(serverKey)})
$app=$root.OpenSubKey(${quotePowerShellString(appKey)})
if($null -eq $server -or $null -eq $app){throw 'Notification launch registration is missing'}
[pscustomobject]@{Owner=$server.GetValue('MuonAppId');Server=$server.GetValue('ServerExecutable');Command=$server.GetValue('');Activator=$app.GetValue('CustomActivator')} | ConvertTo-Json -Compress
$server.Dispose();$app.Dispose();$root.Dispose()
`,
            ),
          ) as Record<string, string>;
          expect(state).toEqual({
            Owner: identity.runtimeAppId,
            Server: launcher,
            Command: `"${launcher}" --muon-notification-activation`,
            Activator: clsid,
          });
        };
        const install = async (path: string): Promise<void> => {
          await run(
            "install-notifications",
            `$app=Start-Process -FilePath ${quotePowerShellString(installer)} -ArgumentList ${quotePowerShellString(`/S /D=${path}`)} -Wait -PassThru; exit $app.ExitCode`,
          );
          await assertOwner(path);
        };
        await install(firstPath);
        const profile = await run(
          "profile",
          `
$profile=Join-Path $env:LOCALAPPDATA ${quotePowerShellString(`${identity.runtimeAppId}\\profile`)}
New-Item -ItemType Directory -Force $profile | Out-Null
[IO.File]::WriteAllText((Join-Path $profile 'notifications.json'),'pending-event-fixture')
Write-Output $profile
`,
        );
        await install(firstPath);
        expect(
          (
            await agent.files.readFile(
              joinWindowsPath(profile, "notifications.json"),
            )
          ).toString(),
        ).toBe("pending-event-fixture");
        await install(nextPath);
        // Run the older uninstaller in place: _?= makes NSIS waitable and
        // prevents its temporary copy from outliving this assertion.
        await run(
          "old-uninstall",
          `$app=Start-Process -FilePath ${quotePowerShellString(joinWindowsPath(firstPath, "Uninstall.exe"))} -ArgumentList ${quotePowerShellString(`/S _?=${firstPath}`)} -Wait -PassThru; exit $app.ExitCode`,
        );
        await assertOwner(nextPath);
        expect(
          (
            await agent.files.readFile(
              joinWindowsPath(profile, "notifications.json"),
            )
          ).toString(),
        ).toBe("pending-event-fixture");
        expect(
          await agent.files.exists(joinWindowsPath(nextPath, launcherName)),
        ).toBe(true);
        const nestedPath = joinWindowsPath(nextPath, "relocated child");
        await install(nestedPath);
        await run(
          "protect-nested-installation",
          `$app=Start-Process -FilePath ${quotePowerShellString(joinWindowsPath(nextPath, "Uninstall.exe"))} -ArgumentList ${quotePowerShellString(`/S _?=${nextPath}`)} -Wait -PassThru; if($app.ExitCode -ne 5){throw ('Expected protected parent uninstall, got '+$app.ExitCode)}`,
        );
        await assertOwner(nestedPath);
        expect(
          await agent.files.exists(joinWindowsPath(nestedPath, launcherName)),
        ).toBe(true);
        await install(nextPath);
        await run(
          "old-nested-uninstall",
          `$app=Start-Process -FilePath ${quotePowerShellString(joinWindowsPath(nestedPath, "Uninstall.exe"))} -ArgumentList ${quotePowerShellString(`/S _?=${nestedPath}`)} -Wait -PassThru; exit $app.ExitCode`,
        );
        await assertOwner(nextPath);
        const maintenance = await runWindowsProcess(
          agent,
          remoteRoot,
          "owned-maintenance",
          joinWindowsPath(nextPath, launcherName),
          ["--muon-notification-clear-history"],
          30000,
        );
        expect(maintenance.exitCode, JSON.stringify(maintenance)).toBe(0);
        await writeFile(
          join(localRoot, "muon.json"),
          JSON.stringify({ notifications: { enabled: false } }),
        );
        const disabled = await packMuonApp({
          appId,
          packageName,
          packageVersion: "1.2.4",
          author: "muon Tester",
          environment: process.env,
          packageDirectory,
          root: localRoot,
          targets: [target],
          types: ["nsis"],
        });
        const disabledInstaller = joinWindowsPath(
          remoteRoot,
          "disabled-setup.exe",
        );
        await agent.files.writeFile(
          disabledInstaller,
          await readFile(disabled.artifacts[0]!.path),
        );
        // Installing another location must leave the currently owned launch
        // registration and application state intact.
        await run(
          "disabled-other-location",
          `$app=Start-Process -FilePath ${quotePowerShellString(disabledInstaller)} -ArgumentList ${quotePowerShellString(`/S /D=${firstPath}`)} -Wait -PassThru; exit $app.ExitCode`,
        );
        await assertOwner(nextPath);
        await install(nextPath);
        await run(
          "disabled-same-location",
          `$app=Start-Process -FilePath ${quotePowerShellString(disabledInstaller)} -ArgumentList ${quotePowerShellString(`/S /D=${nextPath}`)} -Wait -PassThru; exit $app.ExitCode`,
        );
        expect(
          await run(
            "assert-disabled-unregistered",
            `
$root=${registryBase}
if($null -ne $root.OpenSubKey(${quotePowerShellString(serverKey)}) -or $null -ne $root.OpenSubKey(${quotePowerShellString(appKey)})){throw 'Disabled update kept notification launch registration'}
$root.Dispose()
Write-Output 'unregistered'
`,
          ),
        ).toBe("unregistered");
        expect(
          (
            await agent.files.readFile(
              joinWindowsPath(profile, "notifications.json"),
            )
          ).toString(),
        ).toBe("pending-event-fixture");
        await run(
          "current-uninstall",
          `$app=Start-Process -FilePath ${quotePowerShellString(joinWindowsPath(nextPath, "Uninstall.exe"))} -ArgumentList ${quotePowerShellString(`/S _?=${nextPath}`)} -Wait -PassThru; exit $app.ExitCode`,
        );
        expect(
          await run(
            "assert-unregistered",
            `
$root=${registryBase}
if($null -ne $root.OpenSubKey(${quotePowerShellString(serverKey)}) -or $null -ne $root.OpenSubKey(${quotePowerShellString(appKey)})){throw 'Owned notification registration remains'}
$root.Dispose()
Write-Output 'unregistered'
`,
          ),
        ).toBe("unregistered");
        expect(await agent.files.exists(profile)).toBe(false);
      } finally {
        await run(
          "cleanup-notification-install",
          `
$root=[Microsoft.Win32.RegistryKey]::OpenBaseKey([Microsoft.Win32.RegistryHive]::CurrentUser,[Microsoft.Win32.RegistryView]::Registry64)
${clsid ? `$root.DeleteSubKeyTree(${quotePowerShellString(`Software\\Classes\\CLSID\\${clsid}`)},$false)` : ""}
$root.DeleteSubKeyTree(${quotePowerShellString(`Software\\Classes\\AppUserModelId\\${identity.runtimeAppId}`)},$false)
$root.Dispose()
Remove-Item -Recurse -Force -ErrorAction SilentlyContinue ('HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\'+${quotePowerShellString(identity.runtimeAppId)})
Remove-Item -Recurse -Force -ErrorAction SilentlyContinue (Join-Path $env:LOCALAPPDATA ${quotePowerShellString(identity.runtimeAppId)})
Remove-Item -Recurse -Force -ErrorAction SilentlyContinue (Join-Path $env:LOCALAPPDATA ${quotePowerShellString(`Programs\\${identity.installDirectoryName}`)})
Remove-Item -Force -ErrorAction SilentlyContinue (Join-Path $env:APPDATA ${quotePowerShellString(`Microsoft\\Windows\\Start Menu\\Programs\\${identity.displayName}.lnk`)})
`,
        );
        await removeRemoteDirectoryIfExists(agent, remoteRoot);
      }
    },
  );

  it.each(["windows-i686", "windows-amd64"] as const)(
    "installs at a short Unicode destination and rejects unsupported paths before writing (%s)",
    async (target) => {
      if (windowsAgent === undefined)
        throw new Error("Windows e2e environment is not configured.");
      await expectMakensisAvailable();
      // The UI build clears dist, so stage the real Windows payload again
      // through the same script used when assembling the distribution.
      await execFileAsync(process.execPath, [
        "scripts/stage-muon-builder.mjs",
        "--target",
        target,
        "--dist",
      ]);
      const suffix = randomUUID().replaceAll("-", "").slice(0, 12);
      const packageName = `muon-nsis-path-${suffix}`;
      const appId = `muon.nsis.path.${suffix}`;
      const identity = createWindowsNsisInstallIdentity(
        packageName,
        appId,
        target,
      );
      const localRoot = await createTemporaryDirectory("muon-nsis-path-");
      const remoteRoot = await createRemoteTestDirectory(
        windowsAgent,
        windowsE2eEnvironment,
        packageName,
      );
      const packageDirectory = resolve("dist");
      await writeViteProject(
        localRoot,
        packageDirectory,
        [target],
        packageName,
      );
      const cdpPort = 19421;
      // An optional local mirror with one compatible official Windows build
      // keeps ordinary installer tests independent of the live catalog.
      const updateCatalog =
        target === "windows-amd64"
          ? process.env.MUON_TEST_WINDOWS_CEF_UPDATE_CATALOG
          : undefined;
      await writeFile(
        join(localRoot, "muon.json"),
        JSON.stringify({
          launcher: {
            cefUpdateMode: "manual",
            defaultVersionPolicy: updateCatalog ? "compat-latest" : "tested",
          },
          network: { allow: ["asset://main/**"] },
          plugin: {
            mode: "simple",
            pages: ["asset://main/**"],
            plugins: [{ name: "internal", allow: ["muon.**"] }],
          },
          browser: { titleBarType: "native" },
          cdp: { enable: true, port: cdpPort },
        }),
      );
      await execFileAsync(
        "make",
        [
          "windows-path-test",
          "windows-path-shortcut",
          `WINDOWS_TARGET=${target}`,
        ],
        { cwd: resolve("../core/cef-test") },
      );
      const fixture = joinWindowsPath(remoteRoot, "fixture.exe");
      const pathTest = joinWindowsPath(remoteRoot, "path-test.exe");
      const shortcutTest = joinWindowsPath(remoteRoot, "path-shortcut.exe");
      for (const [name, path] of [
        ["fixture", fixture],
        ["path-test", pathTest],
        ["path-shortcut", shortcutTest],
      ] as const) {
        await windowsAgent.files.writeFile(
          path,
          await readFile(
            resolve(
              `../core/cef-test/.run/windows-long-path/${target}/${name}.exe`,
            ),
          ),
        );
      }
      const directoryOfLength = (length: number): string => {
        let path = joinWindowsPath(remoteRoot, "data", `日本語😀-${length}`);
        while (length - path.length > 100)
          path = win32.join(path, "p".repeat(70));
        path = win32.join(path, "q".repeat(length - path.length - 1));
        expect(path.length).toBe(length);
        return path;
      };
      const registry = `HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${identity.runtimeAppId}`;
      const shortcutScript = `Join-Path $env:APPDATA ${quotePowerShellString(`Microsoft\\Windows\\Start Menu\\Programs\\${identity.displayName}.lnk`)}`;
      const shortDirectory = directoryOfLength(140);
      try {
        const policy = await runWindowsPowerShell(
          windowsAgent,
          remoteRoot,
          "policy",
          "[pscustomobject]@{ Policy=(Get-ItemProperty 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\FileSystem').LongPathsEnabled; Administrator=([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator) } | ConvertTo-Json -Compress",
          30000,
        );
        expectWindowsCommandSucceeded(policy, "Windows policy");
        expect(JSON.parse(policy.stdout)).toEqual({
          Policy: 0,
          Administrator: false,
        });
        const result = await packMuonApp({
          appId,
          author: "muon Tester",
          environment: process.env,
          packageDirectory,
          packageName,
          packageVersion: "1.2.3",
          includeCef: target === "windows-amd64",
          root: localRoot,
          targets: [target],
          types: ["nsis"],
        });
        const artifact = result.artifacts.find(
          (entry) => entry.type === "nsis" && entry.target === target,
        );
        expect(artifact).toBeDefined();
        const installer = joinWindowsPath(remoteRoot, "setup.exe");
        await windowsAgent.files.writeFile(
          installer,
          await readFile(artifact!.path),
        );
        // A short base may still make the installed launcher exceed MAX_PATH.
        for (const length of [240, 300, 1100]) {
          const destination = directoryOfLength(length);
          const rejected = await runWindowsProcess(
            windowsAgent,
            remoteRoot,
            "unsupported",
            installer,
            ["/S", `/D=${destination}`],
            30000,
          );
          expect(rejected.exitCode, rejected.stderr).toBe(206);
          expectWindowsCommandSucceeded(
            await runWindowsProcess(
              windowsAgent,
              remoteRoot,
              "absent",
              fixture,
              ["absent", "\\\\?\\" + destination],
              30000,
            ),
            "no partial installation",
          );
          const registration = await runWindowsPowerShell(
            windowsAgent,
            remoteRoot,
            "no-registration",
            `[pscustomobject]@{ Registered=(Test-Path -LiteralPath ${quotePowerShellString(registry)}); Shortcut=(Test-Path -LiteralPath (${shortcutScript})) } | ConvertTo-Json -Compress`,
            30000,
          );
          expectWindowsCommandSucceeded(
            registration,
            "no partial registration",
          );
          expect(JSON.parse(registration.stdout)).toEqual({
            Registered: false,
            Shortcut: false,
          });
        }
        expectWindowsCommandSucceeded(
          await runWindowsProcess(
            windowsAgent,
            remoteRoot,
            "install",
            installer,
            ["/S", `/D=${shortDirectory}`],
            30000,
          ),
          "Unicode installation",
        );
        const uninstaller = joinWindowsPath(shortDirectory, "Uninstall.exe");
        for (const executable of [installer, uninstaller]) {
          expectWindowsCommandSucceeded(
            await runWindowsProcess(
              windowsAgent,
              remoteRoot,
              "manifest",
              pathTest,
              ["manifest", executable],
              30000,
            ),
            "installed executable manifest",
          );
        }
        const registered = await runWindowsPowerShell(
          windowsAgent,
          remoteRoot,
          "registered",
          `[pscustomobject]@{ Installed=(Get-ItemProperty -LiteralPath ${quotePowerShellString(registry)}).InstallLocation; Shortcut=(${shortcutScript}); State=(Join-Path $env:LOCALAPPDATA ${quotePowerShellString(identity.runtimeAppId)}) } | ConvertTo-Json -Compress`,
          30000,
        );
        expectWindowsCommandSucceeded(registered, "installed shortcut");
        const installed = JSON.parse(registered.stdout) as {
          Installed: string;
          Shortcut: string;
          State: string;
        };
        expect(installed.Installed).toBe(shortDirectory);
        const launcher = joinWindowsPath(shortDirectory, `${packageName}.exe`);
        expect(await windowsAgent.files.exists(launcher)).toBe(true);
        expectWindowsCommandSucceeded(
          await runWindowsProcess(
            windowsAgent,
            remoteRoot,
            "shortcut",
            shortcutTest,
            [installed.Shortcut, launcher],
            30000,
          ),
          "Unicode shortcut target",
        );
        expect(await windowsAgent.files.exists(installed.State)).toBe(false);
        const remoteCache = joinWindowsPath(remoteRoot, "cache");
        if (target === "windows-amd64") {
          expect(
            await windowsAgent.files.exists(
              joinWindowsPath(shortDirectory, "cef-bundle", "cef.tar.gz"),
            ),
          ).toBe(true);
        } else {
          // Seed the real CEF archive obtained when building this target. The
          // launcher must still verify, extract and prepare a fresh runtime.
          const cmakeCache = await readFile(
            resolve(`../core/cef/.build/dist/${target}/release/CMakeCache.txt`),
            "utf8",
          );
          const archiveName = /^MUON_CEF_PACKAGE:STRING=(.+)$/m
            .exec(cmakeCache)?.[1]
            ?.trim();
          if (!archiveName)
            throw new Error("Build the Windows distribution before NSIS e2e.");
          const localCache =
            process.env.MUON_CACHE_DIR ??
            (process.env.XDG_CACHE_HOME
              ? join(process.env.XDG_CACHE_HOME, "muon")
              : join(homedir(), ".cache", "muon"));
          await writeRemoteFile(
            windowsAgent,
            joinWindowsPath(remoteCache, "artifacts", "cef", archiveName),
            await readFile(join(localCache, "artifacts", "cef", archiveName)),
          );
        }
        await execFileAsync(process.execPath, ["build-windows-cdp-relay.mjs"], {
          cwd: resolve("../core/cef-test"),
        });
        const mirror = joinWindowsPath(remoteRoot, "mirror");
        const catalog = joinWindowsPath(mirror, "catalog.json");
        let updateVersion: string | undefined;
        if (updateCatalog) {
          const contents = await readFile(updateCatalog, "utf8");
          const index = JSON.parse(contents) as {
            windows64: {
              versions: {
                cef_version: string;
                files: { name: string; type: string }[];
              }[];
            };
          };
          expect(index.windows64.versions).toHaveLength(1);
          const build = index.windows64.versions[0]!;
          const archive = build.files.find((file) => file.type === "minimal");
          if (
            !archive ||
            !/^cef_binary_[a-z0-9.+_-]+_windows64_minimal\.tar\.bz2$/iu.test(
              archive.name,
            )
          )
            throw new Error("Expected a Windows minimal CEF archive.");
          updateVersion = build.cef_version;
          await writeRemoteTextFile(windowsAgent, catalog, contents);
          await copyLocalFileToRemote(
            windowsAgent,
            resolve(updateCatalog, "..", archive.name),
            joinWindowsPath(mirror, archive.name),
          );
        }
        const relayPath = joinWindowsPath(remoteRoot, "relay.exe");
        await copyLocalFileToRemote(
          windowsAgent,
          resolve(
            `../core/cef-test/.run/windows-cdp-relay/${target}/muon-cdp-relay.exe`,
          ),
          relayPath,
        );
        const network = await discoverWindowsTestNetwork(
          windowsAgent,
          windowsE2eEnvironment.nodePath,
        );
        const relay = await windowsAgent.processes.launchManaged({
          path: relayPath,
          arguments: ["0", String(cdpPort)],
          captureStdout: true,
          captureStderr: true,
          createNoWindow: true,
        });
        let launched:
          | Awaited<ReturnType<typeof windowsAgent.processes.launchManaged>>
          | undefined;
        try {
          const port = await vi.waitUntil(
            async () => {
              const match = /^MUON_CDP_RELAY_PORT=(\d+)$/m.exec(
                await relay.stdoutText(),
              );
              return match ? Number(match[1]) : false;
            },
            { timeout: 30000, interval: 100 },
          );
          const script = `$ErrorActionPreference = 'Stop'; $app = Start-Process -FilePath ${quotePowerShellString(installed.Shortcut)} -Wait -PassThru; exit $app.ExitCode`;
          let originalVersion: string | undefined;
          let candidateId: string | undefined;
          for (const step of updateCatalog
            ? ["prepare", "schedule", "applied"]
            : ["pinned"]) {
            launched = await windowsAgent.processes.launchManaged({
              path: windowsPowerShellPath,
              arguments: [
                "-NoProfile",
                "-EncodedCommand",
                Buffer.from(script, "utf16le").toString("base64"),
              ],
              workingDirectory: remoteRoot,
              environment: {
                MUON_CACHE_DIR: remoteCache,
                MUON_CEF_CATALOG_URL: catalog,
              },
              captureStdout: true,
              captureStderr: true,
            });
            const endpoint = `http://${network.cdpHost}:${port}`;
            await vi.waitUntil(
              async () => {
                if (!(await launched!.rootSnapshot()).running)
                  throw new Error(
                    `Shortcut launch failed: ${await launched!.stderrText()}`,
                  );
                try {
                  const response = await fetch(endpoint + "/json/list", {
                    signal: AbortSignal.timeout(1000),
                  });
                  const pages = (await response.json()) as { title: string }[];
                  return pages.some((page) => page.title === "nsis e2e");
                } catch {
                  return false;
                }
              },
              { timeout: 120000, interval: 250 },
            );
            const server = await createConnection({
              browser: { cdpEndpoint: endpoint },
            });
            const client = new Client({
              name: "muon-nsis-runtime",
              version: "1.0.0",
            });
            try {
              const [a, b] = InMemoryTransport.createLinkedPair();
              await server.connect(b);
              await client.connect(a);
              const dataPath = joinWindowsPath(
                directoryOfLength(300),
                "配布😀.txt",
              );
              const result = await client.callTool({
                name: "browser_evaluate",
                arguments: {
                  function: `async () => {
                await muon.fs.mkdir(${JSON.stringify(win32.dirname(dataPath))}, {recursive: true});
                await muon.fs.writeFile(${JSON.stringify(dataPath)}, new TextEncoder().encode('日本語😀'));
                const runtime = await muon.environments.getRuntimeInfo();
                const step = ${JSON.stringify(step)};
                const initial = await muon.launcher.getCefUpdateState();
                if (step === 'prepare') {
                  const checked = await muon.launcher.checkCefUpdate();
                  if (checked.phase !== 'available') throw new Error(JSON.stringify(checked));
                  await muon.launcher.prepareCefUpdate(checked.candidate.id);
                  localStorage.setItem("cef-test-id", checked.candidate.id);
                }
                if (step === 'schedule' && initial.phase === 'ready') {
                  await muon.launcher.scheduleCefUpdate(initial.candidate.id);
                }
                return { body: document.body.textContent.trim(),
                  target: runtime.target,
                  version: runtime.cefRuntime.version,
                  original: runtime.cefReference.version,
                  saved: localStorage.getItem("cef-test-id"),
                  initial: initial.phase,
                  update: await muon.launcher.getCefUpdateState(),
                  pid: await muon.environments.getProcessId(),
                  data: new TextDecoder().decode(await muon.fs.readFile(${JSON.stringify(dataPath)})) };
              }`,
                },
              });
              const output = (
                result.content as { type: string; text: string }[]
              )
                .filter((item) => item.type === "text")
                .map((item) => item.text)
                .join("\n");
              expect(result.isError, output).not.toBe(true);
              const match = /### Result\n([\s\S]*?)(?:\n###|$)/u.exec(output);
              expect(match, output).not.toBeNull();
              const value = JSON.parse(match![1]!) as {
                body: string;
                target: string;
                version: string;
                original: string;
                update: { candidate?: { id: string } };
                pid: number;
                data: string;
              };
              expect(value).toMatchObject({
                body: "nsis e2e",
                target,
                update: { mode: "manual", currentVersion: value.version },
                data: "日本語😀",
              });
              if (step === "pinned") {
                expect(value).toMatchObject({ update: { phase: "pinned" } });
              } else if (step === "prepare") {
                originalVersion = value.original;
                candidateId = value.update.candidate?.id;
                expect(candidateId).toBeTruthy();
                expect(value).toMatchObject({
                  initial: "idle",
                  version: originalVersion,
                  update: {
                    phase: "ready",
                    candidate: { version: updateVersion },
                  },
                });
              } else if (step === "schedule") {
                expect(value).toMatchObject({
                  initial: "ready",
                  version: originalVersion,
                  saved: candidateId,
                  update: {
                    phase: "scheduled",
                    candidate: { id: candidateId },
                  },
                });
              } else {
                expect(value).toMatchObject({
                  version: updateVersion,
                  saved: candidateId,
                  update: {
                    lastActivation: { status: "applied", candidateId },
                  },
                });
              }
              const processPath = await runWindowsPowerShell(
                windowsAgent,
                remoteRoot,
                "runtime-process",
                `(Get-Process -Id ${value.pid}).Path | ConvertTo-Json -Compress`,
                30000,
              );
              expectWindowsCommandSucceeded(
                processPath,
                "prepared runtime process",
              );
              expect(JSON.parse(processPath.stdout)).toBe(
                joinWindowsPath(installed.State, "runtime", "muon-core.exe"),
              );
              await client.callTool({
                name: "browser_tabs",
                arguments: { action: "close" },
              });
            } finally {
              await client.close();
              await server.close();
            }
            const exited = await launched.waitForExit({
              timeoutMs: 30000,
              intervalMs: 100,
            });
            expect(exited.root.exitCode, await launched.stderrText()).toBe(0);
            await launched.releaseAsync();
            launched = undefined;
            if (step === "prepare") {
              await removeRemoteDirectoryIfExists(windowsAgent, mirror);
              await removeRemoteDirectoryIfExists(windowsAgent, remoteCache);
            }
          }
        } finally {
          await launched?.releaseAsync();
          await relay.releaseAsync();
        }
        expectWindowsCommandSucceeded(
          await runWindowsProcess(
            windowsAgent,
            remoteRoot,
            "uninstall",
            uninstaller,
            ["/S"],
            30000,
          ),
          "Unicode uninstall",
        );
        await expect
          .poll(async () => await windowsAgent.files.exists(shortDirectory), {
            timeout: 30000,
          })
          .toBe(false);
        expect(await windowsAgent.files.exists(installed.State)).toBe(false);
        const removed = await runWindowsPowerShell(
          windowsAgent,
          remoteRoot,
          "removed",
          `[pscustomobject]@{ Registered=(Test-Path -LiteralPath ${quotePowerShellString(registry)}); Shortcut=(Test-Path -LiteralPath (${shortcutScript})) } | ConvertTo-Json -Compress`,
          30000,
        );
        expectWindowsCommandSucceeded(removed, "removed registration");
        expect(JSON.parse(removed.stdout)).toEqual({
          Registered: false,
          Shortcut: false,
        });
      } finally {
        const uninstaller = joinWindowsPath(shortDirectory, "Uninstall.exe");
        if (await windowsAgent.files.exists(uninstaller)) {
          await runWindowsProcess(
            windowsAgent,
            remoteRoot,
            "cleanup-uninstall",
            uninstaller,
            ["/S"],
            30000,
          );
        }
        await runWindowsPowerShell(
          windowsAgent,
          remoteRoot,
          "cleanup-registration",
          `Remove-Item -LiteralPath ${quotePowerShellString(registry)} -Recurse -Force -ErrorAction SilentlyContinue; Remove-Item -LiteralPath (${shortcutScript}) -Force -ErrorAction SilentlyContinue; Remove-Item -LiteralPath (Join-Path $env:LOCALAPPDATA ${quotePowerShellString(identity.runtimeAppId)}) -Recurse -Force -ErrorAction SilentlyContinue`,
          30000,
        );
        expectWindowsCommandSucceeded(
          await runWindowsProcess(
            windowsAgent,
            remoteRoot,
            "cleanup-data",
            fixture,
            ["remove", "\\\\?\\" + joinWindowsPath(remoteRoot, "data")],
            30000,
          ),
          "native cleanup",
        );
        await removeRemoteDirectoryIfExists(windowsAgent, remoteRoot);
      }
    },
  );

  it("runs muon pack on Windows and skips deb when dpkg-deb is unavailable", async () => {
    if (windowsAgent === undefined) {
      throw new Error("Windows e2e environment is not configured.");
    }

    const capabilities = await windowsAgent.capabilities();
    expect(capabilities.platform).toBe("windows");

    const suffix = randomUUID().replaceAll("-", "").slice(0, 12);
    const packageName = `muon-pack-e2e-${suffix}`;
    const remoteDirectory = await createRemoteTestDirectory(
      windowsAgent,
      windowsE2eEnvironment,
      packageName,
    );

    try {
      await stageRemoteMuonPackCli(windowsAgent, remoteDirectory);
      await createRemotePlainAssetsProject(
        windowsAgent,
        remoteDirectory,
        packageName,
      );
      const packageDirectory = await createRemoteFakeLinuxPackageDist(
        windowsAgent,
        remoteDirectory,
      );
      const result = await runWindowsPowerShell(
        windowsAgent,
        remoteDirectory,
        "muon-pack-linux",
        createMuonPackCliScript(
          packageDirectory,
          windowsE2eEnvironment.nodePath,
        ),
        120000,
      );
      expect(
        result.exitCode === 0 || result.exitCode === null,
        `muon pack failed.\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`,
      ).toBe(true);
      const parsed = JSON.parse(result.stdout.trim()) as MuonPackCliJsonResult;
      expect(
        parsed.artifacts.map(
          (artifact) =>
            `${artifact.type}:${artifact.target}:${win32.basename(artifact.path)}`,
        ),
      ).toEqual([`tar.gz:linux-amd64:${packageName}-1.2.3-linux-amd64.tar.gz`]);
      expect(result.stderr).toContain(
        "Warning: dpkg-deb is not available; skipping deb package for linux-amd64.",
      );
      const [artifact] = parsed.artifacts;
      expect(artifact).toBeDefined();
      await expect(
        windowsAgent.files.exists(artifact?.path ?? ""),
      ).resolves.toBe(true);
      await expect(
        windowsAgent.files.exists(
          joinWindowsPath(
            remoteDirectory,
            "artifacts",
            `${packageName}-1.2.3-amd64.deb`,
          ),
        ),
      ).resolves.toBe(false);
      await expect(
        windowsAgent.files.exists(
          joinWindowsPath(remoteDirectory, "artifacts", "deb"),
        ),
      ).resolves.toBe(false);
    } finally {
      await removeRemoteDirectoryIfExists(windowsAgent, remoteDirectory);
    }
  });

  it("is visible in Windows Settings and can be uninstalled from it", async () => {
    if (windowsAgent === undefined) {
      throw new Error("Windows e2e environment is not configured.");
    }

    await expectMakensisAvailable();

    const capabilities = await windowsAgent.capabilities();
    expect(capabilities.platform).toBe("windows");

    const suffix = randomUUID().replaceAll("-", "").slice(0, 12);
    const packageName = `muon-nsis-e2e-${suffix}`;
    const appId = `muon.nsis.e2e.${suffix}`;
    const windowsI686Identity = createWindowsNsisInstallIdentity(
      packageName,
      appId,
      "windows-i686",
    );
    const windowsAmd64Identity = createWindowsNsisInstallIdentity(
      packageName,
      appId,
      "windows-amd64",
    );
    const identities = [windowsI686Identity, windowsAmd64Identity] as const;
    const localRoot = await createTemporaryDirectory("muon-nsis-e2e-");
    const remoteDirectory = await createRemoteTestDirectory(
      windowsAgent,
      windowsE2eEnvironment,
      packageName,
    );
    const packageDirectory = await createFakeMuonPackageDist(localRoot, [
      "windows-i686",
      "windows-amd64",
    ]);
    await writeViteProject(
      localRoot,
      packageDirectory,
      ["windows-i686", "windows-amd64"],
      packageName,
    );

    await runWindowsPowerShell(
      windowsAgent,
      remoteDirectory,
      "cleanup-before",
      createCleanupScript(identities),
      120000,
    );

    try {
      const result = await packMuonApp({
        appId,
        author: "muon Tester",
        environment: process.env,
        packageDirectory,
        packageName,
        packageVersion: "1.2.3",
        root: localRoot,
        targets: ["windows-i686", "windows-amd64"],
        types: ["nsis"],
      });
      const artifacts = (["windows-i686", "windows-amd64"] as const).map(
        (target) => {
          const artifact = result.artifacts.find(
            (entry) => entry.type === "nsis" && entry.target === target,
          );
          expect(artifact).toBeDefined();
          return artifact;
        },
      );

      for (const artifact of artifacts) {
        const remoteInstallerPath = joinWindowsPath(
          remoteDirectory,
          basename(artifact?.path ?? "setup.exe"),
        );
        await windowsAgent.files.writeFile(
          remoteInstallerPath,
          await readFile(artifact?.path ?? ""),
        );

        const installResult = await runWindowsPowerShell(
          windowsAgent,
          remoteDirectory,
          `installer-${basename(artifact?.path ?? "setup.exe")}`,
          createInstallerScript(remoteInstallerPath),
          180000,
        );
        expectWindowsCommandSucceeded(installResult, "NSIS installer");
      }

      const installStateResult = await runWindowsPowerShell(
        windowsAgent,
        remoteDirectory,
        "assert-installed",
        createInstallStateAssertionScript(identities),
        120000,
      );
      expectWindowsCommandSucceeded(
        installStateResult,
        "installed state assertion",
      );

      const runtimeStateFixtureResult = await runWindowsPowerShell(
        windowsAgent,
        remoteDirectory,
        "create-runtime-state-fixture",
        createRuntimeStateFixtureScript(windowsAmd64Identity.runtimeAppId),
        120000,
      );
      expectWindowsCommandSucceeded(
        runtimeStateFixtureResult,
        "runtime state fixture",
      );

      const uninstallResult = await runWindowsPowerShell(
        windowsAgent,
        remoteDirectory,
        "settings-uninstall",
        createSettingsUninstallScript(windowsAmd64Identity),
        180000,
      );
      if (!isWindowsCommandSucceeded(uninstallResult)) {
        await saveWindowsDiagnostics(
          windowsAgent,
          windowsAmd64Identity.displayName,
        );
      }
      expectWindowsCommandSucceeded(
        uninstallResult,
        "Windows Settings uninstall",
      );
      const settingsResult = JSON.parse(uninstallResult.stdout.trim()) as {
        clickedConfirm?: unknown;
        clickedOptions?: unknown;
        clickedUninstall?: unknown;
        foundInSettings?: unknown;
      };
      expect(settingsResult).toEqual({
        clickedConfirm: true,
        clickedOptions: true,
        clickedUninstall: true,
        foundInSettings: true,
      });

      const removalStateResult = await runWindowsPowerShell(
        windowsAgent,
        remoteDirectory,
        "assert-removed",
        createRemovalStateAssertionScript(
          windowsAmd64Identity,
          windowsI686Identity,
        ),
        120000,
      );
      expectWindowsCommandSucceeded(
        removalStateResult,
        "removed state assertion",
      );
    } finally {
      await runWindowsPowerShell(
        windowsAgent,
        remoteDirectory,
        "cleanup-after",
        createCleanupScript(identities),
        120000,
      );
      await removeRemoteDirectoryIfExists(windowsAgent, remoteDirectory);
    }
  });
});
