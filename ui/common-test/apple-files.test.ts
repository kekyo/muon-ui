// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { expect, it } from "vitest";
import {
  mkdtemp,
  writeFile,
  readFile,
  rm,
  mkdir,
  symlink,
} from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createSimulatorFiles } from "../android/files.ts";
import { filesDebugOptions } from "../apple/files.ts";

it("requires an explicit valid port to enable debugging the Files window", () => {
  expect(filesDebugOptions()).toEqual({});
  expect(filesDebugOptions("9421")).toEqual({
    cdp: { enable: true, port: 9421 },
  });
  for (const port of ["0", "65536", "abc", "127.0.0.1:9421"])
    expect(() => filesDebugOptions(port)).toThrow(/port/);
});

it("transfers both ways only through the selected Simulator Documents directory", async () => {
  const root = await mkdtemp(join(tmpdir(), "muon-files-"));
  try {
    const documents = join(root, "Documents");
    await mkdir(documents);
    const files = createSimulatorFiles(documents);
    await writeFile(join(root, "notes"), "日本語");
    const signal = new AbortController().signal;
    await files.transfer(
      {
        from: "local",
        source: root,
        destination: "/",
        names: ["notes"],
        overwrite: false,
      },
      signal,
      () => {},
    );
    expect(await files.preview("android", "/notes")).toBe("日本語");
    await files.rename("android", "/notes", "notes2");
    await files.transfer(
      {
        from: "android",
        source: "/",
        destination: root,
        names: ["notes2"],
        overwrite: false,
      },
      signal,
      () => {},
    );
    expect(await readFile(join(root, "notes2"), "utf8")).toBe("日本語");
    await symlink(root, join(documents, "escape"));
    await expect(files.list("android", "/escape")).rejects.toThrow();
    await expect(files.list("android", "/..")).rejects.toThrow();
    await expect(files.remove("android", "/")).rejects.toThrow();
    await files.remove("android", "/notes2");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
