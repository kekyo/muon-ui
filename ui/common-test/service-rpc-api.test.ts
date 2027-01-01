// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { expect, it, vi } from "vitest";
import {
  createMuonServicesApi,
  type MuonServiceHandle,
} from "../../core/common/renderer/services.ts";

const definition = {
  schemaVersion: 1,
  methods: {
    echo: { parameters: ["uint64"], returns: "uint64", errors: [] },
  },
  events: {},
};

it("binds validated calls to each acquired reference and closes only the released handle", async () => {
  let nextReference = 0;
  const native = vi.fn(async (name: string, json: string) => {
    const request = JSON.parse(json);
    if (name === "acquire")
      return JSON.stringify({
        serviceId: "worker",
        refId: String(++nextReference),
        generation: "9007199254740993",
      });
    if (name === "release") return "null";
    expect(name).toBe("rpc");
    expect(request.serviceId).toBe("worker");
    expect(request.generation).toBe("9007199254740993");
    if (request.action === "describe") return JSON.stringify(definition);
    if (request.action === "begin") {
      expect(request.payload).toEqual({
        method: "echo",
        arguments: ["18446744073709551615"],
      });
      return '{"callId":"1"}';
    }
    if (request.action === "result")
      return '{"status":"ok","value":"18446744073709551615"}';
    expect(request.action).toBe("callbackNext");
    return '{"done":true}';
  });
  const api = createMuonServicesApi(native);
  const first = await api.acquire<
    MuonServiceHandle & {
      echo(value: bigint): Promise<bigint>;
    }
  >("worker");
  const second = await api.acquire("worker");
  expect(first.interface).toEqual(definition);
  const echo = first.echo;
  expect(await echo((1n << 64n) - 1n)).toBe((1n << 64n) - 1n);
  expect(await first.call("echo", [(1n << 64n) - 1n])).toBe((1n << 64n) - 1n);
  const closing = first.release();
  await expect(echo(1n)).rejects.toMatchObject({ code: "closed" });
  expect(first.release()).toBe(closing);
  await expect(first.call("echo", [(1n << 64n) - 1n])).rejects.toMatchObject({
    code: "closed",
  });
  await closing;
  expect(await second.call("echo", [(1n << 64n) - 1n])).toBe((1n << 64n) - 1n);
  const begins = native.mock.calls.filter(
    ([name, json]) => name === "rpc" && JSON.parse(json).action === "begin",
  );
  expect(begins.map(([, json]) => JSON.parse(json).refId)).toEqual([
    "1",
    "1",
    "2",
  ]);
  await second.release();
});

it("only binds declared methods and leaves handle, prototype and implicit operations alone", async () => {
  const reserved = [
    "id",
    "generation",
    "interface",
    "call",
    "subscribe",
    "release",
    "constructor",
    "toString",
    "valueOf",
    "then",
    "toJSON",
  ];
  const methods = Object.fromEntries(
    [...reserved, "ping", "fail"].map((name) => [
      name,
      { parameters: [], returns: "string", errors: [] },
    ]),
  );
  const calls: string[] = [];
  const api = createMuonServicesApi(async (name, json) => {
    if (name === "acquire")
      return '{"serviceId":"worker","refId":"1","generation":"2"}';
    if (name === "release") return "null";
    const { action, payload } = JSON.parse(json);
    if (action === "describe")
      return JSON.stringify({ ...definition, methods });
    if (action === "begin") {
      expect(payload.arguments).toEqual([]);
      calls.push(payload.method);
      return JSON.stringify({ callId: String(calls.length) });
    }
    if (action === "result") {
      const method = calls[Number(payload.callId) - 1];
      return method === "fail"
        ? '{"status":"error","code":"unavailable","message":"offline"}'
        : JSON.stringify({ status: "ok", value: method });
    }
    expect(action).toBe("callbackNext");
    return '{"done":true}';
  });
  const handle = (await api.acquire("worker")) as MuonServiceHandle & {
    ping(): Promise<string>;
    fail(): Promise<string>;
  };
  expect(Object.isFrozen(handle)).toBe(true);
  expect(JSON.parse(JSON.stringify(handle))).toMatchObject({
    id: "worker",
    generation: "2",
    interface: { methods },
  });
  expect(handle.constructor).toBe(Object);
  expect(handle.valueOf()).toBe(handle);
  expect(handle.toString()).toBe("[object Object]");
  expect("undeclared" in handle).toBe(false);
  await expect(handle.subscribe("missing", () => {})).rejects.toThrow(
    "Invalid service subscription",
  );
  expect(calls).toEqual([]);
  for (const name of reserved) expect(await handle.call(name, [])).toBe(name);
  expect(await handle.ping()).toBe("ping");
  await expect(handle.fail()).rejects.toMatchObject({
    code: "unavailable",
    message: "offline",
  });
  await handle.release();
  expect(calls).toEqual([...reserved, "ping", "fail"]);
});

it("forwards an array as one argument and scopes a callback to the direct call", async () => {
  let reply!: (json: string) => void;
  const result = new Promise<string>((resolve) => {
    reply = resolve;
  });
  let delivered = false;
  const api = createMuonServicesApi(async (name, json) => {
    if (name === "acquire")
      return '{"serviceId":"worker","refId":"1","generation":"1"}';
    if (name === "release") return "null";
    const { action, payload } = JSON.parse(json);
    if (action === "describe")
      return JSON.stringify({
        ...definition,
        methods: {
          work: {
            parameters: [
              { array: "int32" },
              "bytes",
              { callback: { parameters: ["string"], returns: "bytes" } },
            ],
            returns: "bytes",
            errors: [],
          },
        },
      });
    if (action === "begin") {
      expect(payload).toEqual({
        method: "work",
        arguments: [[1, 2], "AP8=", "1"],
      });
      return '{"callId":"1"}';
    }
    if (action === "result") return await result;
    if (action === "callbackResult") {
      reply(JSON.stringify(payload.result));
      return "null";
    }
    expect(action).toBe("callbackNext");
    if (delivered) return '{"done":true}';
    delivered = true;
    return '{"done":false,"callbackId":"2","token":"1","arguments":["hello"]}';
  });
  const service = await api.acquire<
    MuonServiceHandle & {
      work(
        values: number[],
        bytes: Uint8Array,
        callback: (text: string) => Uint8Array,
      ): Promise<Uint8Array>;
    }
  >("worker");
  const bytes = await service.work([1, 2], Uint8Array.of(0, 255), (text) =>
    Uint8Array.of(text.length),
  );
  expect(bytes).toEqual(Uint8Array.of(5));
  await service.release();
});

it.each(["invalid-json", '{"schemaVersion":9,"methods":{},"events":{}}'])(
  "releases an acquisition when interface discovery fails: %s",
  async (schema) => {
    const native = vi.fn(async (name: string) => {
      if (name === "acquire")
        return '{"serviceId":"worker","refId":"1","generation":"1"}';
      if (name === "rpc") return schema;
      return "null";
    });
    await expect(
      createMuonServicesApi(native).acquire("worker"),
    ).rejects.toThrow();
    expect(native).toHaveBeenLastCalledWith(
      "release",
      '{"serviceId":"worker","refId":"1","generation":"1"}',
    );
  },
);
