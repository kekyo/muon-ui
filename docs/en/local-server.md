# Local HTTP and WebSocket servers

In a CEF-based muon app, use `muon.server` to start an HTTP and WebSocket server that clients on the same computer can access. JavaScript in the browser handles requests. The native runtime manages connections and authentication. No Node.js runtime is required. This feature is unavailable on Android.

The Model Context Protocol (MCP) lets an app expose information and operations to clients that use large language models. Connect a browser-compatible MCP SDK to this server to control a running app from Codex or a similar client. You can also use the server on its own for a general-purpose HTTP API or WebSocket connections.

## Starting an HTTP server

Add `muon.server.createServer` to the [plugin permissions](./muon-plugins.md). In validate mode, import the function from `muon:server`. In simple mode, use `window.muon.server.createServer`.

```ts
import { createServer } from "muon:server";

const server = await createServer({
  name: "automation",
  port: 8765,
  allowedOrigins: ["asset://main"],
});

const binding = await server.attach({
  fetch: async (request) => {
    const path = new URL(request.url).pathname;
    if (path === "/status" && request.method === "GET") {
      return Response.json({ running: true });
    }
    return new Response("Not Found", { status: 404 });
  },
});

const address = await server.listen();
console.log(address.url); // http://127.0.0.1:8765

// Stop handling requests while keeping the listener.
await binding.detach();
// Release the listener and every connection.
await server.close();
```

Choose a port and path for your app. The example uses `8765` and `/status`. Call `detach()` and `close()` at the end of the example only when you are ready to shut down.

| Creation option | Description |
| --- | --- |
| `name` | A nonempty name unique within the page, up to 128 bytes in UTF-8. |
| `port` | An explicit port from 1025 to 65535. Dynamic port allocation is unavailable. |
| `host` | Defaults to `127.0.0.1`. The only accepted value is `127.0.0.1`. |
| `bearerToken` | An optional shared token. Omit it to disable Bearer authentication. |
| `allowedOrigins` | An array of permitted page origins. Defaults to an empty array. Up to 64 entries of 2048 bytes each. |

An origin identifies a page by its scheme, host, and port. Examples include `asset://main` and `http://localhost:5173`. The allowlist requires exact matches. Entries cannot contain paths, queries, wildcards, or `null`.

A new server starts listening only after you register handlers with `attach()` and call `listen()`. Each server accepts one set of handlers at a time. If `listen()` fails because the port is in use, resolve the conflict and try again.

After `detach()`, requests receive a 503 response. Call `attach()` again to reuse the listener. After `close()`, you must create a new server. You can safely repeat calls to detach and close.

## Connection scope and authentication

The server listens only on the IPv4 loopback interface. Loopback connects a process to its own network environment. Point external clients at `http://127.0.0.1:<port>`. The server does not support IPv6, LAN access, TLS, or an OAuth authorization server. WSL and containers may have different loopback endpoints even on the same computer.

| Use case | Configuration |
| --- | --- |
| A CLI on the same computer | Typically, omit the Bearer token. The server accepts requests without an Origin header. |
| A client inside CEF | Configure `allowedOrigins` and the outbound network settings below. |
| Access restricted to clients inside CEF | Configure a Bearer token held by the app. Other local processes can still connect to the TCP port. |
| Clients both inside and outside CEF | Use the same server. If you enable Bearer authentication, give external clients the same token. |

Without Bearer authentication, the server trusts local processes on the same computer, including processes running under other OS accounts. It accepts only `127.0.0.1:<port>` or `localhost:<port>` as the Host header and checks any Origin header against the allowlist. Local programs can send arbitrary headers, so these checks cannot authenticate a process.

To enable Bearer authentication, generate a hard-to-guess token, store it in the app, and pass it as `bearerToken`. Use 1 to 4096 ASCII characters in the b64token format defined in RFC 6750. For example, you can generate a token with `crypto.randomUUID()`. HTTP clients send `Authorization: Bearer <token>`. A missing or invalid token results in a 401 response with `WWW-Authenticate: Bearer`. Keep tokens out of URLs and logs.

