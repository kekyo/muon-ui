// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { runScriptOnceToText, type FunCityLogEntry } from "funcity";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { JsonObject } from "../common/build-config.ts";

/** Execute Xcode and signing tools without interpolating user input in a shell. */
export const run = promisify(execFile);

/** Resolve and validate bundle identity before invoking any native tools. */
export const appleMetadata = (
  id: string,
  config: JsonObject,
  pkg: JsonObject,
) => {
  const bundleId = config.bundleId ?? id;
  if (
    typeof bundleId !== "string" ||
    !/^[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*$/.test(bundleId)
  )
    throw new Error(
      "Invalid Apple bundleId. Specify a bundle identifier in muon.json.",
    );
  const version = String(pkg.version ?? "1.0.0").split(/[-+]/)[0]!;
  if (!/^\d+\.\d+\.\d+$/.test(version))
    throw new Error("Apple applications require a three-part package version.");
  const buildNumber = config.buildNumber ?? 1;
  if (
    typeof buildNumber !== "number" ||
    !Number.isSafeInteger(buildNumber) ||
    buildNumber < 1
  )
    throw new Error("Invalid Apple buildNumber");
  return { bundleId, version, buildNumber };
};

/** Render generated build inputs through the same engine as Android. */
export const template = async (
  sourceId: string,
  source: string,
  variables: JsonObject,
) => {
  const logs: FunCityLogEntry[] = [];
  const text = await runScriptOnceToText(source, {
    sourceId,
    variables: new Map(Object.entries(variables)),
    logs,
  });
  if (text === undefined || logs.some((l) => l.type === "error"))
    throw new Error(`Cannot render ${sourceId}: ${JSON.stringify(logs)}`);
  return text;
};

/** Emit a bundle property list for the app or one of the CEF helpers. */
export const appPlist = async (
  name: string,
  meta: ReturnType<typeof appleMetadata>,
  helper: boolean,
) =>
  await template(
    "Info.plist",
    `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>{{name}}</string>
<key>CFBundleName</key><string>{{name}}</string>
<key>CFBundleIdentifier</key><string>{{bundleId}}</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>{{version}}</string>
<key>CFBundleVersion</key><string>{{buildNumber}}</string>
<key>NSHighResolutionCapable</key><true/>
{{if helper}}<key>LSBackgroundOnly</key><true/>{{end}}
</dict></plist>`,
    {
      ...meta,
      helper,
      name: name
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;"),
    },
  );

/** Resolve a local asset host and base path, without permitting parent traversal. */
export const packagedAssets = (prefix: string) => {
  const parts = prefix.split("/").filter(Boolean);
  if (parts.some((p) => p === ".." || p === "." || p.includes("\\")))
    throw new Error("Unsafe Apple asset prefix");
  return parts.length ? parts.join("/") : "main";
};
