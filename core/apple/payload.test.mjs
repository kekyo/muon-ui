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
