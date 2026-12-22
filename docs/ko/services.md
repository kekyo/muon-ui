# 백그라운드 서비스

muon 서비스는 화면을 닫은 후에도 필요한 처리를 계속 수행할 수 있도록 해주는 실행 단위입니다. Linux 및 Windows용 CEF 버전에서는 native, QuickJS, Node.js 중에서 실행 방식을 선택할 수 있습니다. Android 버전에서는 native와 QuickJS를 사용할 수 있습니다.

| `runtime` | 구현 및 사용 가능한 기능 | 지원 백엔드 |
| --- | --- | --- |
| `native` | C/C++와 공개 서비스용 SDK | CEF・Android |
| `quickjs` | JS/TS와, 앱이 명시적으로 허용한 네이티브 플러그인들 | CEF・Android |
| `node` | JS/TS, Node.js의 내장된 API, npm 의존성 | CEF |

서비스는 `muon.json`에 이름을 부여하여 등록됩니다. 같은 앱에 여러 개의 서비스를 등록할 수 있으며, 화면에서 이름을 입력하여 메서드를 호출할 수 있습니다. 서비스가 시작된 후 종료될 때까지의 과정을 하나의 실행 주기라고 합니다. 상주 설정(`autostart`)이 활성화된 서비스는, 화면이 참조를 해제한 후에도 계속해서 실행됩니다. 서비스가 종료될 때만 화면이 닫히는 것은 아닙니다.

화면에서 텍스트를 저장한 후, 페이지를 다시 열어서 원래의 내용을 다시 읽을 수 있습니다. 이 기능은 [QuickJS로 메모 서비스 만들기](quickjs-service-tutorial.md)을 사용하여 시도할 수 있습니다.

## Web Worker, Service Worker, muon 서비스의 차이

