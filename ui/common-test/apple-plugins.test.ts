// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { it, expect } from "vitest";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { signApplePlugins } from "../apple/plugins.ts";

it("verifies original libraries before signing and stores only signed hashes", async () => {
  const root = await mkdtemp(join(tmpdir(), "muon-native-"));
  try {
    const file = join(root, "test.dylib");
    await writeFile(file, "original");
    const hash = (s: string) => createHash("sha256").update(s).digest("hex");
    const entry = {
      name: "test",
      signature: hash("unrelated"),
      allow: ["sample.echo"],
    };
    const files = new Map([["test", file]]);
    const sign = async (path: string) => {
      await writeFile(path, "signed");
    };
    await expect(signApplePlugins([entry], files, sign)).rejects.toThrow(
      /changed/,
    );
    expect(await readFile(file, "utf8")).toBe("original");
    const result = await signApplePlugins(
      [{ ...entry, signature: hash("original") }],
      files,
      sign,
    );
    expect(result[0]?.signature).toBe(hash("signed"));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
