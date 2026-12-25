import { test } from "node:test";
import assert from "node:assert/strict";
import { createIosClient } from "./transport.mts";

test("uses shared WebView RPC for bytes, parallel reads and rejections", async () => {
  const c = createIosClient(async (message) => {
    if (message.functionPath === "denied") throw new Error("denied");
    if (message.functionPath === "echo")
      return { bytes: message.arguments[0].bytes };
    return message.arguments[0];
  });
  for (const bytes of [new Uint8Array(), new Uint8Array(131072).fill(187)]) {
    assert.deepEqual(
      new Uint8Array(await c.call("key", "echo", [bytes])),
      bytes,
    );
  }
  assert.deepEqual(
    await Promise.all(["1", "日本語"].map((s) => c.call("key", "text", [s]))),
    ["1", "日本語"],
  );
  await assert.rejects(c.call("key", "denied", []), /denied/);
  c.dispose();
  await assert.rejects(c.call("key", "echo", []));
});

test("exposes only the selected plugin calls and rejects messages from disposed pages", async () => {
  const { runInNewContext } = await import("node:vm");
  const { execFileSync } = await import("node:child_process");
  const { fileURLToPath } = await import("node:url");
  const script = execFileSync(
    fileURLToPath(
      new URL("../../../node_modules/.bin/rolldown", import.meta.url),
    ),
    [
      fileURLToPath(new URL("renderer.mts", import.meta.url)),
      "--format",
      "iife",
    ],
    { encoding: "utf8" },
  );
  for (const simple of [false, true]) {
    const calls = [];
    const events = {};
    const context = {
      __muonSimple: simple,
      __muonFunctions: ["muon.echo.echo", "muon.counter.increment"],
      queueMicrotask,
      TextEncoder,
      TextDecoder,
      atob,
      btoa,
      setTimeout,
      clearTimeout,
      console,
      addEventListener: (type, handler) => {
        events[type] = handler;
      },
      webkit: {
        messageHandlers: {
          muon: {
            postMessage: async (message) => {
              calls.push(message);
              if (message.functionPath === "muon.environments.getRuntimeInfo")
                throw Error("Muon access denied");
              if (message.functionPath === "muon.sqlite.open") {
                const { operation, parameters } = JSON.parse(
                  message.arguments[0],
                );
                if (operation === "open" && parameters.name === "notes")
                  return '{"value":{"db":"7"}}';
                if (operation === "close" && parameters.db === "7")
                  return '{"value":null}';
                throw Error("Unexpected SQLite operation");
              }
              return message.arguments[0];
            },
          },
        },
      },
    };
    runInNewContext(script, context);
    assert.equal(
      await context.__muon_plugin_call("probe", "muon.fs.readTextFile", [
        "日本語",
      ]),
      "日本語",
    );
    assert.equal(calls[0].capabilityId, "probe");
    if (simple) {
      const db = await context.muon.sqlite.open("notes");
      await db.release();
      await db.release();
      assert.equal(
        calls.filter((call) => call.functionPath === "muon.sqlite.open").length,
        2,
      );
      assert.equal(await context.muon.echo.echo(42), 42);
      assert.equal(context.muon.echo.unknown, undefined);
      await assert.rejects(
        context.muon.environments.getRuntimeInfo(),
        /denied/,
      );
    } else assert.equal(context.muon, undefined);
    events.pagehide({ persisted: false });
    assert.equal(context.__muon_plugin_call, undefined);
    if (simple)
      await assert.rejects(context.muon.counter.increment(2), /disposed/);
  }
});
