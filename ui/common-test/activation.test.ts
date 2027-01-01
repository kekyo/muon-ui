// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { expect, it } from "vitest";
import {
  resolveActivation,
  desktopMimeTypes,
  windowsRegistration,
} from "../common/activation.ts";

it("validates activation before generating platform registrations", async () => {
  const config = resolveActivation({
    fileTypes: [
      { name: "Text", extensions: ["TXT"], mimeTypes: ["text/plain"] },
    ],
    urlSchemes: ["MyEditor"],
  });
  expect(config.fileTypes[0]!.extensions).toEqual(["txt"]);
  expect(desktopMimeTypes(config)).toEqual([
    "text/plain",
    "x-scheme-handler/myeditor",
  ]);
  const registration = await windowsRegistration(
    config,
    "com.example.app",
    "app.exe",
  );
  expect(registration).toContain(".txt\\OpenWithProgids");
  expect(registration).toContain("--muon-open --");
  expect(registration).toContain("URL Protocol");
  for (const scheme of ["http", "file", "javascript", "x:\\", "x y", "data"]) {
    expect(() => resolveActivation({ urlSchemes: [scheme] })).toThrow();
  }
  expect(() =>
    resolveActivation({
      fileTypes: [
        { name: "Text", extensions: ["../txt"], mimeTypes: ["text/plain"] },
      ],
    }),
  ).toThrow();
});
