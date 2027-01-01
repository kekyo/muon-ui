// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { buildMuonApp } from "../common/build.ts";
import { build as viteBuild } from "vite";
import muon from "../common/vite.ts";
import { allMuonTargets } from "../cef/targets.ts";
import type {
  InternalMuonBuildOptions,
  MuonBuildOptions,
} from "../common/build-types.ts";
import { createMuonProgressRenderer } from "../common/progress.ts";
import type { MuonAndroidApplicationInput } from "../android/build.ts";

const { desktop, android } = vi.hoisted(() => ({
  desktop: vi.fn(async (options: MuonBuildOptions) => ({
    root: options.root,
    appId: "app",
    appName: "app",
    targets: (options.targets ?? []).map((target) => ({ target })),
  })),
  android: vi.fn(async (input: MuonAndroidApplicationInput) => ({
    target: "android",
    applicationId: input.applicationId,
    packagePath: join(input.outputDirectory, "app.apk"),
    signing: "debug",
  })),
}));
vi.mock("../cef/build.ts", () => ({
  buildDesktopMuonApp: desktop,
  resolveMuonNodeServiceProjectsForBuildConfig: async () => [],
}));
vi.mock("../android/build.ts", () => ({ buildAndroidApplication: android }));

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "muon-targets-"));
  await writeFile(
    join(root, "package.json"),
    JSON.stringify({ name: "app", version: "1.2.3" }),
  );
  await mkdir(join(root, "assets"));
  await writeFile(join(root, "assets/index.html"), "<main>test</main>");
  vi.stubEnv("ANDROID_HOME", join(root, "sdk"));
});
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  await rm(root, { recursive: true, force: true });
});

it.each([{}, { allTargets: true }])(
  "includes Android with all desktop targets when the SDK is installed (%o)",
  async (selection) => {
    await mkdir(join(root, "sdk/platforms"), { recursive: true });
    const result = await buildMuonApp({ root, ...selection });
    expect(result.targets.map((t) => t.target)).toEqual([
      ...allMuonTargets,
      "android",
    ]);
    expect(android).toHaveBeenCalledOnce();
    expect(desktop).toHaveBeenCalledOnce();
  },
);

it.each([{}, { targets: ["linux-amd64", "android"] }])(
  "reports an absent SDK once and keeps the other targets (%o)",
  async (selection) => {
    const output = vi.spyOn(process.stderr, "write").mockReturnValue(true);
    const result = await buildMuonApp({ root, ...selection });
    expect(result.targets.map((t) => t.target)).toEqual(
      "targets" in selection ? ["linux-amd64"] : [...allMuonTargets],
    );
    expect(android).not.toHaveBeenCalled();
    expect(
      output.mock.calls.filter(([line]) =>
        /info.*Android SDK.*not found.*exclud/i.test(String(line)),
      ),
    ).toHaveLength(1);
  },
);

it("fails instead of producing an empty Android-only build", async () => {
  const output = vi.spyOn(process.stderr, "write").mockReturnValue(true);
  await expect(buildMuonApp({ root, targets: ["android"] })).rejects.toThrow(
    /Android SDK not found/,
  );
  expect(output).toHaveBeenCalledWith(
    expect.stringMatching(/info.*Android SDK.*not found.*exclud/i),
  );
  expect(android).not.toHaveBeenCalled();
  expect(desktop).not.toHaveBeenCalled();
});

it("prints the SDK notice on its own line after Vite progress", async () => {
  const output = vi.spyOn(process.stderr, "write").mockReturnValue(true);
  const renderer = createMuonProgressRenderer();
  try {
    renderer.report({ phase: "build", status: "Running Vite build" });
    const options: InternalMuonBuildOptions = {
      root,
      browserProfilePathOverride: undefined,
      progress: renderer.report,
    };
    await buildMuonApp(options);
  } finally {
    renderer.flush();
  }
  const log = output.mock.calls.map(([chunk]) => String(chunk)).join("");
  expect(log).toMatch(/\nmuon info: Android SDK not found.*\n/u);
  expect(log.match(/muon info:/gu)).toHaveLength(1);
});

it("does not infer Android for a desktop selection", async () => {
  const output = vi.spyOn(process.stderr, "write").mockReturnValue(true);
  await buildMuonApp({ root, targets: ["linux-amd64"] });
  await buildMuonApp({ root, allTargets: false });
  expect(android).not.toHaveBeenCalled();
  expect(output).not.toHaveBeenCalled();
});

it("resolves the SDK relative to the project config, ahead of the environment", async () => {
  await mkdir(join(root, "config/sdk/platforms"), { recursive: true });
  await writeFile(
    join(root, "config/app.json"),
    JSON.stringify({ android: { sdkPath: "sdk" } }),
  );
  await buildMuonApp({ root, configPath: "config/app.json" });
  expect(android.mock.calls[0]?.[0].sdkPath).toBe(join(root, "config/sdk"));
});

it("propagates Android build errors when an SDK is present", async () => {
  await mkdir(join(root, "sdk/platforms"), { recursive: true });
  android.mockRejectedValueOnce(new Error("Missing Build Tools"));
  await expect(buildMuonApp({ root })).rejects.toThrow("Missing Build Tools");
});

it.each([{}, { targets: ["linux-amd64", "android"] }])(
  "generates separate Vite assets and permissions per backend (%o)",
  async (selection) => {
    await mkdir(join(root, "sdk/platforms"), { recursive: true });
    await writeFile(
      join(root, "main.ts"),
      'export { getConfigValues } from "muon:environments";',
    );
    const original = android.getMockImplementation()!;
    let androidSource = "";
    android.mockImplementationOnce(async (input) => {
      androidSource = await readFile(
        join(input.assetsDirectory, "app.mjs"),
        "utf8",
      );
      return await original(input);
    });
    await viteBuild({
      root,
      configFile: false,
      logLevel: "silent",
      build: {
        target: "esnext",
        minify: false,
        lib: {
          entry: join(root, "main.ts"),
          formats: ["es"],
          fileName: () => "app.mjs",
        },
      },
      plugins: [
        muon({
          build: selection,
          pluginAccess: {
            mode: "validate",
            plugins: [
              {
                name: "internal",
                imports: [
                  {
                    sources: ["main.ts"],
                    allow: ["muon.environments.getConfigValues"],
                  },
                ],
              },
            ],
          },
        }),
      ],
    });
    const desktopSource = await readFile(join(root, "dist/app.mjs"), "utf8");
    const desktopPolicy = desktop.mock.calls[0]![0].runtimePluginConfig;
    const androidPolicy = android.mock.calls[0]![0].pluginAccess;
    expect(desktopPolicy?.mode).toBe("validate");
    expect(androidPolicy.mode).toBe("validate");
    if (desktopPolicy?.mode !== "validate" || androidPolicy.mode !== "validate")
      throw new Error("Expected validation");
    const desktopId = desktopPolicy.capabilities[0]!.id;
    const androidId = androidPolicy.capabilities[0]!.id;
    expect(desktopSource).toContain(desktopId);
    expect(androidSource).toContain(androidId);
    expect(androidId).not.toBe(desktopId);
    expect(android).toHaveBeenCalledOnce();
    expect(desktop).toHaveBeenCalledOnce();
  },
);
