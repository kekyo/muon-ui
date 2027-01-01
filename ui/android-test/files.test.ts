// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { randomBytes } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { createAndroidFiles } from "../android/files.ts";

const app = process.env.MUON_FILES_PROBE_APP;
const serials = process.env.MUON_FILES_PROBE_SERIALS?.split(",") ?? [];

it.each(["fixture", ...serials])(
  "transfers arbitrary files with %s and protects existing data on cancellation",
  async (serial) => {
    const root = await mkdtemp(join(tmpdir(), "muon-files-"));
    const remote = join(root, "device");
    const fake = join(root, "adb");
    await mkdir(remote);
    // Simulate the remote shell (adb passes a command string, not an argv array).
    await writeFile(
      fake,
      `#!/bin/sh
set -eu
cd "${remote}"
[ "$1" = "-s" ] && [ "$2" = fixture ] && [ "$3" = shell ] && [ "$4" = -T ] || exit 2
shift 4
run_as() { [ "$1" = dev.muon.fixture ] || exit 3; shift; "$@"; }
eval "run_as \${*#run-as }"
`,
      { mode: 0o700 },
    );
    const local = join(root, "pc");
    const received = join(root, "received");
    await mkdir(local);
    await mkdir(received);
    const isFake = serial === "fixture";
    if (!isFake && !app)
      throw new Error("Set MUON_FILES_PROBE_APP to a disposable test APK.");
    const files = createAndroidFiles({
      serial,
      executable: isFake ? fake : "adb",
      applicationId: isFake ? "dev.muon.fixture" : app!,
      user: 0,
    });
    const name = "files-" + randomBytes(6).toString("hex");
    const path = "/" + name;
    await files.mkdir("android", "/", name);
    try {
      const directory = "test dir ' 日本語";
      const file = "-a'\n$() ; echo 'file.bin";
      const bytes = randomBytes(513 * 1024 + 17);
      await mkdir(join(local, directory));
      await writeFile(join(local, directory, file), bytes);
      await writeFile(join(local, directory, "empty"), "");
      await writeFile(join(local, "text"), "こんにちは\n");
      const send = {
        from: "local" as const,
        source: local,
        destination: path,
        names: [directory, "text"],
        overwrite: false,
      };
      const receive = {
        from: "android" as const,
        source: path,
        destination: received,
        names: send.names,
        overwrite: false,
      };
      const signal = new AbortController().signal;
      const progress: number[] = [];
      await files.transfer(send, signal, ({ bytes }) => progress.push(bytes));
      expect(progress.at(-1)).toBe(
        bytes.length + Buffer.byteLength("こんにちは\n"),
      );
      expect(
        (await files.list("android", path + "/" + directory))
          .map((item) => item.name)
          .sort(),
      ).toEqual([file, "empty"]);
      expect(await files.preview("android", path + "/text")).toBe(
        "こんにちは\n",
      );
      await expect(
        files.preview("android", path + "/" + directory + "/" + file),
      ).rejects.toThrow(/binary|text/i);
      await files.transfer(receive, signal, () => {});
      expect(await readFile(join(received, directory, file))).toEqual(bytes);
      expect(await readFile(join(received, directory, "empty"), "utf8")).toBe(
        "",
      );
      await expect(files.transfer(send, signal, () => {})).rejects.toThrow(
        /exist/i,
      );
      await writeFile(join(local, "text"), randomBytes(1024 * 1024));
      const abort = new AbortController();
      await expect(
        files.transfer(
          { ...send, names: ["text"], overwrite: true },
          abort.signal,
          () => abort.abort(),
        ),
      ).rejects.toThrow();
      expect(await files.preview("android", path + "/text")).toBe(
        "こんにちは\n",
      );
      expect((await files.list("android", path)).length).toBe(2);
      await writeFile(join(received, "text"), "keep me");
      const stop = new AbortController();
      await expect(
        files.transfer(
          { ...receive, overwrite: true, names: ["text"] },
          stop.signal,
          () => stop.abort(),
        ),
      ).rejects.toThrow();
      expect(await readFile(join(received, "text"), "utf8")).toBe("keep me");
      expect((await readdir(received)).length).toBe(2);
      await files.transfer(
        { ...receive, overwrite: true, names: ["text"] },
        signal,
        () => {},
      );
      expect(await readFile(join(received, "text"), "utf8")).toBe(
        "こんにちは\n",
      );
      await files.rename("android", path + "/text", "new");
      await expect(
        files.rename("android", path + "/new", directory),
      ).rejects.toThrow();
      await files.remove("android", path + "/new");
      expect((await files.list("android", path)).map((v) => v.name)).toEqual([
        directory,
      ]);
      await expect(files.remove("android", "/")).rejects.toThrow();
      await expect(files.list("android", path + "/..")).rejects.toThrow();
      await expect(files.mkdir("android", path, "../escape")).rejects.toThrow();
      await symlink(local, join(received, "link"));
      await expect(
        files.list("local", join(received, "link")),
      ).rejects.toThrow();
      if (isFake) {
        await symlink(local, join(remote, name, "link"));
        await expect(
          files.preview("android", path + "/link/text"),
        ).rejects.toThrow();
        await expect(
          files.transfer(
            {
              ...send,
              names: ["text"],
              destination: path + "/link",
              overwrite: true,
            },
            signal,
            () => {},
          ),
        ).rejects.toThrow();
      }
    } finally {
      await files.remove("android", path);
      await rm(root, { recursive: true, force: true });
    }
  },
);
