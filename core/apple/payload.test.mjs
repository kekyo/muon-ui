import { test } from "node:test";
import { strict as assert } from "node:assert";
import { mkdtemp, rm, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { describePayload, verifyPayload } from "./payload.mjs";

test("combines only verified artifacts from one checkout", async () => {
  const root = await mkdtemp(join(tmpdir(), "muon-payload-"));
  try {
    await mkdir(join(root, "ios"));
    await writeFile(join(root, "ios/data"), "sample");
    const meta = await describePayload(root, "ios", "abc", "arm64", "26.5");
    await verifyPayload(root, meta, "ios", "abc");
    await assert.rejects(verifyPayload(root, meta, "ios", "def"), /revision/);
    await assert.rejects(
      verifyPayload(root, meta, "macos-arm64", "abc"),
      /target/,
    );
    await writeFile(join(root, "ios/data"), "changed");
    await assert.rejects(verifyPayload(root, meta, "ios", "abc"), /hash/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("checks every input before installing any Apple artifacts into a Linux package", async () => {
  const { execFileSync } = await import("node:child_process");
  const { access, readFile } = await import("node:fs/promises");
  const root = await mkdtemp(join(tmpdir(), "muon-assemble-"));
  try {
    const folder = join(root, "archives");
    await mkdir(folder);
    const destination = join(root, "dist");
    const fixture = async (name, text = name) => {
      const path = join(root, name);
      await mkdir(join(path, ".."), { recursive: true });
      await writeFile(path, text);
    };
    for (const path of [
      "cli.cjs",
      "vite.mjs",
      "android/toolchain.json",
      "runtime/linux-amd64/muon-core",
      "runtime/windows-i686/muon-core.exe",
      "runtime/windows-amd64/muon-core.exe",
    ])
      await fixture("dist/" + path);
    const revision = execFileSync("git", ["rev-parse", "HEAD"], {
      encoding: "utf8",
    }).trim();
    for (const target of ["macos-arm64", "macos-amd64", "ios"]) {
      const path = join(root, target);
      if (target === "ios") {
        for (const file of [
          "renderer/bridge.js",
          "MuonRuntime.xcframework/Info.plist",
          "toolchain.json",
        ])
          await fixture("ios/ios/" + file);
      } else {
        for (const file of [
          "muon-core",
          "muon-helper",
          "libcardio.dylib",
          "muon-service-host",
        ])
          await fixture(target + "/runtime/" + target + "/" + file);
        await fixture(target + "/native/" + target + "/muon-quickjs-compiler");
        await fixture(
          target + "/native/" + target + "/cef-reference.json",
          JSON.stringify({ target }),
        );
      }
      const meta = await describePayload(
        path,
        target,
        revision,
        target === "macos-amd64" ? "x86_64" : "arm64",
        "26.5",
      );
      await writeFile(join(folder, target + ".json"), JSON.stringify(meta));
      execFileSync("tar", [
        "-czf",
        join(folder, target + ".tgz"),
        "-C",
        path,
        ".",
      ]);
    }
    const run = () =>
      execFileSync(
        process.execPath,
        [
          new URL("payload.mjs", import.meta.url).pathname,
          "merge-apple",
          destination,
          folder,
        ],
        { stdio: "pipe" },
      );
    const file = join(folder, "ios.json");
    const original = await readFile(file, "utf8");
    await writeFile(file, original.replace(revision, "stale"));
    assert.throws(run, /revision/);
    await assert.rejects(access(join(destination, "runtime/macos-arm64")));
    await writeFile(file, original);
    run();
    await access(join(destination, "ios/MuonRuntime.xcframework/Info.plist"));
    await access(join(destination, "native/macos-amd64/muon-quickjs-compiler"));
    await access(join(destination, "runtime/macos-arm64/muon-core"));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
