// muon - A multi-platform framework for building native applications with web technologies
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { WebSocket, WebSocketServer } from "ws";

/** Origin hosting the revision-specific frontend advertised by Android WebView. */
export const externalDevToolsOrigin =
  "https://chrome-devtools-frontend.appspot.com";

/**
 * Connects one DevTools frontend to a fixed, ADB-forwarded WebView.
 * @param endpoint Local WebSocket URL constructed from the selected page ID.
 * @param origin Only the selected frontend may connect to this session.
 * @param onError Reports connection failures to the development terminal.
 * @returns A private loopback URL and the session's shutdown hook.
 */
export const startAndroidDevToolsRelay = async (
  endpoint: string,
  origin: "devtools://devtools" | typeof externalDevToolsOrigin,
  onError: (error: Error) => void,
) => {
  const server = createServer((_, response) => response.writeHead(404).end());
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") {
    server.close();
    throw new Error("Unable to allocate the Android DevTools port.");
  }
  const host = "127.0.0.1:" + address.port;
  const path = "/cdp/" + randomUUID();
  const sockets = new WebSocketServer({ noServer: true });
  let disconnect: (() => void) | undefined;
  server.on("upgrade", (request, socket, head) => {
    if (
      disconnect ||
      request.headers.host !== host ||
      request.headers.origin !== origin ||
      request.url !== path
    ) {
      socket.destroy();
      return;
    }
    sockets.handleUpgrade(request, socket, head, (frontend) => {
      // WebView rejects both frontend origins. Use a separate CDP client
      // and hold the first frontend commands until its handshake completes.
      frontend.pause();
      const webview = new WebSocket(endpoint, {
        handshakeTimeout: 3000,
        perMessageDeflate: false,
      });
      const stop = () => {
        if (disconnect !== stop) return;
        disconnect = undefined;
        frontend.terminate();
        webview.terminate();
      };
      disconnect = stop;
      const forward = (from: WebSocket, to: WebSocket) => {
        from.on("message", (data, binary) => {
          if (to.readyState === WebSocket.OPEN) to.send(data, { binary });
        });
        from.on("error", (error) => {
          if (disconnect === stop) onError(error);
          stop();
        });
        from.once("close", stop);
      };
      forward(frontend, webview);
      forward(webview, frontend);
      webview.once("open", () => frontend.resume());
    });
  });
  return {
    url: "ws://" + host + path,
    get connected() {
      return disconnect !== undefined;
    },
    close: () => {
      if (!server.listening) return;
      server.close();
      server.closeAllConnections();
      disconnect?.();
      sockets.close();
    },
  };
};
