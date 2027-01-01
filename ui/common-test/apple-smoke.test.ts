// muon - Multi-platform GUI application framework that uses CEF as its backend
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { EventEmitter, once } from "node:events";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { build } from "vite";
import { expect, test } from "vitest";

test("duplicate HMR updates start only one SQLite check in the Apple sample", async () => {
  const bundle = await build({
    configFile: false,
    logLevel: "warn",
    define: { "import.meta.hot": "globalThis.hot" },
    build: {
      write: false,
      lib: {
        entry: fileURLToPath(
          new URL("../../core/apple/sample/main.js", import.meta.url),
        ),
        name: "Sample",
        formats: ["iife"],
      },
    },
  });
  const entry = Array.isArray(bundle) && bundle[0]?.output[0];
  if (!entry || entry.type !== "chunk") throw Error("Missing sample script");

  let update!: (module: { revision: number }) => Promise<void>;
  const accept = (_path: string, callback: typeof update) => {
    update = callback;
  };
  const opened: string[] = [];
  const open = async (name: string) => {
    opened.push(name);
    throw Error("SQLite unavailable");
  };
  const files = new EventEmitter();
  const initial = once(files, "error.txt");
  const location = new URL("https://example.test/");
  runInNewContext(entry.code, {
    document: { querySelector: () => ({ dataset: {} }) },
    location,
    history: {
      replaceState: () => {
        location.hash = "";
      },
    },
    hot: { accept },
    muon: {
      sqlite: { open },
      fs: {
        writeTextFile: async (path: string, value: string) => {
          files.emit(path, value);
        },
      },
    },
  });
  expect(await initial).toEqual(["Error: SQLite unavailable"]);
  await Promise.all([update({ revision: 2 }), update({ revision: 2 })]);
  expect(opened).toEqual(["notes", "notes"]);
  await update({ revision: 2 });
  await update({ revision: 3 });
  expect(opened).toEqual(["notes", "notes", "notes"]);
});
