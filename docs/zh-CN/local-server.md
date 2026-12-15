# 本地 HTTP 和 WebSocket 服务器

基于 CEF 的 muon 应用可以通过 `muon.server` 启动供本机访问的 HTTP 和 WebSocket 服务器。浏览器内的 JavaScript 处理请求，原生代码管理连接和身份验证。无需 Node.js 运行时。Android 不支持此功能。

MCP 是一种向大语言模型（LLM）客户端提供应用信息和操作的协议。将支持浏览器的 MCP SDK 接入该服务器，即可通过 Codex 等工具控制正在运行的应用。也可以只使用通用 HTTP API 或 WebSocket。

## 启动 HTTP 服务器

将 `muon.server.createServer` 加入插件权限配置。在 validate 模式下从 `muon:server` 导入该函数，在 simple 模式下使用 `window.muon.server.createServer`。 [插件权限配置](./muon-plugins.md)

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

`8765` 和 `/status` 仅为示例。请根据应用选择端口和路径。在实际停止服务器时再调用示例末尾的 `detach()` 和 `close()`。

| 创建选项 | 说明 |
| --- | --- |
| `name` | 在同一页面中，需要避免重复使用的非空名称。使用 UTF-8 编码时，名称的最大长度为 128 字节。 |
| `port` | 范围从 1025 到 65535 的指定端口。不支持动态分配端口的功能。 |
| `host` | 默认值为 `127.0.0.1`，且仅允许指定 `127.0.0.1` |
| `bearerToken` | 可选的共享令牌。省略时不进行 Bearer 身份验证 |
| `allowedOrigins` | 允许访问的页面的 Origin 数组。默认为空。最多 64 项，每项最多 2048 字节 |

Origin 是由页面的协议、主机和端口组成的标识符，例如 `asset://main` 或 `http://localhost:5173`。允许列表要求完全匹配，不能指定路径、查询字符串、通配符或 `null`。

服务器创建时不会立即开始监听。请先用 `attach()` 注册处理程序，再调用 `listen()`。每台服务器同一时间只能注册一组处理程序。如果 `listen()` 因端口冲突而失败，请解决冲突后重试。

`detach()` 之后的请求将会被转换为 503 状态。再次调用 `attach()` 后，就可以继续使用相同的接收端了。`close()` 之后的服务器将无法被重复使用，需要重新创建新的服务器。解除和停止操作可以重复调用。

## 连接范围与身份验证

接收地址仅限于 IPv4 的 loopback 地址。“loopback”指的是在同一网络环境中，用于连接到自身的地址。请为外部客户端指定 `http://127.0.0.1:<port>`。不支持 IPv6、LAN 公共网络环境，也不支持 TLS 和 OAuth 认证服务器功能。在 WSL 或容器环境中，即使是同一个 PC，其 loopback 连接地址也可能有所不同。

| 用途 | 配置 |
| --- | --- |
| 同样可以通过同一台 PC 的 CLI 界面进行使用。 | 通常不使用 Bearer。接受不含 Origin 的请求 |
| 来自 CEF 内的客户所使用的资源 | `allowedOrigins` 此外，还需要添加后面会提到的外向型网络配置。 |
| 仅允许 CEF 内的客户端使用此功能。 | 需要设置应用程序中保存的 Bearer 值。TCP 端口本身也可以被其他本地进程连接使用。 |
| 在 CEF 内外同时使用 | 使用相同的服务器。如果设置了 Bearer 参数，那么也需要将相同的值传递给外部客户端。 |

如果没有指定“Bearer”参数，那么就会信任同一台计算机上的同名进程。我们也不会区分来自其他“操作系统”用户的连接。Host 参数只能接受 `127.0.0.1:<port>` 或 `localhost:<port>` 的值；而带有 Origin 参数的请求则会被检查其是否包含在允许列表中。不过，由于本地程序可以发送任意类型的头部信息，因此这种验证并不属于流程认证的一部分。

要启用“Bearer”功能，需要在应用中生成一种难以被猜测的令牌，并将其传递给 `bearerToken`。可用的字符格式为 RFC 6750 中的 b64token 格式，字符数量范围为 1 到 4096 个，且这些字符属于 ASCII 字符集。例如，可以使用 `crypto.randomUUID()` 来生成它。HTTP 客户端会发送 `Authorization: Bearer <token>`。对于不合法或未明确说明的请求，将返回 401 状态码以及 `WWW-Authenticate: Bearer`。请不要将代币包含在 URL 或日志中。

