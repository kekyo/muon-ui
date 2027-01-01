// muon - Multi-platform GUI application framework that uses CEF as its backend
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

import prettierMax from "prettier-max";
import screwUp from "screw-up";
import { defineConfig } from "vitest/config";
import type { UserConfig } from "vite";
import { buildMuonNotificationRenderer } from "../core/common/build-notification-renderer.mjs";
import { buildMuonServerRenderer } from "../core/cef/build-server-renderer.ts";
import {
  buildMuonRendererSource,
  buildMuonServiceRenderer,
} from "../core/common/build-service-renderer.mts";

import muonNodePackageJson from "../node/package.json" with { type: "json" };

const testFile = "*.{test,spec}.?(c|m)[jt]s?(x)";

export default defineConfig(async ({ mode }): Promise<UserConfig> => {
  if (mode === "android-files")
    return {
      root: resolve("android-files"),
      base: "./",
      build: {
        target: "es2022",
        outDir: resolve("dist/android-files/main"),
        emptyOutDir: true,
        rolldownOptions: {
          onLog: (level, log, forward) => {
            // This entire page runs in CEF. MUI's React Server Components
            // boundary has no effect in a browser-only build.
            if (
              log.code === "MODULE_LEVEL_DIRECTIVE" &&
              log.message.includes('"use client"') &&
              log.message.includes("@mui/")
            )
              return;
            forward(level, log);
          },
        },
      },
    };
  const isCjs = mode === "cjs";
  const isAndroidHost = mode === "android-host";
  const isLinuxDependencies = mode === "linux-dependencies";

  return {
    define: {
      __MUON_FILE_DROPS_SOURCE__: JSON.stringify(
        await readFile(
          new URL("../core/cef/renderer/file-drops.js", import.meta.url),
          "utf8",
        ),
      ),
      __MUON_ABORT_SOURCE__: JSON.stringify(
        await readFile(
          new URL("../core/cef/renderer/abort.js", import.meta.url),
          "utf8",
        ),
      ),
      __MUON_FS_SETUP_SOURCE__: JSON.stringify(
        await readFile(
          new URL("../core/cef/renderer/fs-setup.js", import.meta.url),
          "utf8",
        ),
      ),
      __MUON_PERMISSION_RENDERER_SOURCE__: JSON.stringify(
        await buildMuonRendererSource({
          target: "es2022",
          minify: false,
          lib: {
            entry: fileURLToPath(
              new URL(
                "../core/android/renderer/permissions.ts",
                import.meta.url,
              ),
            ),
            name: "MuonPermissionRenderer",
            formats: ["iife"],
          },
        }),
      ),
      __MUON_SERVICE_RENDERER_SOURCE__: JSON.stringify(
        await buildMuonServiceRenderer(),
      ),
      __MUON_SERVER_RENDERER_SOURCE__: JSON.stringify(
        await buildMuonServerRenderer(),
      ),
      __MUON_NOTIFICATION_RENDERER_SOURCE__: JSON.stringify(
        await buildMuonNotificationRenderer(),
      ),
      __MUON_NODE_SUPPORTED_ENGINE_RANGE__: JSON.stringify(
        muonNodePackageJson.engines.node,
      ),
    },
    plugins: [
      prettierMax(),
      screwUp({
        outputMetadataFile: true,
        outputMetadataFilePath: "common/generated/packageMetadata.ts",
      }),
    ],
    build: {
      emptyOutDir: isCjs || isAndroidHost || isLinuxDependencies,
      outDir: isLinuxDependencies
        ? ".build/linux-dependencies"
        : isAndroidHost
          ? ".build/android-host"
          : "dist",
      lib: {
        entry: isLinuxDependencies
          ? { "linux-dependencies": "cef/linux-dependencies-cli.ts" }
          : isAndroidHost
            ? { index: "android/index.ts" }
            : isCjs
              ? {
                  cli: "common/cli.ts",
                  index: "common/index.ts",
                  vite: "common/vite.ts",
                }
              : {
                  index: "common/index.ts",
                  vite: "common/vite.ts",
                },
        formats: isLinuxDependencies
          ? ["es"]
          : isAndroidHost
            ? ["es", "cjs"]
            : [isCjs ? "cjs" : "es"],
        fileName: (format, entryName) =>
          `${entryName}${format === "es" ? ".mjs" : ".cjs"}`,
      },
      minify: false,
      sourcemap: true,
      target: "node20",
      rolldownOptions: {
        platform: "node",
        // Required formatting and type checking dominate these small bundles.
        // prettier-max reports their timings; retain output correctness checks.
        checks: { bundlerTimings: false },
        external: [
          /^node:/,
          "adm-zip",
          "commander",
          "chokidar",
          "funcity",
          "sharp",
          "tar-vern",
          "tar-vern/node",
          "vite",
          "ws",
        ],
        output: {
          preserveModules: false,
        },
      },
    },
    test: {
      environment: "node",
      fileParallelism: true,
      restoreMocks: true,
      hookTimeout: 60000,
      testTimeout: 60000,
      projects: [
        {
          extends: true,
          test: {
            name: "ui",
            include: [`{android,cef,common}-test/**/${testFile}`],
          },
        },
        {
          extends: true,
          test: {
            name: "ui-linux-service-host",
            include: [`linux-service-host-test/**/${testFile}`],
            globalSetup: "./linux-service-host-test/setup.ts",
          },
        },
      ],
    },
    resolve: {
      alias: {
        "@muon": resolve("src"),
      },
    },
  };
});
