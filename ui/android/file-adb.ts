// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { spawn } from "node:child_process";
import { once } from "node:events";
import type { Readable, Writable } from "node:stream";

/** The installed application and Android user bound to one ADB transport. */
export interface FileTarget {
  /** Validated path to adb. */
  readonly executable: string;
  /** Serial selected for this window. */
  readonly serial: string;
  /** Package installed on this device. */
  readonly applicationId: string;
  /** Numeric foreground Android user. */
  readonly user: number;
}

// adb concatenates remote shell arguments. Quote even when spawning without a local shell.
const quote = (word: string) => "'" + word.replaceAll("'", "'\\''") + "'";

// Follow neither user-supplied parent links nor links at the leaf. Stay in the
// verified working directory for the operation, even if renamed concurrently.
const enterDirectory = `set -eu
umask 077
root=$(pwd -P)
dir=$1
shift
if [ "$dir" != / ]; then
  cd -P ".$dir"
  [ "$(pwd -P; printf .)" = "$root$dir
." ] || { echo "Unsafe directory" >&2; exit 1; }
fi
`;

/**
 * Runs a fixed app-private operation with binary input/output separated from diagnostics.
 * @param target Device, package and user selected by the host.
 * @returns A runner accepting trusted scripts and separately quoted positional arguments.
 */
export const createFileAdb = (target: FileTarget) => {
  if (
    !/^[a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z][a-zA-Z0-9_]*)+$/u.test(
      target.applicationId,
    ) ||
    !Number.isSafeInteger(target.user) ||
    target.user < 0
  )
    throw new Error("Invalid Android application or user.");
  const prefix =
    "run-as " +
    target.applicationId +
    (target.user ? " --user " + target.user : "") +
    " sh -c ";
  const run = async (
    directory: string,
    script: string,
    args: string[],
    io:
      | ((input: Writable, output: Readable) => Promise<void>)
      | undefined = undefined,
  ) => {
    const command =
      prefix +
      quote(enterDirectory + script) +
      " muon " +
      [directory, ...args].map(quote).join(" ");
    const child = spawn(
      target.executable,
      ["-s", target.serial, "shell", "-T", command],
      { stdio: "pipe" },
    );
    const closed = once(child, "close");
    let errors = "";
    child.stderr.on("data", (data: Buffer) => {
      if (errors.length < 4096) errors += data.toString();
    });
    const chunks: Buffer[] = [];
    const handle = async () => {
      if (io) return await io(child.stdin, child.stdout);
      child.stdin.end();
      for await (const chunk of child.stdout) chunks.push(chunk as Buffer);
    };
    // When the remote shell rejects an upload, prefer its diagnostic to EPIPE.
    let inputError: Error | undefined;
    child.stdin.on("error", (error) => {
      inputError = error;
    });
    try {
      const [[code]] = await Promise.all([closed, handle()]);
      if (code !== 0)
        throw new Error(
          errors.trim() ||
            "Android file operation failed (" + String(code) + ").",
        );
      if (inputError) throw inputError;
      return Buffer.concat(chunks);
    } catch (error) {
      child.kill();
      await Promise.allSettled([closed]);
      throw error;
    }
  };
  return run;
};