并非所有来自 CLI 的请求都可以被认定为没有 Origin。例如，由浏览器进行图片下载或导航操作时，也可能没有设置 Origin。请不要将状态变更分配给 GET/HEAD 请求，而是根据应用程序的用途，使用 Bearer 令牌或其他确认机制来处理这些请求。 [Fetch 标准中的 Origin 添加规则](https://fetch.spec.whatwg.org/#append-a-request-origin-header)

### 从 CEF 内部连接

除了允许在接收端使用 `allowedOrigins` 之外，还允许 `muon.json` 进行外向通信。以下是从 `asset://main` 连接到示例服务器的配置说明。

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

`loopbackOrigins` 表示连接源页面的指定。如果允许使用开发用的 Origin 地址，请务必将其与产品应用的设置区分开来。 [外部网络设置](./external-network.md)

CORS 请求中的预检查功能“OPTIONS”是由原生代码来处理的，它不会调用应用程序的 handlers。在预确认过程中，不会要求使用 Bearer 方式传输数据；在正式的数据传输过程中，则按照常规方式执行认证流程。无法通过覆盖应用程序的响应来允许 CORS 请求。使用 Cookie 时，通过 `credentials: "include"` 实现的 CORS 功能是无法被支持的。

## HTTP 响应与服务器发送事件（SSE）

对于 `fetch`，会传递标准的请求参数，并返回标准的响应内容。除了 JSON 和二进制格式之外，还可以使用 `ReadableStream<Uint8Array>` 作为正文，实现逐条响应的方式。SSE 是一种将事件以文本形式依次发送到 `Content-Type: text/event-stream` 响应端的方式。下面的例子就是用它来替代启动示例中的 `attach()`。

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

在长时间的传输过程中，应根据应用程序的提示添加数据；在传输停止时，请同时取消订阅。muon 会根据传输进度读取数据流，并且不会无限期地保留未传输的数据。此外，您还可以使用 `pull()` 或 `desiredSize` 来控制应用程序自身的队列。

在响应开始之前，如果发生异常处理，将返回通用的 500 号代码。而在响应开始之后，如果发生流错误，则会终止通信。对于检测到的通信故障、注册解除或停止操作，会取消相关请求的信号处理，并撤销响应流中的读取操作。应用程序中的异步处理应根据信号进行相应停止操作。仅通过 TCP 接收端的 EOF 信号无法区分那些等待响应的客户端，因此在某些情况下，无通信的流可能会导致断开检测的延迟。

HTTP 每次连接只会处理一个请求，不支持 keep-alive 或 流水线处理 功能。此外，Node.js 的 `http.Server` 与 Express 之间也缺乏直接的兼容性。

## WebSocket

将处理程序注册到相同的 `attach()` 中的 `websocket` 位置。`fetch` 也是必需的。以下示例是将连接权限仅授予 `/echo` 的例子，`attach()` 则用于启动示例。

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

| 处理函数 | 行为 |
| --- | --- |
| `accept(request)` | 返回 `false` 以 403 拒绝连接，返回 `{}` 接受连接，返回 `{ protocol: "chat" }` 选择客户端提供的协议。 |
| `open(socket)` | 在连接建立之后，会在第一条消息之前执行此操作。可以根据需要选择是否执行此操作。 |
| `message(socket, data)` | “text”类型接收的是 string 格式的数据；“binary”类型则接收 Uint8Array 格式的数据。可以是任意类型。 |
| `close(socket, event)` | 在结束时会触发一次调用。事件编号为 `{ code, reason, wasClean }`。可自由选择。 |

这些连接句柄分别持有 `id`、`request`、`protocol`、`send(data)`、`close(code?, reason?)` 这些参数。`request` 与 `accept` 是同一个对象。可以访问连接的源路径或 Origin 信息；当检测到断开连接时，signal 会触发 abort 操作。而 Bearer 类型的 Authorization 参数以及专用认证信息则会被从此请求中移除。

`open` 和 `message` 的 Promise 会按照顺序依次等待连接完成。其他连接则可以并行处理。`send()` 在等待之前次方的发送完成后才会被调用，其完成状态则由操作系统来判定。无法保证对方接收和处理任务的完成情况。如果发生异常处理，将会通过 1011 号代码来终止连接。

在处理程序运行过程中，也会持续进行数据的接收。如果没有接收到任何数据，系统会检测到 TCP 连接的终止或错误，并触发中断操作。如果已经接收到了一些数据，那么这些数据的处理将会被推迟到处理程序结束为止，这可能会导致后续的断开检测出现延迟。因此，请务必在应用程序层面设定必要的处理期限。

`close()` 的默认值为 code 1000，reason 为空。Promise 在发送 close 帧后即视为完成，无需等待对方的回复。如果超过 5 秒仍未完成，则终止通信。可用的 code 值包括 1000 至 1011 之间的所有值（排除 1004、1005、1006），以及 3000 至 4999 之间的数值。reason 字段采用 UTF-8 编码，最多可包含 123 字节。而 1012 至 1014 则不支持。 [所用 Wslay 版本的关闭码验证](https://github.com/tatsuhiro-t/wslay/blob/release-1.1.1/lib/wslay_event.c#L554-L558)

支持对“ping”的“pong”响应，支持分帧传输，以及对文本进行 UTF-8 编码验证的功能。不过不提供压缩或解压缩功能。如果收到的是没有经过正常关闭的断开连接通知，则会返回代码 1006，同时 reason 字段为空，且包含 `wasClean: false` 内容。而代码 1005 则表示没有为连接关闭操作指定具体的代码，这两种情况都不适合用于发送通知。

### 从浏览器进行 WebSocket 身份验证

如果没有指定“Bearer”参数，可以使用标准的 `new WebSocket(url)`。如果包含 Bearer 参数，那么就会为那些无法指定任意 Authorization 头部的浏览器提供两个专用的 protocol 选项。 [WebSocket 标准的接口](https://websockets.spec.whatwg.org/#the-websocket-interface)

```ts
const credential = "muon.bearer." + btoa(token)
  .replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
const socket = new WebSocket("ws://127.0.0.1:8765/echo", [
  "muon.auth",
  credential,
]);
```

`token` 是服务器所设定的 ASCII 格式的 Bearer 信息。在本地端进行验证之后，会将该信息从传递给应用程序的头部信息中移除。该信息也不会被作为响应的协议参数返回。如果应用程序没有选择特定的协议，则应使用 `muon.auth`；如果选择了其他协议，那么也请将该信息作为候选方案包含在内。外部客户端可以使用常规的 Authorization 方法，但禁止同时使用这两种认证方式。

## 提供 MCP 工具

MCP 专用的请求处理功能是在应用层面进行构建的。以下是一个使用经过验证的 TypeScript SDK 2.3.1 和 Zod 4.6.7 的示例。 [SDK 中基于 Web 标准的服务器](https://ts.sdk.modelcontextprotocol.io/v2/serving/web-standard.html)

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

该 SDK 会根据每个请求创建相应的 MCP 服务器，因此应用程序的状态会被保存在“工厂”之外。在关闭时，会调用 `await server.close()` 和 `await handler.close()` 函数。MCP 的通信方式采用 Streamable HTTP，并非传统的 WebSocket 连接方式。

Codex 的设置示例如下。如果启用了 Bearer 参数，那么需要在相同的项目下添加 `bearer_token_env_var = "MUON_MCP_TOKEN"`，并将令牌设置为与变量名相同的环境变量。工具的执行也会应用客户端端的授权设置。 [Codex 的 MCP 设置](https://learn.chatgpt.com/docs/extend/mcp?surface=cli)

```toml
[mcp_servers.muon_app]
url = "http://127.0.0.1:8765/mcp"
```

无需使用 Claude Code 进行认证的注册示例如下。如果使用了 Bearer 令牌，则可以将在 HTTP 的 `headers` 中指定 Authorization 头信息。 [Claude Code 的 MCP 设置](https://code.claude.com/docs/en/mcp)

```sh
claude mcp add --transport http muon-app http://127.0.0.1:8765/mcp
```

在 CEF 内的 SDK 客户端以及 Codex CLI 0.163.0 版本中，我们已对获取和更新包含“Bearer”头信息的请求进行了测试。CEF 内的客户端使用了 MCP 2026-07-28 作为版本标识，同时我们也验证了与外部客户端通过旧方式进行通信的情况。关于 Claude Code 的实时连接测试则未被包含在内。这些测试并不能保证所有 SDK 功能的可用性，也无法确保与未来版本之间的兼容性。

## 生命周期和上限

服务器属于原始页面所依附的实体。当发生页面切换、重新加载、框架销毁，或者窗口应用程序关闭时，服务器也会随之停止运行。虽然可以继续使用 SPA 来维护页面，但并未规定需要将整个应用程序的生命周期延长到服务器上。

在注销过程中，系统会向那些在响应开始之前发出的请求返回 503 状态码，并终止正在进行的 HTTP/SSE 以及已建立的 WebSocket 连接。旧请求不会被重新发送以用于新的注册操作。需要注意的是，通信可能会在应用程序更新完成后立即中断，因此请确保在应用程序层面采取必要的措施来避免重复尝试导致的重复操作。

| 对象 | 上限 |
| --- | --- |
| 服务器数量 | 每个应用 32 个 |
| 连接数与未完成的请求数 | 每台服务器 32 个 |
| HTTP 请求体 | 1 MiB |
| HTTP 请求头 | 传输时占用 32 KiB，最多 128 个请求头。请求目标最多 8 KiB |
| 整个 HTTP 请求 | 含请求体和附加信息在内共 1 MiB + 64 KiB |
| HTTP 响应体 | 流式发送，总大小不限 |
| WebSocket 消息 | 收发均为 1 MiB |
| WebSocket 待发送队列 | 1 MiB，最多 128 条 |
| 一次接收操作中缓存的 WebSocket 消息 | 1 MiB，最多 32 条 |

HTTP 协议以及应用程序的处理器并不规定自动执行的期限。所需的期限或定期发送任务应由应用程序自行设定。如果超过规定的期限，将会导致请求被拒绝或连接被中断。
