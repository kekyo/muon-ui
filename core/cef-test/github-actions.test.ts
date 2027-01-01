// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";
import { parse } from "yaml";

type Mapping = Record<string, unknown>;

const workflowPath = fileURLToPath(
  new URL("../../.github/workflows/ci.yml", import.meta.url),
);

const requireMapping = (value: unknown, description: string): Mapping => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${description} must be a mapping.`);
  }
  return value as Mapping;
};

const requireSequence = (value: unknown, description: string): unknown[] => {
  if (!Array.isArray(value)) {
    throw new Error(`${description} must be a sequence.`);
  }
  return value;
};

const requireString = (value: unknown, description: string): string => {
  if (typeof value !== "string") {
    throw new Error(`${description} must be a string.`);
  }
  return value;
};

const findStep = (steps: unknown[], name: string): Mapping => {
  const step = steps
    .map((value, index) => requireMapping(value, `Step ${index + 1}`))
    .find((value) => value.name === name);
  if (step === undefined) {
    throw new Error(`Workflow step was not found: ${name}`);
  }
  return step;
};

describe("GitHub Actions CI", () => {
  it("builds and tests on Ubuntu and macOS, analyzes all project languages, and does not publish", async () => {
    const workflow = requireMapping(
      parse(await readFile(workflowPath, "utf8")),
      "Workflow",
    );
    const triggers = requireMapping(workflow.on, "Workflow triggers");
    expect(Object.keys(triggers).sort()).toEqual([
      "pull_request",
      "push",
      "workflow_dispatch",
    ]);
    // An unfiltered push runs CI for every branch and tag.
    expect(triggers.push ?? {}).toEqual({});
    expect(workflow.permissions).toEqual({ contents: "read" });

    const jobs = requireMapping(workflow.jobs, "Workflow jobs");
    expect(Object.keys(jobs).sort()).toEqual([
      "apple",
      "assembled-archive",
      "build-test",
      "codeql",
      "consumer",
      "platform-tests",
    ]);
    for (const [jobName, value] of Object.entries(jobs)) {
      const job = requireMapping(value, `Job ${jobName}`);
      if (jobName === "apple") {
        expect(job.uses).toBe("./.github/workflows/apple.yml");
      } else {
        expect(job["runs-on"]).toBe(
          jobName === "consumer"
            ? "${{ matrix.runner }}"
            : jobName === "codeql"
              ? "ubuntu-latest"
              : "ubuntu-24.04",
        );
      }
    }

    const apple = requireMapping(
      parse(
        await readFile(
          new URL("../../.github/workflows/apple.yml", import.meta.url),
          "utf8",
        ),
      ),
      "Apple workflow",
    );
    expect(apple.permissions).toEqual({ contents: "read" });
    const runtime = requireMapping(
      requireMapping(apple.jobs, "Apple jobs").runtime,
      "Apple runtime",
    );
    expect(runtime["runs-on"]).toBe("${{ matrix.runner }}");
    const platforms = [
      { runner: "macos-26", target: "macos-arm64" },
      { runner: "macos-26-intel", target: "macos-amd64" },
      { runner: "macos-26", target: "ios" },
    ];
    expect(runtime.strategy).toEqual({
      "fail-fast": false,
      matrix: {
        include: platforms.map((p) => ({
          ...p,
          arch: p.target === "macos-amd64" ? "x86_64" : "arm64",
        })),
      },
    });
    const runtimeSteps = requireSequence(runtime.steps, "Apple runtime steps");
    expect(
      findStep(runtimeSteps, "Exercise offline and development launches").run,
    ).toContain("core/apple/smoke.mjs");
    const assembly = requireMapping(
      jobs["assembled-archive"],
      "Archive assembly",
    );
    expect(assembly.needs).toEqual(["platform-tests", "apple"]);
    expect(assembly.if).toBe("!cancelled() && needs.apple.result == 'success'");
    const assemblySteps = requireSequence(assembly.steps, "Archive steps");
    const merge = findStep(assemblySteps, "Verify native inputs and pack once");
    expect(merge.run).toContain(
      "node core/apple/payload.mjs merge ui/dist .run/apple",
    );
    expect(merge.run).toContain(
      "npm pack --workspace muon-ui --ignore-scripts",
    );
    const consumer = requireMapping(jobs.consumer, "Archive consumers");
    expect(consumer.needs).toBe("assembled-archive");
    expect(consumer.if).toBe(
      "!cancelled() && needs.assembled-archive.result == 'success'",
    );
    expect(consumer.strategy).toEqual({
      "fail-fast": false,
      matrix: {
        include: [{ runner: "ubuntu-24.04", target: "ubuntu" }, ...platforms],
      },
    });
    const consumerSteps = requireSequence(consumer.steps, "Consumer steps");
    expect(
      findStep(consumerSteps, "Check the installed archive").run,
    ).toContain("shasum -a 256 -c SHA256SUMS");
    const gate = requireMapping(jobs["build-test"], "Build/test result");
    expect(gate.name).toBe("Build and test");
    expect(gate.needs).toEqual(["platform-tests", "consumer"]);
    expect(gate.if).toBe("always()");
    const check = findStep(
      requireSequence(gate.steps, "Result steps"),
      "Check test results",
    );
    expect(check.env).toEqual({
      RESULT: "${{ needs.platform-tests.result }}",
      CONSUMER: "${{ needs.consumer.result }}",
    });
    expect(check.run).toBe(
      'test "$RESULT" = success && test "$CONSUMER" = success',
    );

    const buildTestJob = requireMapping(
      jobs["platform-tests"],
      "Platform tests",
    );
    expect(buildTestJob.strategy).toEqual({
      "fail-fast": false,
      matrix: { suite: ["desktop", "packages"] },
    });
    expect(buildTestJob["timeout-minutes"]).toBe(120);
    expect(buildTestJob.permissions).toEqual({ contents: "read" });
    const buildTestSteps = requireSequence(
      buildTestJob.steps,
      "Build/test steps",
    );
    const checkout = findStep(buildTestSteps, "Checkout repository");
    expect(checkout.with).toEqual({
      "persist-credentials": false,
      submodules: "recursive",
    });

    const setupNode = findStep(buildTestSteps, "Set up Node.js");
    expect(setupNode.with).toEqual({ cache: "npm", "node-version": 24 });

    const android = requireMapping(
      parse(
        await readFile(
          new URL(
            "../../.github/actions/setup-android/action.yml",
            import.meta.url,
          ),
          "utf8",
        ),
      ),
      "Android setup",
    );
    const androidRuns = requireMapping(
      android.runs,
      "Android composite action",
    );
    expect(androidRuns.using).toBe("composite");
    const androidSteps = requireSequence(androidRuns.steps, "Android steps");
    const setupAction = "./.github/actions/setup-android";
    const setup = buildTestSteps.find(
      (step) => requireMapping(step, "Platform step").uses === setupAction,
    );
    expect(setup).toMatchObject({ if: "matrix.suite == 'packages'" });
    expect(consumerSteps).toContainEqual(
      expect.objectContaining({
        uses: setupAction,
        if: "matrix.target == 'ubuntu'",
      }),
    );
    const setupJava = findStep(androidSteps, "Set up Java");
    const javaOptions = requireMapping(setupJava.with, "Java setup options");
    expect(javaOptions.cache).toBe("gradle");
    expect(javaOptions["cache-path"]).toBe(
      [
        "~/.gradle/caches/modules-2/files-*",
        "~/.gradle/caches/modules-2/metadata-*",
      ].join("\n"),
    );

    const dependencies = requireString(
      findStep(buildTestSteps, "Install build dependencies").run,
      "Dependency installation command",
    );
    for (const packageName of [
      "cppcheck",
      "g++-mingw-w64",
      "libgtk-3-dev",
      "ninja-build",
      "wine32:i386",
      "wine64",
      "xvfb",
    ]) {
      expect(dependencies).toContain(packageName);
    }

    expect(findStep(buildTestSteps, "Install npm dependencies").run).toBe(
      "npm ci",
    );
    const desktop = findStep(buildTestSteps, "Test desktop workspaces");
    const packages = findStep(
      buildTestSteps,
      "Test package and Android workspaces",
    );
    expect(desktop.if).toBe("matrix.suite == 'desktop'");
    expect(packages.if).toBe("matrix.suite == 'packages'");
    const mirror = findStep(androidSteps, "Configure Maven Central mirror");
    expect(androidSteps.indexOf(setupJava)).toBeLessThan(
      androidSteps.indexOf(mirror),
    );
    expect(buildTestSteps.indexOf(setup)).toBeLessThan(
      buildTestSteps.indexOf(packages),
    );
    const installMirror = requireString(mirror.run, "Gradle mirror setup");
    expect(installMirror).toContain("$HOME/.gradle/init.d");
    expect(installMirror).toContain(
      ".github/gradle/central-mirror.init.gradle",
    );

    const packageCommands = requireString(packages.run, "Package tests");
    expect(packageCommands).toContain("npm run test:common");
    const rootPackage = JSON.parse(
      await readFile(new URL("../../package.json", import.meta.url), "utf8"),
    );
    const cppcheck = findStep(buildTestSteps, "Run cppcheck");
    expect(cppcheck.if).toBe("matrix.suite == 'packages'");
    expect(cppcheck.run).toBe("npm run test:cppcheck");
    expect(rootPackage.scripts.test.split(" && ")).toContain(cppcheck.run);
    const workspaceTests = [
      requireString(desktop.run, "Desktop tests"),
      packageCommands,
    ]
      .flatMap((command) => command.split("\n"))
      .filter((line) => line.startsWith("npm test "))
      .flatMap((line) =>
        [...line.matchAll(/--workspace ([\w/-]+)/g)].map((match) => match[1]),
      );
    expect(workspaceTests.sort()).toEqual([...rootPackage.workspaces].sort());
    for (const name of [
      "Test independent plugin toolchains",
      "Build distribution runtimes",
      "Test staged consumer runtimes",
      "Test Linux packages from the independent npm consumer",
      "Enable KVM for Android E2E",
      "Test Android runtime and independent npm consumer",
    ]) {
      expect(findStep(buildTestSteps, name).if).toBe(
        "matrix.suite == 'packages'",
      );
    }

    const cefCache = findStep(buildTestSteps, "Cache CEF");
    expect(cefCache.uses).toBe(
      "actions/cache@55cc8345863c7cc4c66a329aec7e433d2d1c52a9",
    );
    const cefCacheConfiguration = requireMapping(
      cefCache.with,
      "CEF cache configuration",
    );
    expect(requireString(cefCacheConfiguration.path, "CEF cache paths")).toBe(
      [
        "~/.cache/muon/cef-catalog.json",
        "~/.cache/muon/artifacts/cef",
        "core/cef/.cef",
      ].join("\n"),
    );
    const cefCacheKey = requireString(
      cefCacheConfiguration.key,
      "CEF cache key",
    );
    expect(cefCacheKey).toContain("hashFiles(");
    expect(cefCacheKey).not.toContain("github.sha");

    const nativeCache = findStep(buildTestSteps, "Cache native dependencies");
    expect(nativeCache.uses).toBe(
      "actions/cache@55cc8345863c7cc4c66a329aec7e433d2d1c52a9",
    );
    const nativeCacheConfiguration = requireMapping(
      nativeCache.with,
      "Native cache configuration",
    );
    expect(
      requireString(nativeCacheConfiguration.path, "Native cache paths"),
    ).toBe(
      ["builder/.deps", "core/cef/.deps/*.tar.gz", "core/cef/.deps/src"].join(
        "\n",
      ),
    );
    const nativeCacheKey = requireString(
      nativeCacheConfiguration.key,
      "Native cache key",
    );
    expect(nativeCacheKey).toContain("steps.native-toolchain.outputs");
    expect(nativeCacheKey).toContain("hashFiles(");
    expect(nativeCacheKey).toContain("builder/build.sh");
    expect(nativeCacheKey).not.toContain("github.sha");

    const nativeToolchainCommand = requireString(
      findStep(buildTestSteps, "Identify native toolchain").run,
      "Native toolchain identification command",
    );
    for (const tool of [
      "gcc",
      "ar",
      "ranlib",
      "i686-w64-mingw32-gcc",
      "i686-w64-mingw32-ar",
      "i686-w64-mingw32-ranlib",
      "x86_64-w64-mingw32-gcc",
      "x86_64-w64-mingw32-ar",
      "x86_64-w64-mingw32-ranlib",
    ]) {
      expect(nativeToolchainCommand).toContain(tool);
    }
    expect(nativeToolchainCommand).toContain("command -v");
    expect(nativeToolchainCommand).toContain("--version");

    expect(
      buildTestSteps.some(
        (value, index) =>
          requireMapping(value, `Build/test step ${index + 1}`).uses !==
            undefined &&
          requireString(
            requireMapping(value, `Build/test step ${index + 1}`).uses,
            `Build/test action ${index + 1}`,
          ).startsWith("github/codeql-action/"),
      ),
    ).toBe(false);

    const codeqlJob = requireMapping(jobs.codeql, "CodeQL job");
    expect(codeqlJob["timeout-minutes"]).toBe(30);
    expect(codeqlJob.permissions).toEqual({
      contents: "read",
      "security-events": "write",
    });
    const strategy = requireMapping(codeqlJob.strategy, "CodeQL strategy");
    const matrix = requireMapping(strategy.matrix, "CodeQL matrix");
    expect(requireSequence(matrix.language, "CodeQL languages").sort()).toEqual(
      ["actions", "c-cpp", "javascript-typescript"],
    );
    const codeqlSteps = requireSequence(codeqlJob.steps, "CodeQL steps");
    expect(findStep(codeqlSteps, "Checkout repository").with).toEqual({
      "persist-credentials": false,
      submodules: "recursive",
    });
    const initializeCodeql = findStep(codeqlSteps, "Initialize CodeQL");
    expect(initializeCodeql.with).toEqual({
      "build-mode": "none",
      languages: "${{ matrix.language }}",
    });
    const analyzeCodeql = findStep(codeqlSteps, "Analyze");
    expect(analyzeCodeql.uses).toBe(
      "github/codeql-action/analyze@5595ccaf912efad79be6eef63a5619ff05969be3",
    );
    expect(analyzeCodeql.with).toEqual({
      category: "/language:${{ matrix.language }}",
    });
    expect(codeqlSteps.indexOf(initializeCodeql)).toBeLessThan(
      codeqlSteps.indexOf(analyzeCodeql),
    );

    const allSteps = [
      ...buildTestSteps,
      ...androidSteps,
      ...runtimeSteps,
      ...assemblySteps,
      ...consumerSteps,
      ...codeqlSteps,
    ].map((value, index) =>
      requireMapping(value, `Combined step ${index + 1}`),
    );
    const externalActions = allSteps
      .map((step) => step.uses)
      .filter((value): value is string => typeof value === "string")
      .filter((value) => !value.startsWith("./"));
    expect(externalActions.length).toBeGreaterThan(0);
    const allowedActions = [
      "actions/cache",
      "actions/download-artifact",
      "actions/upload-artifact",
      "actions/checkout",
      "actions/setup-node",
      "actions/setup-java",
      "reactivecircus/android-emulator-runner",
      "github/codeql-action/analyze",
      "github/codeql-action/init",
    ];
    for (const action of externalActions) {
      expect(action).toMatch(/^[^@\s]+@[0-9a-f]{40}$/);
      expect(allowedActions).toContain(action.split("@", 1)[0]);
    }

    for (const [index, value] of codeqlSteps.entries()) {
      expect(
        requireMapping(value, `CodeQL step ${index + 1}`).run,
      ).toBeUndefined();
    }

    const runCommands = allSteps
      .map((step) => step.run)
      .filter((value): value is string => typeof value === "string")
      .join("\n");
    // CI consumers need the baseline distribution build. Release packaging
    // and publication remain disabled; only build_package's dist mode is used.
    expect(runCommands).not.toMatch(
      /(?:build_package\.sh(?!\s+--target\s+dist\b)|build:dist|npm\s+run\s+pack|npm\s+publish)/,
    );
  });
});
