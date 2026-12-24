// Install the same archive as the Apple runners in a clean Vite project.
import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const archive = resolve(process.argv[2]);
const dir = mkdtempSync(join(tmpdir(), "muon-ubuntu-"));
const previous = process.cwd();
try {
  cpSync(new URL("sample", import.meta.url), dir, { recursive: true });
  process.chdir(dir);
  const cli = (...args) =>
    JSON.parse(
      execFileSync("node_modules/.bin/muon", [...args, "--json"], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "inherit"],
      }),
    );
  execFileSync(
    "npm",
    ["install", "--no-fund", "--no-audit", archive, "vite@8"],
    { stdio: "inherit" },
  );
  const config = JSON.parse(readFileSync("muon.json", "utf8"));
  delete config.cdp;
  config.android = { applicationId: "org.muon.sample" };
  writeFileSync("muon.json", JSON.stringify(config));
  const runtime = resolve("node_modules/muon-ui/dist/runtime/linux-amd64");
  assert.ok(
    existsSync(
      cli(
        "prepare",
        "--target",
        "linux-amd64",
        "--muon-path",
        runtime,
        "--stage-dir",
        resolve("runtime"),
        "--quiet",
      ).stagePath,
    ),
  );
  assert.equal(cli("prepare", "--target", "android").target, "android");
  const desktop = ["linux-amd64", "windows-i686", "windows-amd64"];
  const targets = [...desktop, "android"];
  const result = cli("build", "--target", targets.join(","));
  assert.deepEqual(
    result.targets.map((t) => t.target).sort(),
    [...targets].sort(),
  );
  for (const item of result.targets)
    assert.ok(existsSync(item.packagePath ?? item.launcherPath));
  const zip = cli(
    "pack",
    "--target",
    desktop.join(","),
    "--type",
    "tar.gz,zip",
  );
  assert.equal(zip.artifacts.length, desktop.length);
  for (const artifact of zip.artifacts) assert.ok(existsSync(artifact.path));
  const keystore = join(dir, "application.p12");
  const storePasswordEnv = "MUON_ANDROID_TEST_STORE_PASSWORD";
  process.env[storePasswordEnv] = randomBytes(24).toString("hex");
  execFileSync("keytool", [
    "-genkeypair",
    "-keystore",
    keystore,
    "-alias",
    "release",
    "-keyalg",
    "RSA",
    "-keysize",
    "2048",
    "-validity",
    "1",
    "-dname",
    "CN=Muon CI",
    "-storepass:env",
    storePasswordEnv,
    "-keypass:env",
    storePasswordEnv,
  ]);
  config.android.signing = { keystore, keyAlias: "release", storePasswordEnv };
  writeFileSync("muon.json", JSON.stringify(config));
  const apk = cli("pack", "--target", "android", "--type", "apk");
  assert.equal(apk.targets[0].signing, "release");
  assert.ok(existsSync(apk.artifacts[0].path));
  console.log("Verified tarball, ZIPs and APKs", targets, archive);
} finally {
  process.chdir(previous);
  rmSync(dir, { recursive: true, force: true });
}
