# 로컬 HTTP 및 WebSocket 서버

CEF 버전의 muon 앱은 `muon.server`로 같은 PC에서 사용할 수 있는 HTTP 및 WebSocket 서버를 시작할 수 있습니다. 브라우저 안의 JavaScript가 요청을 처리하고 네이티브 코드가 연결과 인증을 관리합니다. Node.js 런타임은 필요하지 않습니다. Android에서는 지원하지 않습니다.

MCP는 앱의 정보와 기능을 LLM 클라이언트에 제공하는 프로토콜입니다. 이 서버에 브라우저를 지원하는 MCP SDK를 연결하면 Codex 등의 도구에서 실행 중인 앱을 제어할 수 있습니다. 일반 HTTP API나 WebSocket만 사용할 수도 있습니다.

## HTTP 서버 시작

플러그인 권한 설정에 `muon.server.createServer`을 추가합니다. validate 모드에서는 `muon:server`에서 가져오고, simple 모드에서는 `window.muon.server.createServer`을 사용합니다. [플러그인 권한 설정](./muon-plugins.md)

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

`8765`과 `/status`는 예시입니다. 앱에 맞게 포트와 경로를 정하세요. 예제 끝의 `detach()`과 `close()`는 실제로 서버를 종료할 때 호출합니다.

| 생성 옵션 | 내용 |
| --- | --- |
| `name` | 동일한 페이지 내에서 중복되지 않는, 공백이 없는 이름입니다. UTF-8 인코딩으로 128바이트까지 저장할 수 있습니다. |
| `port` | 1025부터 65535까지의 명시된 포트들입니다. 동적 포트 할당 기능은 지원되지 않습니다. |
| `host` | 생략하면 `127.0.0.1`. 지정 가능한 값도 `127.0.0.1`뿐입니다 |
| `bearerToken` | 선택 사항인 공유 토큰. 생략하면 Bearer 인증을 하지 않습니다 |
| `allowedOrigins` | 허용할 페이지의 Origin 배열. 생략하면 빈 배열입니다. 최대 64개, 항목당 최대 2048바이트 |

Origin은 페이지의 스킴, 호스트, 포트로 구성되는 식별자입니다. 예를 들면 `asset://main` 또는 `http://localhost:5173`입니다. 허용 목록은 정확히 일치하는 값만 허용하며 경로, 쿼리, 와일드카드, `null`은 지정할 수 없습니다.

서버를 생성해도 바로 수신을 시작하지 않습니다. `attach()`으로 핸들러를 등록한 뒤 `listen()`을 호출합니다. 서버 하나에 한 번에 한 그룹의 핸들러만 등록할 수 있습니다. 포트 충돌로 `listen()`이 실패하면 충돌을 해결하고 다시 시도할 수 있습니다.

`detach()` 이후의 요청은 503이 됩니다. 다시 `attach()`를 하면 같은 수신기를 사용할 수 있습니다. `close()` 이후의 서버는 재사용할 수 없으며, 새로 만들어야 합니다. 해제와 중단은 반복적으로 호출될 수 있습니다.

## 연결 범위 및 인증

대기 상태는 IPv4의 루프백 주소로만 제한됩니다. 루프백 주소란, 같은 네트워크 내에서 자신에게 연결되는 주소입니다. 외부 클라이언트의 경우는 `http://127.0.0.1:<port>`을 지정해야 합니다. IPv6, LAN 공개, TLS, OAuth 인증 서버에서는 지원되지 않습니다. WSL이나 컨테이너의 경우, 같은 PC라도 루프백 연결 주소가 다를 수 있습니다.

| 용도 | 설정 |
| --- | --- |
| 동일한 PC의 CLI를 통해 사용할 수 있습니다. | 보통 Bearer 없이 사용하며 Origin이 없는 요청을 허용합니다 |
| CEF 내부의 클라이언트에서 사용할 수 있습니다. | `allowedOrigins` 그리고, 나중에 설명할 외부 네트워크 설정을 추가합니다. |
| CEF 내부의 클라이언트들만이 이 기능을 사용할 수 있도록 허용됩니다. | 앱이 저장하는 Bearer 값을 설정합니다. TCP 포트 자체는 다른 로컬 프로세스에서도 접속할 수 있습니다. |
| CEF 안팎에서 모두 사용 | 동일한 서버를 사용합니다. Bearer를 설정할 경우, 외부 클라이언트에도 같은 값을 전달해야 합니다. |

