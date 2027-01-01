// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { randomUUID } from "node:crypto";
import { constants, createWriteStream } from "node:fs";
import {
  link,
  lstat,
  mkdir,
  open,
  readdir,
  realpath,
  rename,
  rm,
  unlink,
} from "node:fs/promises";
import { posix } from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createFileAdb, type FileTarget } from "./file-adb.ts";
import type {
  FileEntry,
  FileProgress,
  FileSide,
  TransferRequest,
} from "./file-protocol.ts";

const { basename, dirname, join } = posix;
const checkName = (name: string) => {
  if (
    typeof name !== "string" ||
    !name ||
    name === "." ||
    name === ".." ||
    /[\0/\uD800-\uDFFF]/u.test(name)
  )
    throw new Error("Invalid file name.");
  return name;
};
const checkDirectory = async (side: FileSide, path: string) => {
  if (typeof path !== "string" || !path.startsWith("/"))
    throw new Error("Expected an absolute path.");
  if (path !== "/")
    for (const part of path.slice(1).split("/")) checkName(part);
  if (side === "local" && (await realpath(path)) !== path)
    throw new Error("Cannot follow a symbolic link.");
};
const parent = async (side: FileSide, path: string) => {
  if (typeof path !== "string" || !path.startsWith("/") || path.endsWith("/"))
    throw new Error("Invalid entry path.");
  const directory = dirname(path);
  await checkDirectory(side, directory);
  return { directory, name: checkName(basename(path)) };
};
const localEntry = async (path: string): Promise<FileEntry> => {
  const info = await lstat(path);
  return {
    name: basename(path),
    kind: info.isDirectory() ? "directory" : info.isFile() ? "file" : "other",
    size: info.size,
    modified: info.mtimeMs,
  };
};
const localExists = async (path: string) => {
  try {
    await lstat(path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
};

const enumerate = `for file in ./* ./.[!.]* ./..?*; do
  if [ -e "$file" ] || [ -L "$file" ]; then
    info=$(stat -c '%f %s %Y' "$file") || exit 1
    printf '%s\\0%s\\0' "$info" "$file"
  fi
done`;
const regular = `[ ! -L "./$1" ] && [ -f "./$1" ] || { echo "Expected a regular file." >&2; exit 1; }
`;
const vacant = `if [ -e "./$1" ] || [ -L "./$1" ]; then echo "Destination already exists." >&2; exit 1; fi
`;
const move = `[ ! -L "./$1" ] && [ ! -L "./$2" ] || exit 1
if [ -e "./$2" ]; then
  [ "$3" = replace ] && [ -f "./$2" ] || { echo "Destination already exists." >&2; exit 1; }
fi
if [ "$3" = replace ]; then mv -f "./$1" "./$2"; else mv -n "./$1" "./$2"; fi
[ ! -e "./$1" ] || { echo "Destination already exists." >&2; exit 1; }`;

const parseDirectory = (bytes: Buffer) => {
  const fields = new TextDecoder("utf-8", { fatal: true })
    .decode(bytes)
    .split("\0");
  const result: FileEntry[] = [];
  for (let i = 0; i < fields.length - 1; i += 2) {
    const match = /^([\da-fA-F]+) (\d+) (-?\d+)$/u.exec(fields[i]!);
    if (!match || !fields[i + 1]?.startsWith("./"))
      throw new Error("Invalid Android directory response.");
    const type = parseInt(match[1]!, 16) & 0xf000;
    result.push({
      name: checkName(fields[i + 1]!.slice(2)),
      kind: type === 0x4000 ? "directory" : type === 0x8000 ? "file" : "other",
      size: Number(match[2]),
      modified: Number(match[3]) * 1000,
    });
  }
  return result;
};

const previewLimit = 65536;

/**
 * Creates a file manager bound to one installed app, without depending on its process.
 * @param target Approved Android device, user and package.
 * @returns File operations, streaming transfers and deferred cleanup for that device.
 */
export const createAndroidFiles = (target: FileTarget) => {
  return createFiles(createFileAdb(target), undefined);
};

/** The remote pane is rooted at the installed app's Documents directory. */
export const createSimulatorFiles = (documents: string) =>
  createFiles(undefined, documents);

const createFiles = (
  transport: ReturnType<typeof createFileAdb> | undefined,
  documents: string | undefined,
) => {
  const adb: ReturnType<typeof createFileAdb> = (...args) => {
    if (!transport) throw new Error("ADB is unavailable for Simulator.");
    return transport(...args);
  };
  // The wire protocol uses "android" as the remote pane identifier.
  const mapDirectory = async (side: FileSide, path: string) => {
    await checkDirectory(side, path);
    if (!documents || side === "local") return path;
    const mapped = path === "/" ? documents : join(documents, path);
    await checkDirectory("local", mapped);
    return mapped;
  };
  const mapFile = async (side: FileSide, path: string) => {
    const { directory, name } = await parent(side, path);
    return join(await mapDirectory(side, directory), name);
  };
  const pending = new Set<string>();
  const list = async (side: FileSide, path: string) => {
    path = await mapDirectory(side, path);
    if (transport && side === "android")
      return parseDirectory(await adb(path, enumerate, []));
    const result: FileEntry[] = [];
    for (const name of await readdir(path)) {
      try {
        result.push(await localEntry(join(path, name)));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
    }
    return result;
  };
  const makeDirectory = async (
    side: FileSide,
    directory: string,
    name: string,
  ) => {
    checkName(name);
    directory = await mapDirectory(side, directory);
    if (!transport || side === "local") await mkdir(join(directory, name));
    else await adb(directory, vacant + 'mkdir "./$1"', [name]);
  };
  const renameEntry = async (side: FileSide, path: string, next: string) => {
    const { directory, name } = await parent(side, path);
    checkName(next);
    if (transport && side === "android")
      await adb(directory, move, [name, next, "new"]);
    else {
      path = await mapFile(side, path);
      const destination = join(dirname(path), next);
      if (await localExists(destination))
        throw new Error("Destination already exists.");
      await rename(path, destination);
    }
  };
  const remove = async (side: FileSide, path: string) => {
    const { directory, name } = await parent(side, path);
    if (!transport || side === "local")
      await rm(await mapFile(side, path), { recursive: true });
    else await adb(directory, 'rm -rf "./$1"', [name]);
  };
  const preview = async (side: FileSide, path: string) => {
    const { directory, name } = await parent(side, path);
    let data: Buffer;
    if (transport && side === "android") {
      data = await adb(directory, regular + 'head -c 65537 "./$1"', [name]);
    } else {
      path = await mapFile(side, path);
      if ((await localEntry(path)).kind !== "file")
        throw new Error("Expected a regular file.");
      const handle = await open(
        path,
        constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
      );
      try {
        const buf = Buffer.alloc(previewLimit + 1);
        const { bytesRead } = await handle.read(buf, 0, buf.length, 0);
        data = buf.subarray(0, bytesRead);
      } finally {
        await handle.close();
      }
    }
    try {
      if (data.includes(0)) throw new Error();
      const more = data.length > previewLimit;
      return (
        new TextDecoder("utf-8", { fatal: true }).decode(
          data.subarray(0, previewLimit),
          { stream: more },
        ) + (more ? "\n…" : "")
      );
    } catch {
      throw new Error("Preview is available for UTF-8 text files only.");
    }
  };

  const cleanup = async () => {
    for (const path of pending) {
      await adb(dirname(path), 'rm -f "./$1"', [basename(path)]);
      pending.delete(path);
    }
  };

  const copyFile = async (
    from: FileSide,
    src: string,
    dest: string,
    entry: FileEntry,
    overwrite: boolean,
    signal: AbortSignal,
    update: (n: number) => void,
  ) => {
    if (!transport) {
      src = await mapFile(from, src);
      dest = await mapFile(from === "local" ? "android" : "local", dest);
    }
    const temp = ".muon-transfer-" + randomUUID();
    const dir = dirname(dest);
    const stage = join(dir, temp);
    let bytes = 0;
    const meter = new Transform({
      transform(chunk: Buffer, _encoding, done) {
        bytes += chunk.length;
        update(chunk.length);
        done(null, chunk);
      },
    });
    const verify = () => {
      signal.throwIfAborted();
      if (bytes !== entry.size)
        throw new Error("File size changed during transfer.");
    };
    if (!transport) {
      const input = await open(
        src,
        constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
      );
      let created = false;
      try {
        const output = await open(stage, "wx", 0o600);
        created = true;
        try {
          await pipeline(
            input.createReadStream(),
            meter,
            output.createWriteStream(),
            { signal },
          );
        } finally {
          await output.close();
        }
        verify();
        if (overwrite) await rename(stage, dest);
        else {
          await link(stage, dest);
          await unlink(stage);
        }
        created = false;
      } finally {
        await input.close();
        if (created) await rm(stage, { force: true });
      }
    } else if (from === "local") {
      await checkDirectory("local", dirname(src));
      try {
        await adb(dir, 'set -C; cat > "./$1"', [temp], async (input) => {
          const file = await open(
            src,
            constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
          );
          try {
            await pipeline(file.createReadStream(), meter, input, { signal });
          } finally {
            await file.close();
          }
        });
        verify();
        await adb(
          dir,
          regular + '[ "$(stat -c %s "./$1")" = "$4" ] || exit 1\n' + move,
          [temp, entry.name, overwrite ? "replace" : "new", String(bytes)],
        );
      } catch (error) {
        pending.add(stage);
        try {
          await cleanup();
        } catch {
          /* Retry on this device after reconnect. */
        }
        throw error;
      }
    } else {
      await checkDirectory("local", dir);
      let created = false;
      try {
        await adb(
          dirname(src),
          regular + 'cat "./$1"',
          [entry.name],
          async (input, output) => {
            input.end();
            const file = createWriteStream(stage, { flags: "wx", mode: 0o600 });
            file.once("open", () => {
              created = true;
            });
            await pipeline(output, meter, file, { signal });
          },
        );
        verify();
        if (overwrite) await rename(stage, dest);
        else {
          await link(stage, dest);
          await unlink(stage);
        }
        created = false;
      } finally {
        if (created) await rm(stage, { force: true });
      }
    }
  };

  const transfer = async (
    request: TransferRequest,
    signal: AbortSignal,
    progress: (event: FileProgress) => void,
  ) => {
    const { from, source, destination, names, overwrite } = request;
    const to = from === "local" ? "android" : "local";
    const steps: { src: string; dest: string; entry: FileEntry }[] = [];
    let total = 0;
    let bytes = 0;
    const plan = async (
      src: string,
      dest: string,
      entries: FileEntry[],
      existing: FileEntry[],
    ) => {
      const current = new Map(existing.map((e) => [e.name, e]));
      for (const entry of entries) {
        signal.throwIfAborted();
        const before = current.get(entry.name);
        const path = join(src, entry.name);
        const output = join(dest, entry.name);
        if (entry.kind === "other")
          throw new Error("Cannot transfer links or special files: " + path);
        if (before && (!overwrite || before.kind !== entry.kind))
          throw new Error("Destination already exists: " + output);
        if (entry.kind === "directory") {
          if (!before) steps.push({ src: path, dest: output, entry });
          await plan(
            path,
            output,
            await list(from, path),
            before ? await list(to, output) : [],
          );
        } else {
          total += entry.size;
          steps.push({ src: path, dest: output, entry });
        }
      }
    };
    const found = new Map(
      (await list(from, source)).map((entry) => [entry.name, entry]),
    );
    const selected = [...new Set(names)].map((name) => {
      const entry = found.get(checkName(name));
      if (!entry) throw new Error("File not found: " + name);
      return entry;
    });
    await plan(source, destination, selected, await list(to, destination));
    for (const { src, dest, entry } of steps) {
      signal.throwIfAborted();
      if (entry.kind === "directory")
        await makeDirectory(to, dirname(dest), entry.name);
      else
        await copyFile(from, src, dest, entry, overwrite, signal, (n) => {
          bytes += n;
          progress({ name: entry.name, bytes, total });
        });
    }
  };
  return {
    list,
    preview,
    mkdir: makeDirectory,
    rename: renameEntry,
    remove,
    transfer,
    cleanup,
  };
};
