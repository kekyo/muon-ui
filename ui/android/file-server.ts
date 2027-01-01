// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { WebSocket, WebSocketServer } from "ws";
import { createAndroidFiles, createSimulatorFiles } from "./files.ts";
import type { FileTarget } from "./file-adb.ts";
import type {
  AppAction,
  AppState,
  FileRequest,
  FileWindowInfo,
} from "./file-protocol.ts";

/** Server-side bindings for an isolated Android file window. */
export interface FileSession {
  /** Initial local directory. */
  root: string;
  /** Displayed device name. */
  model: string;
  /** Bound package and ADB transport. */
  target:
    FileTarget | { serial: string; applicationId: string; documents: string };
  /** Process control owned by Vite or the standalone command. */
  control: (action: AppAction) => Promise<AppState>;
  /** Nonfatal transport and cleanup diagnostics. */
  warn: (error: unknown) => void;
}

/**
 * Serves commands only to the bundled Muon window. File contents stay out of the socket.
 * @param session Immutable host selection and lifecycle callbacks.
 * @returns Private loopback endpoint and a shutdown hook that drains outstanding writes.
 */
export const startFileServer = async (session: FileSession) => {
  const { target, control, warn } = session;
  const files =
    "documents" in target
      ? createSimulatorFiles(target.documents)
      : createAndroidFiles(target);
  const info: FileWindowInfo = {
    root: session.root,
    ...("documents" in target ? { platform: "ios" as const } : {}),
    model: session.model,
    serial: target.serial,
    applicationId: target.applicationId,
  };
  const server = createServer((_, response) => response.writeHead(404).end());
  const sockets = new WebSocketServer({
    noServer: true,
    maxPayload: 256 * 1024,
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Failed to bind device file server.");
  const host = "127.0.0.1:" + address.port;
  const path = "/files/" + randomUUID();
  let client: WebSocket | undefined;
  let transfer: AbortController | undefined;
  const active = new Set<Promise<void>>();
  let writing = false;
  let closing = false;
  const handle = async (ws: WebSocket, data: string) => {
    let id: number | undefined;
    const send = (message: object) => {
      if (ws.readyState === WebSocket.OPEN)
        ws.send(JSON.stringify({ id, ...message }));
    };
    const dispatch = async (req: FileRequest) => {
      if (
        "side" in req &&
        ((req.side !== "local" && req.side !== "android") ||
          !("path" in req) ||
          typeof req.path !== "string")
      )
        throw new Error("Invalid file location.");
      switch (req.action) {
        case "info":
          return info;
        case "status": {
          // A failed cleanup must not stop the page polling for a reconnect.
          const state = await control("status");
          if (state !== "disconnected" && !writing) {
            try {
              await files.cleanup();
            } catch (error) {
              warn(error);
            }
          }
          return state;
        }
        case "cancel":
          transfer?.abort();
          return;
        case "list":
          return await files.list(req.side, req.path);
        case "preview":
          return await files.preview(req.side, req.path);
      }
      if (writing) throw new Error("Another file operation is in progress.");
      writing = true;
      try {
        switch (req.action) {
          case "mkdir":
            return await files.mkdir(req.side, req.path, req.name);
          case "rename":
            return await files.rename(req.side, req.path, req.name);
          case "remove":
            return await files.remove(req.side, req.path);
          case "transfer": {
            const command = req.transfer;
            if (
              !command ||
              !["local", "android"].includes(command.from) ||
              typeof command.overwrite !== "boolean" ||
              !Array.isArray(command.names) ||
              !command.names.length
            )
              throw new Error("Invalid file transfer.");
            transfer = new AbortController();
            let last = 0;
            try {
              await files.transfer(command, transfer.signal, (progress) => {
                if (
                  Date.now() - last >= 80 ||
                  progress.bytes === progress.total
                ) {
                  last = Date.now();
                  send({ progress });
                }
              });
            } finally {
              transfer = undefined;
            }
            return;
          }
          case "start":
          case "restart":
          case "stop":
            return await control(req.action);
          default:
            throw new Error("Unknown file operation.");
        }
      } finally {
        writing = false;
      }
    };
    try {
      const request = JSON.parse(data);
      if (
        !request ||
        typeof request !== "object" ||
        !Number.isSafeInteger(request.id)
      )
        throw new Error("Invalid request.");
      id = request.id;
      if (
        ["list", "preview", "remove", "mkdir", "rename"].includes(
          request.action,
        ) &&
        !("side" in request)
      )
        throw new Error("Missing file location.");
      const value = await dispatch(request);
      send({ value });
    } catch (error) {
      send({ error: error instanceof Error ? error.message : String(error) });
    }
  };
  server.on("upgrade", (request, socket, head) => {
    if (
      closing ||
      client ||
      request.headers.host !== host ||
      request.headers.origin !== "asset://main" ||
      request.url !== path
    ) {
      socket.destroy();
      return;
    }
    sockets.handleUpgrade(request, socket, head, (ws) => {
      client = ws;
      ws.on("error", warn);
      ws.on("close", () => {
        transfer?.abort();
        client = undefined;
      });
      ws.on("message", async (data, binary) => {
        if (closing || binary || active.size >= 16) {
          ws.terminate();
          return;
        }
        const operation = handle(ws, data.toString());
        active.add(operation);
        try {
          await operation;
        } finally {
          active.delete(operation);
        }
      });
    });
  });
  return {
    url: "ws://" + host + path,
    close: async () => {
      closing = true;
      server.close();
      server.closeAllConnections();
      client?.terminate();
      sockets.close();
      transfer?.abort();
      await Promise.allSettled(active);
      try {
        await files.cleanup();
      } catch (error) {
        warn(error);
      }
    },
  };
};
