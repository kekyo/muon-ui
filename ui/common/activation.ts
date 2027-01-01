// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { runScriptOnceToText, type FunCityLogEntry } from "funcity";

const strings = (values: unknown, pattern: RegExp) => {
  if (
    !Array.isArray(values) ||
    !values.length ||
    values.length > 64 ||
    values.some((value) => typeof value !== "string" || !pattern.test(value))
  )
    throw new Error("Invalid activation values");
  return [...new Set((values as string[]).map((value) => value.toLowerCase()))];
};

/** Validate the Android share filters.
 * @param input The optional share section.
 * @returns The declared receiving formats.
 */
export const resolveShare = (input: unknown) => {
  if (input === undefined) return undefined;
  const receive = (
    input as { receive?: { mimeTypes?: unknown; multiple?: unknown } } | null
  )?.receive;
  if (
    !receive ||
    (receive.multiple !== undefined && typeof receive.multiple !== "boolean")
  )
    throw new Error("Invalid share.receive");
  const mimeTypes = strings(
    receive.mimeTypes,
    /^[a-z0-9][a-z0-9.+-]{0,62}\/(?:\*|[a-z0-9][a-z0-9.+-]{0,126})$/iu,
  );
  return { receive: { mimeTypes, multiple: receive.multiple === true } };
};

/** Validate file handlers and URL schemes for all packaging targets.
 * @param input Optional activation section of the application settings.
 * @returns Normalized associations.
 */
export const resolveActivation = (input: unknown) => {
  const value = input === undefined ? {} : input;
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).some((k) => !["fileTypes", "urlSchemes"].includes(k))
  )
    throw new Error("Invalid activation configuration");
  const { fileTypes = [], urlSchemes = [] } = value as Record<string, unknown>;
  if (!Array.isArray(fileTypes) || fileTypes.length > 64)
    throw new Error("Invalid activation.fileTypes");
  const schemes =
    Array.isArray(urlSchemes) && urlSchemes.length === 0
      ? []
      : strings(urlSchemes, /^[a-z][a-z0-9+.-]{1,62}$/iu);
  if (
    schemes.some((s) =>
      [
        "http",
        "https",
        "file",
        "javascript",
        "data",
        "blob",
        "content",
        "asset",
        "about",
        "intent",
        "mailto",
        "tel",
        "ws",
        "wss",
      ].includes(s),
    )
  )
    throw new Error("Reserved activation scheme");
  return {
    urlSchemes: schemes,
    fileTypes: fileTypes.map((type) => {
      if (
        !type ||
        typeof type.name !== "string" ||
        !type.name.trim() ||
        type.name.length > 128
      )
        throw new Error("Invalid activation file type name");
      return {
        name: type.name as string,
        extensions: strings(type.extensions, /^[a-z0-9][a-z0-9_-]{0,31}$/iu),
        mimeTypes: strings(
          type.mimeTypes,
          /^[a-z0-9][a-z0-9.+-]{0,62}\/[a-z0-9][a-z0-9.+-]{0,126}$/iu,
        ),
      };
    }),
  };
};

/** @param config Normalized associations. @returns Desktop Entry content types. */
export const desktopMimeTypes = (
  config: ReturnType<typeof resolveActivation>,
) => [
  ...new Set([
    ...config.fileTypes.flatMap((type) => type.mimeTypes),
    ...config.urlSchemes.map((scheme) => "x-scheme-handler/" + scheme),
  ]),
];

/** Render a per-user registration script for a relocatable Windows build.
 * @param config Normalized associations.
 * @param id Application identifier.
 * @param launcher File name relative to the script.
 * @returns PowerShell source. Running with -Remove undoes owned entries.
 */
export const windowsRegistration = async (
  config: ReturnType<typeof resolveActivation>,
  id: string,
  launcher: string,
) => {
  if (!/^[a-z0-9_.-]+$/iu.test(id) || /[\\/"\r\n]/u.test(launcher))
    throw new Error("Invalid launcher identity");
  const logs: FunCityLogEntry[] = [];
  const result = await runScriptOnceToText(
    String.raw`param([switch]$Remove)
$ErrorActionPreference = 'Stop'
$classes = 'HKCU:\Software\Classes'
$launcher = Join-Path $PSScriptRoot '{{launcher}}'
$command = '"' + $launcher + '" --muon-open -- "%1"'
function Set-MuonAssociation([string]$key, [bool]$protocol) {
    $path = Join-Path $classes $key
    $open = "$path\shell\open\command"
    if (Test-Path -LiteralPath $path) {
        if (!(Test-Path -LiteralPath $open) -or (Get-Item -LiteralPath $open).GetValue('') -ne $command) {
            throw "Association already owned by another application: $key"
        }
    }
    if ($Remove) {
        if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path -Recurse -Force }
        return
    }
    New-Item -Path $open -Force | Out-Null
    Set-Item -LiteralPath $open -Value $command
    if ($protocol) { New-ItemProperty -LiteralPath $path -Name 'URL Protocol' -Value '' -Force | Out-Null }
}
{{for extension extensions}}
Set-MuonAssociation '{{id}}.{{extension}}' $false
$choices = "$classes\.{{extension}}\OpenWithProgids"
if ($Remove) {
    Remove-ItemProperty -LiteralPath $choices -Name '{{id}}.{{extension}}' -ErrorAction SilentlyContinue
} else {
    if (!(Test-Path -LiteralPath $choices)) { New-Item -Path $choices -Force | Out-Null }
    New-ItemProperty -LiteralPath $choices -Name '{{id}}.{{extension}}' -Value '' -Force | Out-Null
}
{{end}}
{{for scheme schemes}}
Set-MuonAssociation '{{scheme}}' $true
{{end}}`,
    {
      sourceId: "Register-Muon.ps1",
      logs,
      variables: new Map<string, unknown>([
        ["launcher", launcher.replaceAll("'", "''")],
        ["id", id],
        [
          "extensions",
          [...new Set(config.fileTypes.flatMap((type) => type.extensions))],
        ],
        ["schemes", config.urlSchemes],
      ]),
    },
  );
  if (result === undefined || logs.some((log) => log.type === "error"))
    throw new Error("Cannot render Windows activation registration");
  return result;
};
