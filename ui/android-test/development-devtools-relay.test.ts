// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { once } from "node:events";
import { expect, it, vi } from "vitest";
import { WebSocket, WebSocketServer } from "ws";
import { startAndroidDevToolsRelay } from "../android/development-devtools-relay.ts";

const origin = "devtools://devtools";

it("relays the first CDP command and subsequent replies to a single WebView and shuts down both sockets", async () => {
  const target = new WebSocketServer({ host: "127.0.0.1", port: 0 });
  await once(target, "listening");
  const address = target.address();
  if (!address || typeof address === "string") throw new Error("Expected TCP");
  const upstream =
    "ws://127.0.0.1:" + address.port + "/devtools/page/Android-1";
  const onError = vi.fn();
  const relay = await startAndroidDevToolsRelay(upstream, origin, onError);
  try {
    const received = vi.fn();
    target.on("connection", (peer, request) => {
      received(request.url, request.headers.origin);
      peer.on("message", (data, binary) => peer.send(data, { binary }));
    });
    const frontend = new WebSocket(relay.url, { origin });
    await once(frontend, "open");
    const command = '{"id":1,"method":"Runtime.enable"}';
    frontend.send(command);
    const [text, binary] = await once(frontend, "message");
    expect(text.toString()).toBe(command);
    expect(binary).toBe(false);
    expect(received).toHaveBeenCalledWith(
      "/devtools/page/Android-1",
      undefined,
    );
    frontend.send(Buffer.from([1, 2, 3]));
    expect(await once(frontend, "message")).toEqual([
      Buffer.from([1, 2, 3]),
      true,
    ]);
    const duplicate = new WebSocket(relay.url, { origin });
    await expect(once(duplicate, "open")).rejects.toThrow();
    expect(received).toHaveBeenCalledOnce();
    const closed = once(frontend, "close");
    relay.close();
    await closed;
    await expect.poll(() => target.clients.size).toBe(0);
    await expect(
      once(new WebSocket(relay.url, { origin }), "open"),
    ).rejects.toThrow();
    expect(onError).not.toHaveBeenCalled();
  } finally {
    relay.close();
    target.close();
  }
});

it("rejects other origins, hosts and paths before contacting the WebView", async () => {
  const onError = vi.fn();
  const relay = await startAndroidDevToolsRelay(
    "ws://127.0.0.1:1/devtools/page/1",
    origin,
    onError,
  );
  try {
    const attempts = [
      new WebSocket(relay.url),
      new WebSocket(relay.url, { origin: "https://localhost" }),
      new WebSocket(relay.url, {
        origin: "https://chrome-devtools-frontend.appspot.com",
      }),
      new WebSocket(relay.url, { origin, headers: { host: "example.com" } }),
      new WebSocket(relay.url + "/other", { origin }),
    ];
    const opened = await Promise.allSettled(
      attempts.map((socket) => once(socket, "open")),
    );
    expect(opened.every((result) => result.status === "rejected")).toBe(true);
    expect(onError).not.toHaveBeenCalled();
  } finally {
    relay.close();
  }
});

it("accepts a new frontend after the WebView drops the first connection", async () => {
  const target = new WebSocketServer({ host: "127.0.0.1", port: 0 });
  await once(target, "listening");
  const address = target.address();
  if (!address || typeof address === "string") throw new Error("Expected TCP");
  const relay = await startAndroidDevToolsRelay(
    "ws://127.0.0.1:" + address.port + "/devtools/page/1",
    origin,
    vi.fn(),
  );
  try {
    target.once("connection", (peer) => peer.terminate());
    await once(new WebSocket(relay.url, { origin }), "close");
    target.once("connection", (peer) =>
      peer.send('{"method":"Page.loadEventFired"}'),
    );
    const frontend = new WebSocket(relay.url, { origin });
    const [event] = await once(frontend, "message");
    expect(event.toString()).toBe('{"method":"Page.loadEventFired"}');
  } finally {
    relay.close();
    target.close();
  }
});