Bearer가 없다면, 같은 PC를 사용하는 로컬 프로세스들을 신뢰할 수 있습니다. 다른 OS 사용자로부터의 연결도 구분하지 않습니다. Host는 `127.0.0.1:<port>` 또는 `localhost:<port>` 중 하나만을 받아들입니다. Origin이 있는 요청의 경우, 허용 목록을 확인하여 요청을 허용합니다. 하지만, 로컬 프로그램은 원하는 어떤 헤더라도 전송할 수 있기 때문에, 이러한 검증은 프로세스의 인증을 위한 것이 아닙니다.

Bearer를 활성화하려면, 추측하기 어려운 토큰을 앱에서 생성하고 저장한 뒤, 그 토큰을 `bearerToken`에 전달해야 합니다. 사용할 수 있는 문자는 RFC 6750에서 정의된 b64token 형식입니다. 이 문자들은 1에서 4096자까지의 ASCII 문자들입니다. 예를 들어, `crypto.randomUUID()`를 사용하면 생성할 수 있습니다. HTTP 클라이언트는 `Authorization: Bearer <token>`를 전송합니다. 부정한 요청이나 미제출된 요청의 경우, 401과 `WWW-Authenticate: Bearer`를 반환합니다. 토큰을 URL이나 로그에 포함시키지 마세요.

