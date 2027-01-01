// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { expect, it } from "vitest";

const execFileAsync = promisify(execFile);
const vitestCli = fileURLToPath(
  new URL("../../node_modules/vitest/vitest.mjs", import.meta.url),
);

it.each([
  { exclude: true, expectedWindows: [] },
  { exclude: false, expectedWindows: ["service-host-windows.test.ts"] },
])(
  "selects the requested service host suites with Windows exclusion set to $exclude",
  async ({ exclude, expectedWindows }) => {
    const { stdout } = await execFileAsync(process.execPath, [
      vitestCli,
      "list",
      "--filesOnly",
      ...(exclude ? ["--exclude", "service-host-windows.test.ts"] : []),
      "service-host.test.ts",
      "service-host-windows.test.ts",
    ]);
    expect(stdout.match(/service-host\.test\.ts/g)).toHaveLength(1);
    expect(stdout.match(/service-host-windows\.test\.ts/g) ?? []).toEqual(
      expectedWindows,
    );
  },
);

it.each([
  "windows-path.test.ts",
  "windows-builder-path.test.ts",
  "notifications-windows.test.ts",
  "service-host-windows.test.ts",
  "services-windows.test.ts",
])("skips %s before preparation without a configured machine", async (file) => {
  const directory = await mkdtemp(join(tmpdir(), "muon-unconfigured-e2e-"));
  const reportPath = join(directory, "report.json");
  try {
    let stderr = "";
    try {
      const result = await execFileAsync(
        process.execPath,
        [
          vitestCli,
          "run",
          file,
          "--config",
          "fixtures/windows-e2e-unconfigured.config.ts",
          "--reporter=json",
          `--outputFile=${reportPath}`,
        ],
        {
          cwd: fileURLToPath(new URL(".", import.meta.url)),
          env: {
            ...process.env,
            MUON_E2E_AGENT_SECTION: `unconfigured-${randomUUID()}`,
          },
          maxBuffer: 4 * 1024 * 1024,
        },
      );
      stderr = result.stderr;
    } catch (error) {
      let report = "";
      try {
        report = await readFile(reportPath, "utf8");
      } catch {
        // Runner startup failures may occur before a report is created.
      }
      throw new Error(`${String(error)}\n${report}`, { cause: error });
    }
    const report = JSON.parse(await readFile(reportPath, "utf8"));
    expect(report.success).toBe(true);
    expect(report.numTotalTests).toBeGreaterThan(0);
    expect(report.numPendingTests).toBe(report.numTotalTests);
    expect(report.numFailedTests).toBe(0);
    expect(stderr).toContain("Skipping");
    expect(stderr).toContain("was not found");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
