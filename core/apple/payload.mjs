// Verify both the build provenance and every staged runtime byte before packaging.
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import {
  cp,
  readdir,
  readFile,
  writeFile,
  mkdir,
  mkdtemp,
  rm,
  access,
} from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { strict as assert } from "node:assert";

export const describePayload = async (root, target, revision, arch, sdk) => {
  const files = {};
  for (const e of await readdir(root, {
    recursive: true,
    withFileTypes: true,
  })) {
    const path = join(e.parentPath, e.name);
    if (e.isDirectory()) continue;
    if (!e.isFile()) throw Error("Unexpected runtime link: " + path);
    const hash = createHash("sha256");
    for await (const bytes of createReadStream(path)) hash.update(bytes);
    files[relative(root, path)] = hash.digest("hex");
  }
  return { target, revision, arch, sdk, files };
};

export const verifyPayload = async (root, metadata, target, revision) => {
  assert.equal(metadata.target, target, "runtime target mismatch");
  assert.equal(metadata.revision, revision, "runtime revision mismatch");
  const arch = {
    "macos-amd64": "x86_64",
    "macos-arm64": "arm64",
    ios: "arm64",
    ubuntu: "x86_64",
  }[target];
  assert.equal(metadata.arch, arch, "unexpected host CPU");
  assert.ok(metadata.sdk, "missing SDK information");
  const { files } = await describePayload(
    root,
    target,
    revision,
    arch,
    metadata.sdk,
  );
  assert.ok(Object.keys(files).length, "empty runtime");
  assert.deepEqual(files, metadata.files, "runtime hash mismatch");
};

const current = () =>
  execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
const save = async (root, folder, target, sdk) => {
  const arch = execFileSync("uname", ["-m"], { encoding: "utf8" }).trim();
  const manifest = await describePayload(root, target, current(), arch, sdk);
  await mkdir(folder, { recursive: true });
  await writeFile(
    join(folder, target + ".json"),
    JSON.stringify(manifest, null, 2),
  );
  execFileSync(
    "tar",
    ["-czf", join(folder, target + ".tgz"), "-C", root, "."],
    { env: { ...process.env, COPYFILE_DISABLE: "1" } },
  );
};
const merge = async (destination, folder, includeUbuntu) => {
  const revision = current();
  const temp = await mkdtemp(join(tmpdir(), "muon-archive-"));
  try {
    const copies = [];
    const targets = ["macos-arm64", "macos-amd64", "ios"];
    if (includeUbuntu) targets.unshift("ubuntu");
    for (const target of targets) {
      const root = join(temp, target);
      await mkdir(root);
      const metadata = JSON.parse(
        await readFile(join(folder, target + ".json"), "utf8"),
      );
      execFileSync("tar", ["-xzf", join(folder, target + ".tgz"), "-C", root]);
      await verifyPayload(root, metadata, target, revision);
      console.log(
        "Verified",
        target,
        metadata.arch,
        metadata.sdk,
        metadata.revision,
      );
      if (target === "ios") {
        for (const required of [
          "ios/renderer/bridge.js",
          "ios/MuonRuntime.xcframework/Info.plist",
          "ios/toolchain.json",
        ])
          await access(join(root, required));
        // The standalone iOS archive includes the host compiler for development.
        // The combined package has already verified and installed the arm64 Mac compiler.
        copies.push([join(root, "ios"), join(destination, "ios")]);
      } else {
        if (target !== "ubuntu") {
          for (const name of [
            "muon-core",
            "muon-helper",
            "muon-service-host",
            "libcardio.dylib",
          ])
            await access(join(root, "runtime", target, name));
          const ref = JSON.parse(
            await readFile(
              join(root, "native", target, "cef-reference.json"),
              "utf8",
            ),
          );
          assert.equal(ref.target, target);
          await access(join(root, "native", target, "muon-quickjs-compiler"));
          for (const part of ["native", "runtime"])
            copies.push([
              join(root, part, target),
              join(destination, part, target),
            ]);
        } else copies.push([root, destination]);
      }
    }
    for (const file of [
      "cli.cjs",
      "vite.mjs",
      "android/toolchain.json",
      "runtime/linux-amd64/muon-core",
      "runtime/windows-i686/muon-core.exe",
      "runtime/windows-amd64/muon-core.exe",
    ])
      await access(
        join(includeUbuntu ? join(temp, "ubuntu") : destination, file),
      );
    for (const [from, to] of copies)
      await cp(from, to, { recursive: true, force: false, errorOnExist: true });
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
};
if (import.meta.main) {
  const [command, root, folder, target, sdk] = process.argv.slice(2);
  if (command === "save") await save(root, folder, target, sdk);
  else if (command === "merge" || command === "merge-apple")
    await merge(root, folder, command === "merge");
  else throw Error("Expected save, merge or merge-apple");
}
