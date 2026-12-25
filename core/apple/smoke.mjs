// Install the npm artifact in an unrelated project. No paths from the checkout
// are used by the consumer.
import { evaluate, useFiles } from "./browser.mjs";
import { execFileSync, spawn } from "node:child_process";
import {
  mkdtempSync,
  cpSync,
  readFileSync,
  writeFileSync,
  rmSync,
  existsSync,
  renameSync,
} from "node:fs";
import { basename, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
const [target, file, ...plugins] = process.argv.slice(2);
const packages = plugins.map((p) => resolve(p));
const archive = resolve(file);
const diagnostics = resolve(".run/apple");
const root = mkdtempSync(join(tmpdir(), "muon-consumer-"));
cpSync(new URL("sample", import.meta.url), root, { recursive: true });
process.chdir(root);
process.env.VITE_MUON_DB_RUN = basename(root);
console.log(root, target);
const run = (command, args) =>
  execFileSync(command, args, { stdio: "inherit" });
const output = (command, args) =>
  execFileSync(command, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  }).trim();
run("npm", [
  "install",
  "--no-fund",
  "--no-audit",
  archive,
  "vite@8",
  ...packages,
]);
if (packages.length) {
  const config = JSON.parse(readFileSync("muon.json", "utf8"));
  for (const name of ["echo", "counter"])
    config.plugin.plugins.push({
      name,
      allow: ["muon." + name + ".*"],
      native: { package: "muon-sample-" + name },
    });
  config.plugin.plugins[0].allow.push("muon.services.*");
  const io = { sqlite: { notes: "read-write" } };
  config.services = {
    worker: {
      runtime: "native",
      artifact: "node_modules/muon-sample-worker/muon-service.json",
    },
    notes: {
      runtime: "native",
      artifact: "node_modules/muon-sample-notes/muon-service.json",
      io,
    },
    source: { runtime: "quickjs", entry: "worker.js", io },
    compiled: { runtime: "quickjs", entry: "worker.js", bytecode: true, io },
  };
  writeFileSync("muon.json", JSON.stringify(config));
  writeFileSync(".env", "VITE_MUON_PLUGINS=true");
}
const cli = "./node_modules/.bin/muon";
const ios = target === "ios";
// Chromium uses this switch in its own macOS test launcher to avoid blocking
// permission dialogs after an ad-hoc signed binary is replaced. Never set it in the app.
const macArgs = [];
if (process.env.GITHUB_ACTIONS === "true") {
  process.env.MUON_TEST_MAC_MOCK_KEYCHAIN = "1";
  macArgs.push("--use-mock-keychain");
}
const checkFiles =
  ios && existsSync("node_modules/muon-ui/dist/runtime/macos-arm64/muon-core");