A missing Origin header does not prove that a request came from a CLI. Browsers may also omit Origin when fetching an image or navigating to a page. Keep GET and HEAD operations free of side effects that change state. Use Bearer authentication or additional confirmation as appropriate for the app. See [when Fetch adds an Origin header](https://fetch.spec.whatwg.org/#append-a-request-origin-header).

### Connecting from CEF

In addition to configuring `allowedOrigins` on the server, allow outbound connections in `muon.json`. This configuration lets `asset://main` connect to the example server.

```json
{
  "network": {
    "allow": [
      "asset://main/**",
      "http://127.0.0.1:8765/**",
      "ws://127.0.0.1:8765/**"
    ],
    "localAccess": {
      "loopbackOrigins": [{ "scheme": "asset", "domain": "main" }]
    }
  }
}
```

`loopbackOrigins` identifies the pages that initiate connections. Keep any origins you allow during development separate from the production configuration. See [external network access](./external-network.md).

The native runtime validates and answers CORS preflight OPTIONS requests without calling your handlers. Preflight requests need no Bearer token. Normal authentication applies to the actual request. App responses cannot override CORS permissions. The server does not support CORS with cookies via `credentials: "include"`.

## HTTP responses and server-sent events

The `fetch` handler receives a standard Request and returns a standard Response. In addition to JSON and binary data, you can stream a response with a `ReadableStream<Uint8Array>` body. Server-sent events (SSE) deliver a sequence of text events in a response with `Content-Type: text/event-stream`. Replace the `attach()` call in the startup example with the following code.

```ts
const encoder = new TextEncoder();
const binding = await server.attach({
  fetch: () => {
    const body = new ReadableStream<Uint8Array>({
      start: (controller) => {
        controller.enqueue(encoder.encode('data: {"ready":true}\n\n'));
        controller.close();
      },
    });
    return new Response(body, {
      headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store" },
    });
  },
});
```

For a long-running stream, enqueue data as app events occur and unsubscribe when the stream stops. muon reads the stream as transmission progresses to bound the amount of unsent data in the native runtime. Use `pull()` or `desiredSize` to control your app's own queue as well.

If a handler throws before the response starts, the server sends a generic 500 response. A stream error after that point ends the connection. When muon detects a network failure, detaches the handlers, or stops the server, it aborts the request signal and cancels the response stream reader. Stop your own asynchronous work in response to the signal. A TCP receive EOF alone cannot distinguish a disconnected client from one still waiting for a response. Disconnect detection can therefore take longer on an idle stream.

HTTP handles one request per connection. The server supports neither keep-alive nor pipelining. It is incompatible with the direct interfaces of Node.js `http.Server` and Express.

## WebSocket

Register WebSocket handlers under `websocket` in the same `attach()` call. The `fetch` handler is required as well. Use this example in place of the original `attach()` call to accept connections only on `/echo`.

```ts
await server.attach({
  fetch: () => new Response("Not Found", { status: 404 }),
  websocket: {
    accept: (request) => new URL(request.url).pathname === "/echo" ? {} : false,
    message: async (socket, data) => {
      await socket.send(data);
    },
  },
});
```

| Handler | Behavior |
| --- | --- |
| `accept(request)` | Return `false` to reject with 403, `{}` to accept, or `{ protocol: "chat" }` to select a protocol offered by the client. |
| `open(socket)` | Runs after the connection opens and before the first message. Optional. |
| `message(socket, data)` | Receives text as a string and binary data as a Uint8Array. Optional. |
| `close(socket, event)` | Runs once when the connection closes. The event contains `{ code, reason, wasClean }`. Optional. |

A connection handle exposes `id`, `request`, `protocol`, `send(data)`, and `close(code?, reason?)`. The `request` is the same object passed to `accept`. You can inspect the request path and Origin. The signal aborts as soon as muon detects a disconnect. muon strips the Bearer Authorization header and the special credentials described below from this Request.

muon awaits the promises from `open` and `message` in order on each connection. Separate connections can run concurrently. Await the previous send before calling `send()` again. Completion means the OS has accepted the data. The peer may still need to receive and process it. A handler exception closes the connection with code 1011.

While a handler runs, muon keeps one receive operation in progress. If no data arrives, it can detect a TCP close or error and abort the signal. If data has already arrived, processing waits for the handler to finish, which can delay detection of a subsequent disconnect. Set any necessary deadlines in your app.

`close()` defaults to code 1000 and an empty reason. Its promise resolves once the close frame has been sent, without waiting for a reply. muon terminates the connection if closing takes more than 5 seconds. Valid codes are 1000–1011 except 1004, 1005, and 1006, and 3000–4999. The reason can contain up to 123 UTF-8 bytes. Codes 1012–1014 are unsupported. See [close code validation in the version of Wslay used by muon](https://github.com/tatsuhiro-t/wslay/blob/release-1.1.1/lib/wslay_event.c#L554-L558).

muon replies to ping with pong, supports fragmented frames, and validates text as UTF-8. Compression extensions are unavailable. If the peer does not send a valid close frame, the disconnect event reports code 1006, an empty reason, and `wasClean: false`. Code 1005 means the peer omitted the code from the close frame. Neither code may be sent.

### WebSocket authentication from a browser

Without Bearer authentication, use the standard `new WebSocket(url)` constructor. The browser API does not let you set an arbitrary Authorization header, so pass two special subprotocols when Bearer authentication is enabled. See [the WebSocket interface](https://websockets.spec.whatwg.org/#the-websocket-interface).

```ts
const credential = "muon.bearer." + btoa(token)
  .replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
const socket = new WebSocket("ws://127.0.0.1:8765/echo", [
  "muon.auth",
  credential,
]);
```

Set `token` to the ASCII Bearer token configured on the server. After validation, the native runtime removes the credential offer from the headers passed to your app and never returns it as the negotiated protocol. If the app does not choose a protocol, muon selects `muon.auth`. To select another protocol, include it in the client's offer. External clients can use a regular Authorization header. The server rejects requests that use both authentication methods.

## Exposing MCP tools

Your app implements MCP request handling. The following example uses the tested versions of the TypeScript SDK (2.3.1) and Zod (4.6.7). See the [SDK's Web Standard server](https://ts.sdk.modelcontextprotocol.io/v2/serving/web-standard.html).

```sh
npm install @modelcontextprotocol/server@2.3.1 zod@4.6.7
```

```ts
import { createServer } from "muon:server";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";

let value = "initial";
const handler = createMcpHandler(() => {
  const mcp = new McpServer({ name: "muon-app", version: "1.0.0" });
  mcp.registerTool("read_state", {
    description: "Read the current application value.",
    inputSchema: z.object({}),
    annotations: { readOnlyHint: true },
  }, async () => ({ content: [{ type: "text", text: value }] }));
  mcp.registerTool("write_state", {
    description: "Set the application value.",
    inputSchema: z.object({ value: z.string().max(4096) }),
  }, async (input) => {
    value = input.value;
    return { content: [{ type: "text", text: value }] };
  });
  return mcp;
}, { responseMode: "sse" });

const server = await createServer({
  name: "mcp", port: 8765, allowedOrigins: ["asset://main"],
});
await server.attach({
  fetch: async (request) => new URL(request.url).pathname === "/mcp"
    ? await handler.fetch(request)
    : new Response("Not Found", { status: 404 }),
});
await server.listen();
```

This SDK creates an MCP server for each request, so keep app state outside the factory. Call `await server.close()` and `await handler.close()` at shutdown. MCP uses Streamable HTTP here. A generic WebSocket connection cannot serve as its transport.

To connect from Codex, use the following configuration. If Bearer authentication is enabled, add `bearer_token_env_var = "MUON_MCP_TOKEN"` to the same section and set that environment variable to the token. Client approval settings also apply to tool execution. See [Codex MCP configuration](https://learn.chatgpt.com/docs/extend/mcp?surface=cli).

```toml
[mcp_servers.muon_app]
url = "http://127.0.0.1:8765/mcp"
```

This command registers the server in Claude Code without authentication. For Bearer authentication, set Authorization in the HTTP `headers`. See [Claude Code MCP configuration](https://code.claude.com/docs/en/mcp).

```sh
claude mcp add --transport http muon-app http://127.0.0.1:8765/mcp
```

Tests with the SDK client inside CEF and Codex CLI 0.163.0 covered reading and updating state with and without Bearer authentication. The CEF client requested MCP 2026-07-28. Tests also covered negotiation of an older protocol version with an external client. The tests did not include a live Claude Code connection or establish compatibility with every SDK feature or future version.

## Lifetime and limits

A server belongs to the page that created it. Navigation in a multi-page app, reloading the page, destroying its frame, or closing the window or app stops the server. A single-page app can keep using the server while the page remains loaded. There is no option to extend its lifetime to the entire app.

Detaching handlers sends 503 for requests whose responses have yet to start. It terminates active HTTP and SSE responses and open WebSocket connections. Old requests are never redelivered to new handlers. A connection can drop just after the app commits an update, so guard against duplicate operations when clients retry.

| Resource | Limit |
| --- | --- |
| Servers | 32 per app |
| Connections and pending requests | 32 per server |
| HTTP request body | 1 MiB |
| HTTP request headers | 32 KiB on the wire, up to 128 headers. The request target can be up to 8 KiB. |
| Entire HTTP request | 1 MiB + 64 KiB including the body and metadata |
| HTTP response body | Streamed with no total size limit |
| WebSocket message | 1 MiB in either direction |
| WebSocket send queue | 1 MiB, up to 128 messages |
| WebSocket messages buffered in one receive operation | 1 MiB, up to 32 messages |

HTTP requests and app handlers have no automatic deadline. Set any necessary timeouts or periodic transmissions in the app. Exceeding a limit causes the server to reject the request or close the connection.