[Web Worker](https://developer.mozilla.org/ko/docs/Web/API/Web_Workers_API)를 사용하면 별도의 스레드에서 계산하는 동안에도 화면을 조작할 수 있습니다. 여기서 Web Worker는 페이지가 만든 전용 워커를 뜻합니다.
브라우저에 [Service Worker](https://developer.mozilla.org/ko/docs/Web/API/Service_Worker_API)를 등록하면 페이지의 요청을 처리할 수 있습니다.
muon 서비스는 화면과 별도의 프로세스에서 실행됩니다.

| 방식 | 사용 예 | 시작 시점 | 마지막 페이지를 닫은 후 |
| --- | --- | --- | --- |
| Web Worker | 대량의 데이터 집계 | 페이지에서 `new Worker(...)`로 생성할 때 | 워커를 만든 페이지를 닫으면 종료됩니다. |
| Service Worker | 오프라인에서 캐시로 요청에 응답 | `fetch` 등의 이벤트가 발생할 때 | 등록은 유지됩니다. 워커가 중지되어도 [다음 이벤트가 발생하면 다시 시작됩니다](https://developer.mozilla.org/ko/docs/Web/API/ServiceWorkerGlobalScope). |
| muon 서비스 | 연결된 기기와 통신 | 페이지에서 `acquire(id)`를 호출하거나 서비스가 자동으로 시작될 때 | 보통 중지되지만 `autostart`가 켜져 있으면 계속 실행됩니다. |

> Android에서는 [포그라운드 서비스 실행 조건](#android-실행-조건)이 적용됩니다.

예를 들어, 작성한 메모를 여러 건씩 묶어 서버에 보낼 수 있는 앱을 생각해 보겠습니다. 화면을 닫은 뒤에도 남은 메모를 하나씩 보내고 같은 PC의 다른 앱에서 새 메모를 받을 수 있도록 하는 방법을 살펴보겠습니다.

### 화면을 닫은 뒤에도 메모 전송하기

Web Worker로 메모를 하나씩 보낼 때 첫 번째 메모를 보내는 도중에 페이지를 닫으면 두 번째 메모는 보낼 수 없습니다.

QuickJS 서비스에 전송을 맡기려면 [`io.http.origins`](#서비스의-파일-http-및-로컬-서버)에서 전송할 대상 서버의 출처를 허용하고 페이지에서 메모를 한꺼번에 서비스로 전달하세요.
서비스는 [`context.retainWork()`](#참조-및-자동-시작)를 호출한 다음 페이지에 전송 요청을 접수했다고 알립니다. 이때 화면을 닫아도 서비스는 나머지 메모를 계속 보낼 수 있습니다. `autostart`를 켤 필요는 없습니다.
전송이 끝나면 성공 여부와 관계없이 `context.retainWork()`가 반환한 함수를 호출하세요.

### 같은 PC의 다른 앱에서 메모 받기

Service Worker의 [`fetch` 이벤트](https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerGlobalScope/fetch_event)는 브라우저가 보낸 요청을 처리합니다. 다른 앱에서 직접 보낸 HTTP 요청은 이 이벤트를 발생시키지 않습니다.

muon 서비스에서 `autostart`를 켜고 `io.server.listen` 권한을 부여하세요. 서비스 시작 시 [`context.server.listen()`](#서비스의-파일-http-및-로컬-서버)으로 `127.0.0.1`에 포트를 열면 화면을 닫은 뒤에도 다른 앱의 연결을 받을 수 있습니다.
예를 들어 `POST` 요청의 본문을 새 메모로 가져올 수 있습니다.

## 첫 TypeScript 서비스

기존의 muon 앱에 SDK를 추가합니다. QuickJS 및 Node.js 서비스를 빌드하기 위해서는 Vite 8 이상이 필요합니다.

```bash
npm install -D muon-plugin-sdk
```

`services/echo.ts`을 생성합니다. `interface`는 호출할 수 있는 메서드와 인수/반환값의 타입, 그리고 알림 이벤트를 정의합니다. `start`은 서비스가 실행될 때마다 호출되며, 메서드의 구현 및 종료 처리를 수행합니다.

```ts
import { defineService, defineServiceInterface } from 'muon-plugin-sdk/services';

export default defineService({
  interface: defineServiceInterface({
    schemaVersion: 1,
    methods: {
      echo: { parameters: ['string'], returns: 'string', errors: [] },
    },
    events: {},
  }),
  start: () => ({
    methods: { echo: (_call, text) => text },
    stop: async () => {},
  }),
});
```

`muon.json`에 추가됩니다. `autostart`를 생략하면, 화면에서 데이터를 가져오는 동안에만 실행됩니다.

```json
{
  "services": {
    "echo": { "runtime": "quickjs", "entry": "services/echo.ts" }
  },
  "plugin": {
    "mode": "simple",
    "plugins": [{ "name": "internal", "allow": ["muon.services.*"] }]
  }
}
```

서비스를 포함하는 앱을 빌드한 후, 생성된 런처를 실행합니다.

```bash
npx muon build --target linux-amd64
```

Windows용 경우는 `windows-amd64` 또는 `windows-i686`를, Android용 경우는 `android`을 지정해야 합니다. Android에서는 생성된 APK 파일을 설치합니다. CEF가 개발 중일 때는 `npx muon run` 또는 `npx vite`에서 동일한 서비스 정의를 실행할 수 있습니다. Vite에서는 서비스의 변경 사항도 반영됩니다. 자세한 내용은 [개발 중 실행 및 업데이트](#개발-중-실행-및-업데이트)을 참조하십시오.

화면에서는 참조 데이터를 가져온 후에 그 데이터를 호출합니다. 사용이 끝나면 그 데이터를 해제시킵니다.

```ts
const services = window.muon.services;
if (!services) throw new Error('Service access is not enabled');
const handle = await services.acquire('echo');
try {
  const reply = await handle.call('echo', ['Hello']);
  console.log(reply);
} finally {
  await handle.release();
}
```

`validate` 모드에서는 일반 플러그인 권한 설정에 따라 호출자에게 `muon.services.*`를 허용하고 `muon:services`에서 `acquire` 등의 함수를 가져옵니다. 서비스 정의와 화면의 작업 권한은 별도로 설정합니다.

## QuickJS 서비스를 npm 프로젝트로 만들기

서비스마다의 의존 관계를 관리하기 위해, 앱의 `muon.json`에서는 `project`와 `entry`을 지정해야 합니다. `project`는 `muon.json`가 있는 디렉토리로부터의 상대 경로이며, `entry`은 해당 프로젝트로부터의 상대 경로입니다. `entry`만을 지정한 서비스의 경우, `muon.json`이 기준 위치가 됩니다.

```json
{
  "services": {
    "worker": {
      "runtime": "quickjs",
      "project": "./services/worker",
      "entry": "src/service.ts"
    }
  }
}
```

SDK에 함께 제공되는 샘플에는 종속성 관계, 잠금 파일, 형식 검사, Vitest의 설정 등이 포함되어 있습니다. 이 샘플들은 앱에 설치된 SDK에서 복사하여 서비스의 디렉토리에서 테스트할 수 있습니다. 앱의 루트로 돌아가면, 같은 정의를 `npx muon run`, `npx vite dev`, `npx muon build --target linux-amd64`으로 사용할 수 있습니다.

```sh
mkdir -p services
cp -R node_modules/muon-plugin-sdk/examples/services/quickjs-project services/worker
cd services/worker
npm install
npm run typecheck
npm test
```

`tsconfig.json`의 `compilerOptions`에는 `"strict": true`, `"lib": ["ES2022"]`, `"types": ["muon-plugin-sdk/service-globals"]`를 지정합니다. 서비스의 유형은 `muon-plugin-sdk/services`에서 가져올 수 있습니다. 빌더는 서비스가 사용하는 npm 의존성을 프로젝트에서 해결하여 JS로 통합합니다. QuickJS에서는 JS만으로 작동하는 의존성을 선택해야 합니다. Node.js의 내장 모듈이나 네이티브 애드온이 필요한 의존성을 포함시키면, 빌드 시 오류가 발생합니다.

## 시작 및 종료 사유 받기

서비스를 새로 실행할 때마다 `start(context)`을 호출합니다. `context.startReason`는 해당 실행을 시작한 이유입니다. 실행 중에 화면을 다시 연결하면 같은 실행 세대가 호출에 응답합니다.

| 시작 사유 | 계기 |
| --- | --- |
| `acquire` | 화면에서의 참조 데이터 가져오기 |
| `app-start` | 앱이 실행될 때의 상시 설정에 따라 시작됩니다. 안드로이드의 경우, 장치가 재시작된 후에도 동일한 설정으로 다시 시작될 수도 있습니다. |
| `login-autostart` | PC의 로그인 정보를 사용하여 프로그램을 실행합니다. |
| `autostart-enabled` | 사용 중에 상주 설정을 활성화하는 조작 |
| `development-update` | 개발 중인 서비스의 업데이트 |

중단이 시작되면, `context.signal`과 실행 중인 호출들 중 `signal`는 취소됩니다. 시작에 성공한 세대의 `stop(info)`은 단 한 번만 호출되며, 처음으로 받아들인 이유는 `info.reason`에 저장됩니다. 종료 처리 시 파일을 저장할 때는 `info.signal`을 전달해 주세요. 기한을 확인할 수 있다면, `info.remainingMs`을 통해 남은 미리세컷을 확인할 수 있습니다.

| 중지 사유 | 계기 |
| --- | --- |
| `reference-released` | 마지막으로 참조된 항목을 해제했습니다. |
| `app-exit` | 앱 전체의 종료를 요청했습니다. |
| `session-ending` | PC의 사용자 세션이 종료된 것이 확인되었거나, 안드로이드 기기에서 장치 종료 알림이 전송되었습니다. |
| `development-update`, `development-exit` | 개발 중인 서비스의 업데이트나, 개발 작업이 종료된 경우 |
| `execution-timeout` | OS가 서비스의 만료일을 알려주었습니다. |
| `host-stop` | 호스트가 일반적인 종료 요청을 받았습니다. |

예를 들어, PC에서 로그인할 때 서비스가 시작된 시간과, 세션이 종료된 시점을 각각 기록할 수 있습니다. 이 예시에서는 서비스의 `io.fs.data`에 `read-write`를 지정합니다. 로그인 시 서비스가 시작되도록 하려면, 서비스의 상시 실행 설정을 활성화해야 합니다.

```ts
import { defineService, defineServiceInterface } from 'muon-plugin-sdk/services';

export default defineService({
  interface: defineServiceInterface({ schemaVersion: 1, methods: {}, events: {} }),
  start: async (context) => {
    if (context.startReason === 'login-autostart') {
      await context.fs.writeText('login-start.txt', new Date().toISOString(), {
        signal: context.signal,
      });
    }
    return {
      methods: {},
      stop: async (info) => {
        if (info.reason === 'session-ending') {
          await context.fs.writeText('session-end.txt', new Date().toISOString(), {
            signal: info.signal,
          });
        }
      },
    };
  },
});
```

Windows와 Linux에서는 세션이 종료되었음을 알리는 메시지가 제거된 후에도 서비스는 계속 작동합니다. Linux의 세션 알림을 받기 위해서는 해당 데스크톱 포털이 필요합니다. Android에서는 실행 중인 서비스 호스트가 받은 알림을 처리합니다. 호스트가 충돌이나 전원 차단 등으로 인해 종료를 알릴 수 없는 경우에는 `stop`이 호출되지 않습니다. [Windows 종료 알림](https://learn.microsoft.com/en-us/windows/win32/shutdown/wm-endsession) [Linux의 세션 알림](https://flatpak.github.io/xdg-desktop-portal/docs/doc-org.freedesktop.portal.Inhibit.html) [안드로이드 종료 알림](https://developer.android.com/reference/android/content/Intent#ACTION_SHUTDOWN)

## 서비스의 파일, HTTP 및 로컬 서버

각 서비스마다, 사용할 수 있는 조작은 `muon.json`의 `io`에 의해 허용됩니다. 화면상의 권한은 이어받지 않습니다. 다음 예시에서는 전용 영역에 대한 읽기/쓰기 권한, 프로젝트 내의 초기값을 읽는 권한, 하나의 원본에 대한 HTTP 통신 권한, 루프백에서의 대기 권한이 허용됩니다. 원본은 스키마, 호스트 이름, 포트의 조합입니다.

```json
{
  "services": {
    "worker": {
      "runtime": "quickjs",
      "project": "./services/worker",
      "entry": "src/service.ts",
      "io": {
        "fs": { "data": "read-write", "assets": { "initial": "assets/initial.bin" } },
        "http": { "origins": ["https://api.example.org"] },
        "server": { "listen": true }
      }
    }
  }
}
```

- `context.fs`의 `readBytes`와 `writeBytes`는 `Uint8Array`를, `readText`와 `writeText`는 UTF-8 텍스트를 처리합니다. 파일 이름은 영역 내 상대 경로입니다. 기본 영역 `data`는 서비스 전용입니다. 쓰기 작업은 파일을 원자적으로 교체하므로 교체 전에 실패하면 원래 내용이 남습니다. `mkdir`, `list`, `rename`도 사용할 수 있습니다. 파일의 최대 크기는 1 MiB입니다.
- `context.fs.readBytes('initial', { area: 'assets' })`에서는 동일한 패키지로 포함된 초기값을 읽어들입니다. `assets`의 키는 논리적 이름이고, 값은 프로젝트 내의 파일입니다. 추가된 영역들은 `fs.directories`에 이름별로 `{"path":"/absolute/path","access":"read"}`와 같은 방식으로 지정됩니다. `read-write`에서는 쓰기를 허용합니다. 공통 API는 영역 외부를 가리키는 경로나 링크를 거부합니다.

  “초기값으로 돌아가기” 메서드의 예시에서는, 동일한 아티팩트를 읽어서, 서비스용 파일을 대체합니다. 여기서 `context`은 `start`의 인자이며, `call`은 공개된 메서드의 첫 번째 인자입니다.

  ```ts
  const initial = await context.fs.readBytes('initial', {
    area: 'assets',
    signal: call.signal,
  });
  await context.fs.writeBytes('state.bin', initial, { signal: call.signal });
  ```

- `context.http.request({ url, method, headers, body, responseType, signal })`은 `status`, 소문자로된 이름을 사용하는 `headers`, `body`를 반환합니다. 이 텍스트는 기본적으로 바이너리 형태로 저장되며, `responseType: 'text'`로 설정되어 있어서 UTF-8 텍스트 형태로 저장됩니다. 4xx・5xx도 HTTP 응답으로 해석될 수 있습니다. 리디렉션은 최대 5번까지만 가능하며, 이동할 위치도 원본이 허용된 곳으로만 가능합니다. HTTPS에서는 운영체제의 신뢰 설정에 따라 인증서와 호스트 이름을 확인합니다. 요청 및 응답의 본문 크기는 각각 1MiB입니다. 동시에 요청할 수 있는 횟수는 1세대당 8건까지입니다. `timeoutMs`은 리디렉션을 포함하는 기간을 나타냅니다. 기본값은 30000이며, 지정 가능한 범위는 1부터 120000까지입니다.

  이 메서드는 GET 요청을 통해 상태 정보를 가져옵니다. 상태가 200이면, 그 내용을 문자열 형태로 반환합니다. 메서드 선언 시 `errors: ['http-status']`을 지정하면, 그 외의 상태 정보는 화면 측에서 오류로 처리됩니다. 테스트할 때는 `url`를 실제 API의 URL로 변경하고, 그 원본 주소를 `io.http.origins`으로 지정해 주세요. 화면이 요청을 취소하면, 같은 `signal`를 전달한 HTTP 요청도 함께 취소됩니다.

  ```ts
  const reply = await context.http.request({
    url: 'https://api.example.org/status',
    responseType: 'text',
    timeoutMs: 5000,
    signal: call.signal,
  });
  if (reply.status !== 200) {
    throw Object.assign(new Error('HTTP ' + reply.status), { code: 'http-status' });
  }
  return reply.body;
  ```

- `context.server.listen({ name, port, fetch, websocket, allowedOrigins, bearerToken })`는 `127.0.0.1`의 포트 1025에서 65535까지의 주소로 대기합니다. `fetch`은 요청된 `method`, `url`, `headers`, `body`을 받아들여, 상태 정보, 헤더 정보, 텍스트 또는 바이너리 데이터를 반환합니다. WebSocket을 사용하는 경우, `websocket.accept`에서 연결을 받고, `message`에서 문자열이나 바이너리 데이터를 받습니다. 호스트는 Host와 Origin을 확인하며, `bearerToken`을 지정한 경우에는 인증도 수행됩니다. 반환값의 `close()`에서는 대기 상태와 연결을 종료할 수 있습니다. 지속적인 서비스의 경우, 화면을 닫은 후에도 계속 대기 상태로 유지되며, 해당 세션이 종료될 때 연결도 종료됩니다.

  다음은 `start`입니다. HTTP의 본문이나 WebSocket의 메시지를 그대로 반환합니다. 서비스를 받은 상태에서 `curl --data hello http://127.0.0.1:43123/`를 실행하면, 응답은 `hello`이 됩니다. 브라우저를 통해 연결하는 경우, 연결하는 페이지의 원본 주소를 `allowedOrigins`로 지정해 주세요.

  ```ts
  const listener = await context.server.listen({
    name: 'echo',
    port: 43123,
    allowedOrigins: ['https://app.example.org'],
    fetch: (request) => ({ body: request.body }),
    websocket: {
      accept: () => ({}),
      message: async (socket, data) => await socket.send(data),
    },
  });
  return { methods: {}, stop: async () => await listener.close() };
  ```

Bearer를 설정한 수신기에 HTTP로 연결할 때는, Authorization 헤더에 `Bearer <token>`을 지정해야 합니다. 브라우저의 WebSocket 클라이언트에서는, 서브프로토콜에 `muon.auth`를 지정하고, 토큰을 Base64URL로 변환하여 `muon.bearer.`을 앞에 붙인 문자열을 지정합니다. [WebSocket의 인증 예시](local-server.md#브라우저에서-websocket-인증)

공통 API의 실패는 `isServiceIoError(error)`으로 확인할 수 있습니다. `error.code`가 허용되지 않는 경우는 `permission-denied`, 인증에 실패한 경우는 `tls-error`, 내용이 너무 길 경우는 `size-limit`, 시간 초과된 경우는 `timeout`, 취소된 경우는 `cancelled`입니다. Node.js의 표준 라이브러리나 네이티브 코드를 직접 호출할 때는, 프로세스의 OS 권한이 적용됩니다. Android 빌더는 통신을 사용하는 서비스에 `INTERNET` 권한을 부여합니다. 또한, 비밀번호를 전송할 수 있도록 허용된 호스트를 네트워크 보안 설정에 반영합니다. [안드로이드의 통신 권한](https://developer.android.com/develop/connectivity/network-ops/connecting) [안드로이드의 네트워크 보안 설정](https://developer.android.com/privacy-and-security/security-config)

C ABI v3에서는 `muon_service_context.io->request`에서 동일한 작업을 시작합니다. 예를 들어, `fs.write`에서는 영역과 경로를 JSON 형식으로 전달하고, 내용은 바이너리 버퍼로 전달됩니다. 완료 콜백은 서비스의 디스패처에서 한 번만 호출됩니다. 결과가 저장된 버퍼는 콜백이 진행되는 동안만 유효합니다. C++20에서는 `muon_service_io_cpp.h`의 `muon::request_service_io`가 결과를 반환하며, `cardio` 내에서 대기할 수 있습니다. SDK의 `examples/services`에는, 종료 시의 데이터 저장, 외부로의 HTTP 통신, 로컬 서버 기능을 각각 C와 TS를 사용하여 구현한 예시가 있습니다.

## 참조 및 자동 시작

화면에 참조가 있는 동안에는 서비스가 계속 작동합니다. 자동 시작 기능을 활성화하면, 호스트도 각 서비스마다 하나씩 상주 참조를 가집니다.

QuickJS 서비스는, 화면이 닫혀도 계속해서 작업을 처리할 수 있습니다. 이때 `const release = context.retainWork!()`을 호출할 수 있습니다. 처리가 완료되거나 실패할 경우에는 `release()`을 호출해야 합니다. 여러 작업을 처리하는 경우, 각 작업이 해제될 때까지 동일한 서비스가 계속 작동합니다. 이 설정은 현재 실행 중인 세대에만 적용됩니다. 서비스가 활성화되는지 여부는 `context.retainWork`을 통해 확인할 수 있습니다.

| 작업 | 서비스에 미치는 영향 |
| --- | --- |
| `acquire(id)` | 그 호출용 참조를 얻고, 필요하다면 실행이 완료될 때까지 기다립니다. |
| `handle.release()` | 그 참조만을 해제합니다. 반복해도 다른 참조들은 줄어들지 않습니다. |
| 페이지 삭제 및 UI와의 연결 해제 | 그 페이지의 참조와 실행 대기 상태를 회수해냅니다. |
| `setAutostart(id, true)` | ON을 저장하고, 항상 참조할 수 있는 하나의 객체를 가지도록 합니다. |
| `setAutostart(id, false)` | OFF 상태를 저장하고, 상주 참조만을 활성화시킵니다. |
| 마지막으로 참조가 해제된 부분 | 서비스 종료 처리를 시작합니다. |

`muon.json`의 `autostart: true`는 초기 설정값입니다. 사용자가 변경한 값이 우선적으로 적용되며, 다음에 다시 실행될 때도 그 값이 유지됩니다. 같은 값을 반복적으로 설정해도 참조 수는 변하지 않습니다. OFF 상태에서도 다른 페이지가 해당 값을 참조하고 있다면 계속 작동할 수 있으며, 이후에 명시적으로 해당 값을 가져올 수도 있습니다.

`setAutostart()`의 완료는, 설정이 저장되고 상주 참조가 변경된 것을 의미합니다. 이는 실행이나 중지가 완료될 때까지 기다리는 것이 아닙니다. `release()`도 마찬가지로, 참조가 해제될 때까지 기다립니다. 화면의 스위치와 실행 상태는 각각 별도로 표시될 수 있습니다.

```ts
const watcher = await services.watchState('echo', state => {
  checkbox.checked = state.autostart;
  status.textContent = `${state.state}: ${state.error}`;
});
await services.setAutostart('echo', checkbox.checked);
// When this panel is no longer used:
await watcher.close();
```

`getState(id)`과 `watchState(id, listener)`는 참조 수를 늘리지 않습니다. 상태는 `state`, `autostart`, `resident`, `clientReferences`, `generation`, `revision`, `error`가 있습니다. `state`는 `stopped`, `starting`, `running`, `stopping`, `failed` 중 하나입니다. `generation`은 각 실행마다 할당된 식별자이며, `revision`은 저장된 설정의 수정된 번호입니다. 둘 다 문자열로 처리됩니다. 감시가 늦어질 경우, 최신 상태를 알려주기 위해 모든 전환 과정의 기록이 포함되지 않습니다.

서비스가 종료되면, 해당 세대의 핸들은 더 이상 유효하지 않습니다. 다시 사용하려면 `acquire()`을 사용하여 새로운 핸들을 얻어야 합니다. 시작에 실패한 후에는 자동으로 다시 시도하는 기능이 작동하지 않습니다. 상태에 대한 이유를 확인한 후에 다시 핸들을 얻어야 합니다. JS 변수에 핸들을 할당해도 참조 개수는 증가하지 않으며, GC만을 해제의 계기로 삼지 않습니다.

## 메서드, 콜백 및 이벤트

서비스의 타입을 화면과 공유할 경우, 구현과는 별개의 TS 파일에 `defineServiceInterface()`을 선언해야 합니다. 화면에서는 `bindServiceClient(interfaceDefinition, handle)`를 사용하여 실행 시의 타입을 확인하고, 인수, 반환값, 이벤트의 정적 타입을 지정할 수 있습니다. 원래의 핸들링은 여전히 호출하는 사람이 담당합니다.

정수인 `int64`과 `uint64`에는 `bigint`을, `bytes`에는 `Uint8Array`을 사용합니다. 문자열, 참/거짓 값, 32비트 정수, 실수와 같은 데이터 타입도 처리할 수 있습니다. 타입과 일치하지 않는 값은 허용되지 않습니다. 메서드별 오류 코드는 `errors`에 나열되어 있으며, JS/TS 구현에서는 `code`과 `message`을 가진 오류가 발생할 경우 오류를 throw합니다.

메서드는 `call(method, args, { signal })`을 사용하여 취소할 수 있습니다. JS/TS의 메서드에서는 처음으로 전달되는 인수에 호출 정보가 포함되어 있으며, 그 `signal`를 통해 메서드의 취소를 확인할 수 있습니다. 취소에 대응하는 I/O 처리를 구현해야 하며, 중단된 경우에는 확보된 자원을 해제해야 합니다.

공개된 메서드의 `returns`에는, `Promise`가 해결했을 때의 값의 타입을 기록합니다. 첫 번째 `echo` 서비스의 `start`를 다음과 같이 변경하세요. 그리고 `io.fs.data`에 `read-write`을 지정해 주세요. 구현된 결과는 `Promise<string>`입니다. 따라서 인터페이스에서는 `returns: 'string'`이라고 선언해야 합니다.

```ts
start: (context) => ({
  methods: {
    echo: async (call, text): Promise<string> => {
      await context.fs.writeText('last-echo.txt', text, { signal: call.signal });
      return text;
    },
  },
  stop: () => {},
}),
```

화면상에서 `await handle.call('echo', ['Hello'])`이 `'Hello'`를 반환하는 것은, 쓰기 작업이 완료된 후입니다. 쓰기 작업이 실패할 경우, 화면상의 `try` / `catch`에서 오류 메시지를 받을 수 있습니다.

인수로 전달되는 함수는, 부모 메서드가 완료될 때까지 실행되는 콜백입니다. 부모 메서드가 완료된 후나, 취소된 후에는 더 이상 사용할 수 없습니다. 지속적인 알림을 받기 위해서는 이벤트를 사용해야 합니다. 서비스 측에서는 `start`에 전달된 `context.emit(name, value)`를 통해 알림을 전달하고, 화면 측에서는 `handle.subscribe(name, listener)`을 통해 이벤트를 수신합니다.

```ts
const subscription = await handle.subscribe('progress', async value => {
  console.log(value);
});
// When the listener is no longer needed:
await subscription.close();
```

이벤트들은 동일한 구독 내에서 순서대로 전송됩니다. 구독에는 추가적인 생존 참조가 없습니다. 핸들링의 해제, 연결 해제, 알림의 지연 등으로 인해 구독이 종료됩니다. 그리고 `subscription.closed`이 종료 사유가 되거나 `undefined`에 의해 해결됩니다.

## C/C++로 구현하기

공개된 SDK를 사용하면, 서비스용의 기본 구조를 만들 수 있습니다.

```bash
npx muon-plugin init native/echo --kind service --name echo --language c
npx muon-plugin build native/echo/muon-plugin.build.json --target linux-amd64 --out artifacts/echo
```

생성된 `service.c` 또는 `service.cpp`는 공개 헤더`muon_service_api.h`을 사용합니다. `muon_get_service_factory()`에서는 파티션과 인터페이스를 공개하고, 시작, 메서드 호출, 취소, 중단과 같은 처리를 구현합니다. ABI의 설명에는 인수와 완료 콜백의 소유권에 대한 정보가 포함되어 있습니다. 비동기 처리가 끝나기 전에 인스턴스나 콜백의 자원을 해제하지 마세요.

동일한 소스를 필요한 타겟용으로 빌드한 후, 그 결과물의 `muon-plugin.json`을 등록합니다. 서비스용 결과물은 페이지용 플러그인의 결과물과는 구별됩니다.

```json
{
  "services": {
    "echo": {
      "runtime": "native",
      "artifact": "artifacts/echo/muon-plugin.json",
      "autostart": true,
      "config": { "label": "Background echo" }
    }
  }
}
```

OS에 특화된 처리 기능들은 각 타겟 환경에서 별도로 구현해야 합니다. 서비스 API 자체는 CEF나 JNI에 의존하지 않으며, 동일한 C99 및 C++20 표준을 준수하는 소스 코드를 사용할 수 있습니다. SDK 내의 `examples/services/native-echo.c`은 메서드를 공개하는 예시입니다. 빌드된 네이티브 결과물을 사용하는 앱을 구성하는 데에는 네이티브 컴파일러가 필요하지 않습니다.

앱에서 소스를 빌드할 경우, `artifact` 대신 `source`에 SDK의 빌드 설정을 지정해야 합니다.

```json
{
  "services": {
    "echo": {
      "runtime": "native",
      "source": "native/echo/muon-plugin.build.json"
    }
  }
}
```

`source`과 `artifact`는 동시에 지정될 수 없습니다. `source`을 사용하는 경우, 필요에 따라 크로스컴파일용으로 사용될 `sysroot`도 함께 지정할 수 있습니다. 이러한 경로들은 `muon.json` 디렉터리를 기준으로 해석됩니다. SDK와 대상 테그의 빌드 환경을 준비해 주세요. 빌드 방식과 의존 라이브러리의 선언에 대해서는 [SDK 가이드](muon-plugin-sdk.md#make-cmake-및-사용자-지정-빌드)을 참조하십시오.

## Node.js로 구현하기

Node.js 서비스는 QuickJS와 같은 `defineService()` 및 화면용 API를 사용합니다. 서비스마다 별도의 Node.js 자식 프로세스가 있으며 화면이 닫힌 후에도 참조 규칙에 따라 처리를 계속합니다.

서비스 프로젝트에는 `package.json`을 배치하고, 사용할 npm 패키지를 설치합니다. 예를 들어, `services/worker/package.json`를 다음과 같이 생성할 수 있습니다.

```json
{
  "name": "worker",
  "private": true,
  "type": "module",
  "engines": { "node": ">=22.12" }
}
```

```bash
npm install --prefix services/worker muon-plugin-sdk
```

SDK 내의 `examples/services/node-files.ts`과 `node-greeting.txt` 파일들을 이 프로젝트로 복사해 주세요. 그리고 다음 설정들을 `muon.json`에 추가해 주세요. 이 샘플에서는 Node.js의 파일 API를 사용하여 자산을 읽어들인 후, `greet` 메서드를 공개합니다.

```json
{
  "services": {
    "worker": {
      "runtime": "node",
      "project": "services/worker",
      "entry": "node-files.ts",
      "autostart": true
    }
  }
}
```

`project`은 `muon.json`의 디렉토리를 기준으로 처리되고, `entry`은 해당 프로젝트를 기준으로 처리됩니다. 엔트리와 로컬 소스 파일들은 프로젝트 내부에 저장됩니다. `autostart`과 문자열의 `config`는 다른 구현 방식들과 공통적으로 사용됩니다. Node.js에서는 `artifact`, `source`, `plugins`을 지정하지 않습니다. Android를 포함하는 빌드에서 `runtime: "node"`을 지정하면, 해당 서비스가 표시되면서 빌드가 실패하게 됩니다.

TS는 ES 모듈로 변환되어, 상대적 디렉터리 구조와 자산을 그대로 유지한 상태로 배포됩니다. `import.meta.url`을 기준으로 파일을 읽어들일 수 있습니다. 실행 시 npm 의 종속성과 간접적인 종속성도 함께 설정되므로, 해당 OS에서 사용할 수 있는 종속성들을 미리 설치해 두어야 합니다. 필요한 패키지가 없는 경우, 준비가 실패하게 됩니다. muon의 빌드 과정에서 `npm install`나 패키지 관련 스크립트를 실행하는 것은 없습니다.

muon은, 각 서비스의 `package.json`에 있는 `engines.node`와 muon의 대응 범위를 모두 충족하는 Node.js를 제공합니다. 만약 조건들이 충족되지 않는 경우, 해당 프로젝트와 버전 조건에 관련된 오류가 발생합니다.

정상 종료 시 실행 중인 메서드와 콜백의 정리 작업 및 서비스의 비동기 `stop()`이 끝날 때까지 기다립니다. 예제에서는 `start`에 전달된 `context.dataDirectory`에 마지막 이름을 저장합니다. 이 디렉터리는 서비스 전용 영구 데이터 영역입니다. 시작과 종료의 제한 시간은 각각 10초입니다. 시간 초과, 자식 프로세스의 비정상 종료, 통신 끊김은 실패로 보고합니다.

## QuickJS에서 네이티브 코드 호출하기

QuickJS 서비스의 `plugins`에 사용할 플러그인과 함수들을 명시해야 합니다. 플러그인은 [공개된 SDK](muon-plugin-sdk.md)에서 생성되는 일반적인 C/C++ 플러그인입니다.

```json
{
  "services": {
    "worker": {
      "runtime": "quickjs",
      "entry": "services/worker.ts",
      "plugins": {
        "counter": {
          "native": { "manifest": "artifacts/counter/muon-plugin.json" },
          "allow": ["muon.counter.increment"]
        }
      }
    }
  }
}
```

이 서비스에서는 `import { increment } from 'muon:counter'`을 사용할 수 있으며, `await increment(41)`를 통해 호출할 수 있습니다. `native`에는 일반적인 플러그인과 마찬가지로 `source`, `manifest`, `package` 중 하나를 지정할 수 있습니다. TS의 모듈형 선언 방식은 플러그인 개발자가 제공합니다. SDK 내의 `examples/services/quickjs-native.ts`과 `counter.d.ts`은 사용 예시입니다.

화면용 플러그인 권한은 상속되지 않습니다. 여러 서비스에서 같은 플러그인을 사용할 때는 빌드 결과물과 설정을 공유하고 함수 권한은 서비스마다 제한할 수 있습니다. 원시 포인터 형식은 지원하지 않습니다. 서비스 통신용 문자열에는 NUL을 포함할 수 있지만 플러그인 ABI의 C 문자열에는 포함할 수 없습니다. 네이티브 측의 장기 콜백과 함수 프록시는 중지할 때 해제해야 합니다.

## QuickJS 실행 환경

각 서비스마다 별도의 JS 실행 환경을 가지고 있습니다. 표준적인 JS 기능 외에도 `setTimeout`, `clearTimeout`, `console`을 사용할 수 있습니다. 형식 선언이 필요한 경우에는 `import type {} from 'muon-plugin-sdk/service-globals'`를 추가해야 합니다.

DOM, `window.muon`, Node.js의 내장 모듈들인 `fetch`, `setInterval`은 제공되지 않습니다. 파일과 통신하기 위해서는, 각 서비스에서 허용된 공통 API를 사용할 수 있습니다. 빌더는 서비스와 종속 모듈들을 하나의 JS 파일로 통합하고, 선언된 자산들을 서비스와 함께 배포합니다.

SDK의 `quickjs-project`에서는 npm 패키지 `base64-js`를 사용하여 바이너리를 Base64 문자열로 변환합니다. 자신의 서비스에서 사용할 경우, 서비스 프로젝트에서 `npm install base64-js`을 실행해야 합니다. [base64-js의 API](https://github.com/beatgammit/base64-js#methods)

```ts
import { fromByteArray } from 'base64-js';

const bytes = Uint8Array.of(0, 128, 255);
console.log(fromByteArray(bytes)); // AID/
```

파일을 읽는 예시, HTTP 요청을 보내는 예시, HTTP와 WebSocket을 사용하여 응답을 보내는 예시는 [서비스의 파일, HTTP 및 로컬 서버](#서비스의-파일-http-및-로컬-서버)에 있습니다.

현재 크기 제한은 JS 번들 8 MiB, JS 힙 64 MiB, 스택 1 MiB입니다. JS 실행은 한 번에 최대 2초, 서비스 시작과 중지는 각각 최대 10초까지 허용됩니다. 비동기 I/O 대기 시간과 JS가 CPU를 점유하는 시간은 구분합니다. 제한 초과나 실행 오류는 서비스 실패로 보고합니다. 네이티브 코드를 중지하지 못하거나 프로세스가 비정상 종료되면 같은 프로세스의 다른 서비스에도 영향을 줍니다.

## 개발 중 실행 및 업데이트

CEF에서는 배포용 빌드와 동일한 `services` 설정을 사용하여, `npx muon run`를 통해 로컬 화면과 서비스를 실행할 수 있습니다. muon의 Vite 플러그인을 사용하는 프로젝트의 경우, `npx vite`을 통해 화면과 서비스를 실행합니다. 서비스의 준비가 실패할 경우, 오류가 발생하고 화면도 실행되지 않습니다.

Vite는 서비스의 소스, 자산, 설정, npm 의존성, 네이티브 빌드 입력 및 결과물의 변경 사항을 모니터링합니다. 새로운 구성을 준비했다면, 서비스 전체를 다시 실행시키고 페이지를 다시 로드해야 합니다. 페이지 초기화 과정에서 서비스를 다시 가져와야 합니다. 변경 대상이 아닌 다른 서비스들도 다시 실행되어야 하며, 기존의 핸들들은 무효화됩니다. `muon run`에는 이러한 변경 모니터링 기능이 없습니다.

HMR은 페이지 전체를 새로 고치지 않고 변경된 모듈만 갱신하는 Vite 기능입니다. 화면만 HMR로 갱신하면 서비스 호스트는 다시 시작하지 않습니다. 다만 페이지가 제거되면서 비상주 서비스의 마지막 참조가 사라지면 평소처럼 서비스가 중지됩니다. 상주 서비스가 있으면 화면을 닫아도 개발 명령은 계속 대기합니다. `muon.browser.shutdown()` 호출, Vite 종료 또는 개발 명령 중단 시 서비스를 포함한 개발 환경 전체가 종료됩니다.

빌드가 실패하는 동안에는 기존의 서비스가 계속 작동합니다. 다음 편집 작업을 통해 업데이트를 다시 시도할 수 있습니다. 시작이나 중단에 실패할 경우, 진단 정보가 표시되며, 수정된 후에 다시 시도할 수 있습니다. 이 경우, 기존의 핸들을 다시 사용할 수는 없습니다. 연속적인 편집 작업은 순서대로 처리되며, 업데이트나 종료로 인해 더 이상 사용되지 않는 프로세스와 위치 정보는 회수됩니다.

개발용 프로파일과 서비스 데이터는 배포용 앱과는 별도로 관리됩니다. 서비스나 UI를 다시 실행할 때는 자동으로 실행 설정이 유지되지만, 개발 명령어를 종료하면 해당 세션의 설정과 데이터가 삭제됩니다. 개발 중에는 OS의 로그인 정보를 등록하지 않습니다. Android에서는 네이티브 코드나 QuickJS를 사용하여 빌드할 수 있지만, 장치에서의 개발 실행이나 Vite의 라이브 프리뷰 기능은 지원되지 않습니다.

## 데스크톱 화면 및 로그인 시 실행

PC에서는 서비스가 UI와는 다른 프로세스에서 실행됩니다. 모든 화면을 닫더라도, 계속해서 서비스가 실행되고 있기 때문에 앱을 다시 표시해도 같은 실행 상태로 연결될 수 있습니다. `muon.browser.close()`은 화면을 닫고, `muon.browser.shutdown()`는 서비스를 포함한 앱 전체를 종료합니다. 명시적인 종료 방식으로도 자동으로 다시 실행되는 설정이 유지되며, 다음에 앱이 정상적으로 실행될 때에도 그 설정이 적용됩니다.

`muon.environments.getAutostart()`과 `setAutostart()`는 로그인 시 사용자 인터페이스가 자동으로 표시되는 기능을 처리합니다. 서비스 측에서는 `muon.services.setAutostart()`을 통해 개별적으로 설정해야 합니다. 사용자 인터페이스의 자동 표시 기능이 비활성화되어 있더라도, 어떤 서비스든 자동으로 실행되도록 설정된 경우에는 로그인 시 해당 서비스가 자동으로 실행됩니다. 이는 사용자 세션이 종료될 때까지 계속 실행되는 OS 데몬이나 Windows 서비스가 아닙니다.

## Android 실행 조건

안드로이드에서는 서비스를 UI와는 별개의 프로세스에서 실행합니다. 각 서비스에는 해당 서비스가 수행해야 할 작업의 유형과, 그 작업 중에 표시되는 알림이 무엇인지가 지정됩니다. 예를 들어, 연결된 장치와 통신하는 서비스의 경우는 다음과 같이 설정됩니다.

```json
{
  "android": {
    "foregroundServiceType": "connectedDevice",
    "notification": {
      "channelId": "device-work",
      "title": "Device connection",
      "text": "Communicating with your device"
    }
  }
}
```

이 `android`을 `services.<id>`에 추가합니다. 실제 기능에 맞는 타입을 선택하여, 그 타입이 요구하는 권한 및 실행 조건을 충족하도록 해야 합니다. `specialUse`에는 용도를 나타내는 `specialUseSubtype`도 필요합니다. 선언할 수 있는 타입과 조건에 대해서는 [안드로이드의 서비스 유형 목록](https://developer.android.com/develop/background-work/services/fgs/service-types)을 참조하십시오.

실행 중인 서비스에도, 그 종류에 따라 안드로이드의 실행 시간 제한이 적용됩니다. [포어그라운드 서비스의 시간 제한](https://developer.android.com/develop/background-work/services/fgs/timeout)

기본적으로, 서비스가 시작될 때 선언된 모든 유형의 설정을 활성화하고, 관련 알림을 표시합니다. 처리 과정에 따라 설정을 변경하려면 `services.<id>.android.foregroundMode`에 `"on-demand"`를 지정해야 합니다. 이 설정으로 인해, 화면에서 서비스에 연결하여 상태를 확인할 수 있습니다. 알림은 서비스가 전경 화면에서 실행되도록 요청할 때 표시됩니다.

QuickJS 서비스에서는, 사용자가 화면에서 권한을 허용한 후, 입력을 시작하기 전에 `await context.android.setForegroundServiceTypes(['connectedDevice'])`을 호출합니다. 백커메가 카메라를 사용하는 경우에는, 선언에 `camera`를 추가하고, 실행 중인 유형을 `['connectedDevice', 'camera']`으로 업데이트합니다. USB 장치를 사용하는 작업이 끝나면 `['camera']`를 전달하고, 모든 입력을 종료하면 `[]`을 전달합니다. 비어 있는 배열을 전달하면 알림이 사라집니다. Android가 추가적인 권한이나 시작 조건을 충족하지 못하는 것으로 판단된 경우, 호출은 `permission-denied`으로 실패합니다. [안드로이드의 프론트엔드 서비스가 실행되기 위한 조건들](https://developer.android.com/develop/background-work/services/fgs/launch)

화면을 닫는 동작과, OS에 의한 앱 전체의 종료는 다릅니다. 안드로이드에서는 “활성화된 앱”에서 앱을 종료하면 앱 전체가 종료되며, 종료 시점에 대한 보장도 없습니다. muon은 참조된 개수만을 이유로 OS의 종료를 피할 수 없습니다. [사용자가 중단시키는 방식](https://developer.android.com/develop/background-work/services/fgs/handle-user-stopping)

Android API 30 이상에서는 서비스 호스트가 시작할 때 OS의 종료 기록을 읽어 `getState()`과 `watchState()`의 `lastHostExit`으로 반환합니다. 종료 사유 `reason`, OS 사유 코드 `reasonCode`, 종료 시간 `timestampMs` 등을 확인할 수 있습니다. 시간은 Unix epoch부터 경과한 밀리초를 나타내는 10진 문자열입니다. OS에서 기록을 가져올 수 없거나 API 29 이하 또는 PC에서 실행하는 경우에는 `null`입니다. [ApplicationExitInfo의 사양](https://developer.android.com/reference/android/app/ApplicationExitInfo)

이 정보는 해당 호스트가 과거에 언제 종료되었는지를 나타냅니다. 같은 호스트에서 실행되는 서비스들은 모두 동일한 기록을 반환합니다. 따라서 개별 서비스가 그 시점에 계속 실행되고 있을 필요는 없습니다. 현재의 실행 상태나 실패 원인에 대해서는 여전히 `state`과 `error`를 참조해 주세요.

```ts
const state = await window.muon.services!.getState('echo');
if (state.lastHostExit) {
  console.log(state.lastHostExit.reason, state.lastHostExit.timestampMs);
}
```

### 기기 재부팅 후 자동 시작

설치 후 앱을 한 번 열면, 장치가 재시작된 후 처음으로 잠금 해제될 때 서비스가 자동으로 실행됩니다. muon은 초기값으로 `services.<id>.autostart`을 사용하며, `muon.services.setAutostart(id, enabled)`에 저장된 ON 또는 OFF 상태가 우선적으로 적용됩니다. 모든 항목이 OFF인 경우, 서비스는 실행되지 않습니다. ON 상태인 경우, Android의 시작 조건이 충족되면 앱 화면이 열리기 전에 서비스가 시작됩니다. 그 후에도 화면을 열거나, 다시 시작 알림이 도착하더라도, 이미 실행 중인 서비스는 여전히 같은 실행 세대에서 계속 작동합니다. [시작 알림의 구조/기능](https://developer.android.com/reference/android/content/Intent#ACTION_BOOT_COMPLETED) [설치 후 처음으로 프로그램을 실행할 때](https://developer.android.com/develop/background-work/services/alarms)

muon이 생성하는 APK에서는, 다음과 같은 서비스 중 하나라도 지정된 경우, 앱의 화면이 표시되기 전까지 해당 서비스의 실행을 보류합니다. [안드로이드의 종류별로 부팅 제한 설정](https://developer.android.com/about/versions/15/changes/foreground-service-types)

| 기기 OS | 시작 알림을 통해 시작할 수 없는 유형 |
| --- | --- |
| 안드로이드 14 이상 | `microphone` |
| Android 15부터 추가된 기능입니다. | `camera`, `dataSync`, `mediaPlayback`, `mediaProjection`, `phoneCall` |

다른 종류의 경우도, 위치 정보와 같은 기능을 사용하기 위해 필요한 권한이 부족하여 안드로이드가 서비스를 시작하지 못할 수 있습니다. muon은 해당 서비스의 설정을 ON 상태로 유지하며, 그 이유를 `getState(id)`의 `error`에 기록합니다. 다른 서비스들은 각각의 조건에 따라 시작됩니다. 보류 중인 서비스는 화면을 열거나 다시 화면으로 돌아왔을 때 다시 시도되므로, 사용자가 필요한 권한을 허용한다면 서비스가 시작될 수 있습니다. [배경에서의 시작 조건](https://developer.android.com/develop/background-work/services/fgs/restrictions-bg-start) [빌드 시 추가되는 권한과 런타임 권한](android.md#빌드-시-추가되는-권한과-런타임-권한)

만약 사용자가 앱을 강제로 종료시킨 경우, 다시 앱을 열어야 합니다. Android 13 이상에서는, 사용자가 앱이 배경에서 배터리를 소모하는 것을 “제한” 설정하면, Android는 다른 이유로 앱이 실행될 때까지는 알림을 보내지 않습니다. [강제 중단이 해제된 경우의 전송 내용](https://developer.android.com/reference/android/content/Intent#ACTION_BOOT_COMPLETED) [배터리 사용에 대한 제한](https://developer.android.com/about/versions/13/behavior-changes-13#battery-resource-utilization)