if (checkFiles) {
  process.env.VITE_MUON_FILES = "true";
  writeFileSync("transfer.txt", "Files → WKWebView");
}
const id = "org.muon.sample";
const device = process.env.MUON_SIMULATOR;
const sim = (cmd, ...args) => output("xcrun", ["simctl", cmd, device, ...args]);
const app = join(root, "dist-muon", target, "muon-apple-sample.app");
const until = async (condition, seconds) => {
  for (let i = 0; i < seconds; i++) {
    if (await condition()) return;
    await wait(1000);
  }
  throw Error("Timed out waiting for " + condition);
};
// The node process and npm continue to run from this directory. Only app
// executables, CEF helpers and the service host belong to the window.
const stopped = async () => {
  const marker = "/" + basename(root) + "/";
  await until(
    () =>
      !output("ps", ["-ax", "-o", "command="])
        .split("\n")
        .some(
          (line) =>
            line.includes(marker) &&
            line.includes(".app/Contents/") &&
            line.includes("/MacOS/"),
        ),
    30,
  );
  console.log("Verified application and helper shutdown", target);
};
// Capture the running process before the test tears down its process group.
const capture = async () => {
  if (ios) {
    sim("io", "screenshot", join(diagnostics, "screen.png"));
    return;
  }
  const processes = output("ps", ["-ax", "-o", "pid=,ppid=,state=,command="])
    .split("\n")
    .filter(
      (line) =>
        line.includes(basename(root)) && line.includes(".app/Contents/"),
    );
  console.error(
    "Running app processes",
    processes.map((line) => line.split(" --")[0]),
  );
  console.error(
    "Renderer state",
    await evaluate(
      9132,
      "[location.href,document.readyState,document.body?.innerText]",
    ),
  );
  for (const executable of ["muon-apple-sample", "muon-service-host"]) {
    const main = processes.find((line) =>
      line
        .split(" --")[0]
        .trim()
        .endsWith("/MacOS/" + executable),
    );
    if (main) {
      const pid = main.trim().split(/\s+/)[0];
      run("sample", [
        pid,
        "2",
        "-file",
        join(diagnostics, executable + ".log"),
      ]);
    }
  }
};
const result = async (version) => {
  let previous;
  await until(async () => {
    if (ios) {
      let docs;
      try {
        docs = join(
          execFileSync(
            "xcrun",
            ["simctl", "get_app_container", device, id, "data"],
            { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
          ).trim(),
          "Documents",
        );
      } catch {
        return false;
      }
      const error = join(docs, "error.txt");
      if (existsSync(error)) throw Error(readFileSync(error, "utf8"));
      const marker = join(docs, "result.txt");
      if (
        !existsSync(marker) ||
        readFileSync(marker, "utf8") !== "passed " + version
      )
        return false;
      rmSync(marker);
      return true;
    }
    const { value, step } =
      (await evaluate(
        9132,
        "(()=>{const e=document.querySelector('output');return {value:e?.value,step:e?.dataset.step}})()",
      )) ?? {};
    if (step && step !== previous) {
      console.log("Renderer", target, version, step);
      previous = step;
    }
    if (
      value !== undefined &&
      value !== "Loading" &&
      !value.startsWith("passed ")
    )
      throw Error(value);
    return value === "passed " + version;
  }, 180).catch(async (error) => {
    await capture().catch((e) => console.error(e.message));
    throw error;
  });
  console.log("Verified renderer", target, version);
};
const prepare = JSON.parse(
  output(cli, ["prepare", "--target", target, "--json"]),
);
assert.equal(prepare.target, target);
run(cli, ["build", "--target", target]);
if (!ios) run("codesign", ["--verify", "--deep", "--strict", app]);
const relocated = join(root, "Moved Sample.app");
renameSync(app, relocated);
let child;
if (ios) {
  assert.equal(
    output("plutil", [
      "-extract",
      "CFBundleIdentifier",
      "raw",
      join(relocated, "Info.plist"),
    ]),
    id,
  );
  assert.ok(existsSync(join(relocated, "MuonResources/muon.json")));
  assert.ok(!existsSync(join(relocated, "Resources")));
  sim("install", relocated);
}
for (const version of ["1", "1 reopened"]) {
  if (ios) sim("launch", id);
  else
    child = spawn(
      join(relocated, "Contents/MacOS/muon-apple-sample"),
      macArgs,
      {
        stdio: "inherit",
      },
    );
  try {
    await result(version);
    if (!ios) {
      await evaluate(9132, "setTimeout(() => window.close(), 50); true");
      await until(
        () => child.exitCode !== null || child.signalCode !== null,
        30,
      ).catch(async (error) => {
        await capture().catch((e) => console.error(e.message));
        throw error;
      });
      assert.equal(child.exitCode, 0, "The application must close normally");
    }
  } finally {
    if (ios) sim("terminate", id);
    else if (child.exitCode === null && !child.signalCode) child.kill();
  }
  if (!ios) {
    await stopped();
    run("codesign", ["--verify", "--deep", "--strict", relocated]);
  }
}
let files;
const startDevelopment = () =>
  spawn(
    "npm",
    ["run", "dev", "--", "--", "--muon-target=" + (ios ? "ios" : "cef")],
    { stdio: "inherit", detached: true },
  );
const stopDevelopment = async (processHandle) => {
  try {
    process.kill(-processHandle.pid, "SIGTERM");
  } catch {}
  if (ios) {
    // Vite may have failed before the Simulator application was launched.
    try {
      sim("terminate", id);
    } catch {}
  } else await stopped();
};
if (ios && packages.length) process.env.VITE_MUON_CHECK_RESUME = "true";
const dev = startDevelopment();
delete process.env.VITE_MUON_CHECK_RESUME;
try {
  await result(1);
  const installed = ios ? sim("get_app_container", id, "app") : undefined;
  if (ios && packages.length) {
    // Move to Settings and back without terminating the original process.
    // The next HMR update must acquire fresh services and reject the old database handle.
    const running = sim("launch", id);
    sim("launch", "com.apple.Preferences");
    await wait(2500);
    assert.equal(
      sim("launch", id),
      running,
      "The app restarted instead of resuming",
    );
    await wait(1000);
  }
  if (checkFiles) {
    files = spawn(cli, ["files", "--target", "ios", "--cdp-port", "9133"], {
      stdio: "inherit",
    });
    await useFiles(until, "Upload");
  }
  writeFileSync("revision.js", "export const revision = 2;");
  await result(2);
  if (!ios) {
    await evaluate(9132, "setTimeout(() => window.close(), 50); true");
    await stopped();
  } else
    assert.equal(
      sim("get_app_container", id, "app"),
      installed,
      "HMR reinstalled the application",
    );
  if (checkFiles) {
    await useFiles(until, "Download");
    assert.equal(
      readFileSync("returned.txt", "utf8"),
      "Files → WKWebView → Files",
    );
  }
} finally {
  files?.kill();
  await stopDevelopment(dev);
}

// A web edit kept the same installation. Removing a permission must now change
// the installed native policy and deny a call that just succeeded.
if (ios && packages.length && !checkFiles) {
  const fingerprint = () =>
    readFileSync(
      join(
        sim("get_app_container", id, "app"),
        "MuonResources/development.sha256",
      ),
      "utf8",
    );
  const before = fingerprint();
  const config = JSON.parse(readFileSync("muon.json", "utf8"));
  const internal = config.plugin.plugins.find(
    (entry) => entry.name === "internal",
  );
  internal.allow = internal.allow.filter((path) => path !== "muon.fs.readFile");
  writeFileSync("muon.json", JSON.stringify(config));
  const changed = startDevelopment();
  try {
    await until(() => {
      let docs;
      try {
        docs = join(sim("get_app_container", id, "data"), "Documents");
      } catch {
        return false;
      }
      const error = join(docs, "error.txt");
      if (!existsSync(error)) return false;
      assert.match(readFileSync(error, "utf8"), /access denied/i);
      rmSync(error);
      return true;
    }, 120);
    assert.notEqual(fingerprint(), before, "Stale installed permissions");
    console.log("Verified Simulator reinstallation after removing readFile");
  } finally {
    await stopDevelopment(changed);
  }
}