원래 없는 요청들을 모두 CLI에서 발생한 것으로 간주할 수는 없습니다. 브라우저를 통해 이미지를 가져오거나 내비게이션을 수행할 때도 Origin이 부여되지 않는 경우가 있습니다. GET/HEAD 요청에 상태 변경을 할당하지 않고, 앱의 용도에 따라 Bearer나 추가적인 확인 절차를 사용해야 합니다. [Fetch 표준의 Origin 추가 규칙](https://fetch.spec.whatwg.org/#append-a-request-origin-header)

### CEF 내부에서 연결 설정

수신 측의 `allowedOrigins`에 더해, `muon.json`의 외부로의 통신도 허용됩니다. 아래는 `asset://main`에서 해당 서버에 연결하는 설정입니다.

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

`loopbackOrigins`는 연결되는 페이지를 지정하는 것입니다. 개발용 Origin을 허용하는 경우에도, 제품 앱의 설정과는 별도로 처리해야 합니다. [외부 네트워크 설정](./external-network.md)

CORS의 사전 확인인 OPTIONS 요청은 네이티브 측에서 처리하고 응답을 보냅니다. 따라서 앱의 핸들러가 호출될 필요가 없습니다. 사전 확인 단계에서는 Bearer를 요청하지 않으며, 본체의 요청 단계에서는 일반적으로 인증 절차가 적용됩니다. 앱의 응답으로 인해 CORS 허용 설정을 덮어쓸 수는 없습니다. Cookie를 사용하는 경우, `credentials: "include"`를 통해 CORS를 지원하지 않습니다.

## HTTP 응답 및 서버 전송 이벤트(SSE)

`fetch`에는 표준적인 요청을 전달하고, 표준적인 응답을 반환합니다. JSON이나 바이너리 데이터 외에도, `ReadableStream<Uint8Array>`를 본문으로 사용하는 순차적 응답도 가능합니다. SSE는 `Content-Type: text/event-stream`의 응답을 텍스트 형식의 이벤트로 순차적으로 전송하는 방식입니다. 다음 예시는 실행 예시의 `attach()`를 대체하는 데 사용됩니다.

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

장시간 동안 방송을 진행할 경우, 앱의 이벤트에 따라 데이터를 추가해 주세요. 또한, 방송이 중단될 때는 구독도 해지해 주세요. muon은 전송 진행 상황에 따라 스트림을 읽어들입니다. 따라서, 네이티브 측에서는 전송되지 않은 데이터를 무제한으로 저장하지 않습니다. 앱 자체의 큐도 `pull()`이나 `desiredSize`를 사용하여 제어해 주세요.

응답을 시작하기 전의 핸들러 예외 경우에는 일반적인 500번호를 반환합니다. 응답이 시작된 후에 발생하는 스트림 오류의 경우, 통신을 중단합니다. 감지된 통신 장애나 등록 해제, 중단된 경우에는 요청의 signal에 따라 작업을 중단시키고, 응답 스트림의 reader를 취소합니다. 앱이 독자적으로 처리하는 비동기적인 작업도 signal에 따라 중단해야 합니다. TCP의 수신 측 EOF만으로는 응답을 기다리는 클라이언트와 구별할 수 없으며, 통신이 없는 스트림의 경우에는 종단 확인이 늦어질 수 있습니다.

HTTP는 각 연결마다 하나의 요청만을 처리합니다. Keep-Alive나 피더링 기능도 제공되지 않습니다. 또한, Node.js의 `http.Server`이나 Express와도 직접 호환되지 않습니다.

## WebSocket

동일한 `attach()`에 속하는 `websocket`에 핸들러를 등록합니다. `fetch`도 필수입니다. 아래는 시작 예시로, `attach()` 대신 `/echo`만으로 연결을 허용하는 예시입니다.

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

| 핸들러 | 동작 |
| --- | --- |
| `accept(request)` | `false`이면 403으로 거부하고 `{}`이면 수락합니다. `{ protocol: "chat" }`으로 클라이언트가 제안한 프로토콜을 선택합니다. |
| `open(socket)` | 연결이 성립된 후, 첫 번째 메시지가 전송되기 전에 호출됩니다. 선택 사항입니다. |
| `message(socket, data)` | text는 string 형태로, binary는 Uint8Array 형태로 받습니다. 원하는 형태로 처리할 수 있습니다. |
| `close(socket, event)` | 종료 시에 한 번 호출됩니다. 이벤트의 값은 `{ code, reason, wasClean }`입니다. 원하는 값을 사용할 수 있습니다. |

연결 핸들은 `id`, `request`, `protocol`, `send(data)`, `close(code?, reason?)`를 가집니다. `request`는 `accept`와 동일한 객체입니다. 연결된 장치의 경로나 Origin 값을 참조할 수 있으며, signal은 연결이 끊어진 시점에 abort됩니다. Bearer의 Authorization 및 특수한 자격 정보들은, 이 Request에서 제외됩니다.

`open`과 `message`의 Promise는 각 연결마다 순서대로 대기합니다. 다른 연결들은 병렬로 처리될 수 있습니다. `send()`은 이전의 전송이 완료될 때까지 기다린 후에 호출됩니다. 완료된다는 것은 OS가 그 전송을 받아들인다는 것을 의미합니다. 상대방의 전송 및 처리 완료 여부는 보장되지 않습니다. 핸들러 예외가 발생할 경우, 1011으로 연결이 끊어집니다.

핸들러가 실행 중일 때도 데이터를 하나씩 수신합니다. 데이터가 없는 경우에는 TCP 연결이 종료되거나 오류가 발생했음을 감지하여 signal을 abort시킵니다. 이미 수신된 데이터가 있는 경우, 해당 데이터를 처리하기까지 기다려야 하므로, 이후의 종단 검출이 늦어질 수 있습니다. 필요한 처리 기간은 애플리케이션 측에서 설정해야 합니다.

`close()`의 기본값은 code 1000이며, reason는 비어 있습니다. Promise는 close 프레임을 전송한 후에 완료되며, 상대방의 응답을 기다리지 않습니다. 5초 이내에 처리가 끝나지 않으면 통신이 종료됩니다. 사용 가능한 code는 1000부터 1011까지이며, 그 중 1004, 1005, 1006는 제외됩니다. 또한 3000부터 4999까지의 값도 사용할 수 있습니다. reason는 UTF-8 형식으로 123바이트까지 입력할 수 있습니다. 1012부터 1014는 지원되지 않습니다. [사용 중인 Wslay의 종료 코드 검증](https://github.com/tatsuhiro-t/wslay/blob/release-1.1.1/lib/wslay_event.c#L554-L558)

ping 대응하는 pong 기능, 프레임 분할 기능, 텍스트의 UTF-8 인코딩 검증 기능을 지원합니다. 압축/확장 기능은 제공되지 않습니다. 정상적인 peer close가 발생하지 않은 경우, 알림은 code 1006, 공백인 reason, `wasClean: false` 형태로 전송됩니다. 1005는 peer close에 대한 코드가 없음을 나타내며, 이 코드는 어떤 경우에도 사용될 수 없습니다.

### 브라우저에서 WebSocket 인증

Bearer가 없는 경우, 표준적인 `new WebSocket(url)`을 사용할 수 있습니다. Bearer가 있는 경우에는, 브라우저 API가 임의의 Authorization 헤더를 지정할 수 없는 경우를 위해, 두 가지 전용 프로토콜 중 하나를 제공합니다. [WebSocket 표준에 따른 인터페이스](https://websockets.spec.whatwg.org/#the-websocket-interface)

```ts
const credential = "muon.bearer." + btoa(token)
  .replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
const socket = new WebSocket("ws://127.0.0.1:8765/echo", [
  "muon.auth",
  credential,
]);
```

`token`은 서버에 설정된 ASCII 형태의 Bearer 값입니다. 네이티브 측에서 검증된 후, 자격 정보의 후보들을 애플리케이션으로 전달되는 헤더에서 제외됩니다. 또한, 응답의 프로토콜로도 반환되지 않습니다. 애플리케이션이 프로토콜을 선택하지 않는 경우에는 `muon.auth`를 선택합니다. 다른 프로토콜을 선택하는 경우에는 클라이언트도 후보 목록에 포함시켜야 합니다. 외부 클라이언트는 일반적인 Authorization 방식을 사용할 수 있지만, 두 가지 인증 방법을 함께 사용하는 것은 허용되지 않습니다.

## MCP 도구 공개

MCP 전용의 요청 처리는 앱 측에서 직접 구성됩니다. 다음은 테스트된 TypeScript SDK 2.3.1과 Zod 4.6.7을 사용한 예시입니다. [SDK의 웹 표준 서버](https://ts.sdk.modelcontextprotocol.io/v2/serving/web-standard.html)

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

이 SDK는 각 요청에 따라 MCP 서버를 생성하기 때문에, 앱의 상태는 팩토리 외부에서 유지됩니다. 종료 시에는 `await server.close()`과 `await handler.close()`를 호출합니다. MCP의 방식은 Streamable HTTP이며, 이는 일반적인 WebSocket 연결 방식이 아닙니다.

Codex의 설정 예시는 다음과 같습니다. Bearer를 활성화한 경우, 동일한 항목에 `bearer_token_env_var = "MUON_MCP_TOKEN"`을 추가하고, 같은 이름의 환경 변수에 토큰을 설정합니다. 도구를 실행할 때는 클라이언트 측의 승인 설정도 적용됩니다. [Codex의 MCP 설정](https://learn.chatgpt.com/docs/extend/mcp?surface=cli)

```toml
[mcp_servers.muon_app]
url = "http://127.0.0.1:8765/mcp"
```

Claude Code를 사용하지 않고 등록하는 경우는 다음과 같습니다. Bearer를 사용하는 경우, HTTP의 `headers`에 Authorization를 지정할 수 있습니다. [클로드 코드의 MCP 설정](https://code.claude.com/docs/en/mcp)

```sh
claude mcp add --transport http muon-app http://127.0.0.1:8765/mcp
```

CEF 내부의 SDK 클라이언트와 Codex CLI 0.163.0을 사용하여, “Bearer” 옵션이 있는 경우와 없는 경우를 가정하여 데이터를 가져오고 업데이트하는 기능을 확인했습니다. CEF 내부의 클라이언트는 MCP 2026-07-28을 사용하여 작동하며, 외부 클라이언트와의 기존 방식의 통신도 확인했습니다. Claude Code의 실제 연결 테스트는 생략되었습니다. 이는 모든 SDK 기능이나 향후 버전과의 호환성을 보여주는 것이 아닙니다.

## 수명 및 한도

서버는 생성된 페이지에 속합니다. MPA의 화면 전환, 재로드, 프레임 삭제, 창/앱의 종료와 함께 서버도 중단됩니다. SPA에서는 페이지를 유지하는 구조를 계속 사용할 수 있지만, 앱 전체의 수명을 연장하는 기능은 제공되지 않습니다.

등록을 해제할 때는, 응답을 시작하기 전에 503번 응답을 반환합니다. 또한, 응답 중인 HTTP/SSE 및 연결된 WebSocket도 종료됩니다. 이전에 보낸 요청들은 새로운 등록을 위해 다시 전송되지 않습니다. 앱의 업데이트가 완료된 직후에 통신이 끊어질 수도 있으므로, 중복된 작업을 방지하기 위해서는 앱에서 이를 처리해야 합니다.

| 대상 | 한도 |
| --- | --- |
| 서버 수 | 앱당 32개 |
| 연결 및 미완료 요청 수 | 서버당 32개 |
| HTTP 요청 본문 | 1 MiB |
| HTTP 요청 헤더 | 전송 형식 기준 32 KiB, 최대 128개. 요청 대상은 최대 8 KiB |
| 전체 HTTP 요청 | 본문과 부가 정보를 포함해 1 MiB + 64 KiB |
| HTTP 응답 본문 | 총 크기 제한 없이 순차 전송 |
| WebSocket 메시지 | 송수신 각각 1 MiB |
| WebSocket 전송 대기열 | 1 MiB, 최대 128개 |
| 한 번의 수신 작업에서 보관하는 WebSocket 메시지 | 1 MiB, 최대 32개 |

HTTP 요청이나 앱의 핸들러에는 자동으로 적용되는 유효 기간이 없습니다. 필요한 유효 기간이나 정기적인 전송은 앱 측에서 직접 설정해야 합니다. 한도를 초과하면 요청이 거부되거나 연결이 끊어집니다.
