// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, ".deps", "sqlite");
const name = "sqlite-amalgamation-3550000";
const target = join(root, "3550000");
const archiveHash =
  "c3408626159420e3096ff78825648787eb92e3e1250ecbae1ea096cfeb1fd782";
const matches = (file, expected) =>
  existsSync(file) &&
  createHash("sha256").update(readFileSync(file)).digest("hex") === expected;
const ready = (dir) =>
  matches(
    join(dir, "sqlite3.c"),
    "d16663a4682aed21b2e595c68d94758b94c1efba655636093cf18f12b4c1df5a",
  ) &&
  matches(
    join(dir, "sqlite3.h"),
    "40f64c4288bb9ec835d5f8926bfcbb610e715af625d4041a4d82beaaa3945ed6",
  );

if (!ready(target)) {
  mkdirSync(root, { recursive: true });
  const temp = mkdtempSync(join(root, "prepare-"));
  try {
    let archive = join(root, name + ".zip");
    if (!matches(archive, archiveHash)) {
      archive = join(temp, name + ".zip");
      execFileSync("curl", [
        "--fail",
        "--location",
        "--retry",
        "3",
        "-o",
        archive,
        "https://www.sqlite.org/2026/" + name + ".zip",
      ]);
      if (!matches(archive, archiveHash))
        throw new Error("Invalid SQLite archive");
    }
    execFileSync(
      "cmake",
      ["-E", "tar", "xf", archive, name + "/sqlite3.c", name + "/sqlite3.h"],
      { cwd: temp },
    );
    const source = join(temp, name);
    if (!ready(source)) throw new Error("Invalid SQLite source");
    try {
      renameSync(source, target);
    } catch (error) {
      // Another ABI may have finished preparing the source first.
      if (!ready(target)) throw error;
    }
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}
