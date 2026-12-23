# 后台服务

muon 是一种执行单元，即使在屏幕关闭之后，它仍然可以继续执行必要的处理任务。在 Linux 和 Windows 系统的 CEF 版本中，可以选择使用原生方式、QuickJS 或 Node.js 来实现该功能。而在 Android 版本中，则可以使用原生方式或 QuickJS 来实现该功能。

| `runtime` | 实现方式与可用功能 | 支持的后端 |
| --- | --- | --- |
| `native` | C/C++语言以及公开的服务 SDK | CEF・Android |
| `quickjs` | JS/TS，以及应用程序明确允许的原生插件 | CEF・Android |
| `node` | 包含 JS/TS、Node.js 相关内置 API，依赖 npm 工具。 | CEF |

这些服务会被命名为 `muon.json` 并进行注册。可以多次将服务注册到同一个应用程序中，之后可以通过名称来调用相应的方法。从服务启动到停止的过程被称为一个执行周期。那些设置了持续运行模式的服务（`autostart`），即使在屏幕释放后也会继续运行下去。并不是所有的服务在结束后都会立即关闭屏幕。

您可以在 [使用 QuickJS 创建笔记服务](quickjs-service-tutorial.md) 处尝试将屏幕上的文字保存下来，然后重新打开页面进行阅读。

## 如何选择 Web Worker、Service Worker 和 muon 服务

[Web Worker](https://developer.mozilla.org/zh-CN/docs/Web/API/Web_Workers_API/Using_web_workers) 在单独的线程中执行计算，用户在计算期间仍可操作界面。这里的 Web Worker 指由页面创建的专用 Worker。
在浏览器中注册 [Service Worker](https://developer.mozilla.org/zh-CN/docs/Web/API/Service_Worker_API) 后，它可以处理页面发出的请求。
muon 服务与界面在不同的进程中运行。

| 方式 | 使用示例 | 启动时机 | 关闭最后一个页面后 |
| --- | --- | --- | --- |
| Web Worker | 汇总大量数据 | 页面通过 `new Worker(...)` 创建时 | 创建它的页面关闭时，它也随之终止。 |
| Service Worker | 离线时用缓存响应请求 | 发生 `fetch` 等事件时 | 注册仍然有效。即使 Worker 已停止，[下一个事件也会将其重启](https://developer.mozilla.org/zh-CN/docs/Web/API/ServiceWorkerGlobalScope)。 |
| muon 服务 | 与已连接的设备通信 | 页面调用 `acquire(id)` 时或服务自动启动时 | 通常会停止。启用 `autostart` 后会继续运行。 |

> 在 Android 上还需满足[前台服务的运行条件](#android-运行条件)。

例如，假设有一款应用可以把用户创建的笔记批量发送到服务器。下面看看如何让应用在窗口关闭后继续逐条发送剩余的笔记，并接收同一台电脑上其他应用发来的新笔记。

### 关闭窗口后继续发送笔记

如果 Web Worker 逐条发送笔记，发送第一条时关闭页面，它就无法继续发送第二条。

要把发送任务交给 QuickJS 服务，请在 [`io.http.origins`](#服务中的文件http-和本地服务器) 中允许访问目标源，然后从页面一次性将这批笔记交给服务。
服务先调用 [`context.retainWork()`](#引用与自动启动)，再通知页面已接受任务。此时即使关闭窗口，服务也能继续发送剩余的笔记，无需启用 `autostart`。
任务结束时，无论发送成功还是失败，都要调用 `context.retainWork()` 返回的函数。

### 接收同一台电脑上其他应用发来的笔记

Service Worker 的 [`fetch` 事件](https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerGlobalScope/fetch_event)用于处理浏览器发出的请求。其他应用直接发出的 HTTP 请求不会触发该事件。

为 muon 服务启用 `autostart` 并授予 `io.server.listen` 权限。服务启动时用 [`context.server.listen()`](#服务中的文件http-和本地服务器) 监听 `127.0.0.1` 上的端口，关闭窗口后仍可接受其他应用的连接。
例如，服务可以将 `POST` 请求的正文作为一条新笔记导入。

## 第一个 TypeScript 服务

请为现有的 muon 应用程序添加 SDK。使用 QuickJS 和 Node.js 服务进行构建时，需要版本为 Vite 8 或更高版本。

```bash
npm install -D muon-plugin-sdk
```

将创建 `services/echo.ts`。`interface` 是一个可以调用的方法，它定义了方法的参数、返回值类型以及相关的通知事件。`start` 会在每次服务启动时被调用，负责实现方法的逻辑以及处理结束相关的工作。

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

将 `muon.json` 添加到列表中。如果省略 `autostart`，则仅会在从屏幕获取数据时执行该操作。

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

构建包含服务的应用程序，然后执行生成出的启动器。

```bash
npx muon build --target linux-amd64
```

对于 Windows 系统，请指定 `windows-amd64` 或 `windows-i686`；对于 Android 系统，则指定 `android`，这样系统就会下载并安装生成的 APK 文件。在 CEF 开发期间，可以通过 `npx muon run` 或 `npx vite` 来执行相同的服务定义。在 Vite 中，服务的更改也会得到同步更新。详情请参考 [开发期间的启动与更新](#开发期间的启动与更新)。

在画面中，会先获取引用对象，然后再调用该对象；使用完毕后，就会释放该对象。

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

在 `validate` 模式下，按常规插件权限配置向调用方授予 `muon.services.*` 权限，并从 `muon:services` 导入 `acquire` 等函数。服务定义和界面的操作权限需要分别配置。

## 将 QuickJS 服务转换为 npm 项目

为了管理各个服务之间的依赖关系，需要在应用程序的 `muon.json` 中指定 `project` 和 `entry`。`project` 表示从 `muon.json` 所在目录开始的相对路径，而 `entry` 则是从该项目中的相对路径。如果只指定了 `entry`，那么 `muon.json` 的位置将作为基准点。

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

随 SDK 提供的示例包含了依赖关系说明、锁定文件信息、类型检查功能，以及 Vitest 的相关配置。您可以将这些示例复制到应用程序中安装的 SDK 目录内，然后在服务目录下进行测试。回到应用程序的根目录后，就可以使用相同的定义在 `npx muon run`、`npx vite dev`、`npx muon build --target linux-amd64` 等位置了。

```sh
mkdir -p services
cp -R node_modules/muon-plugin-sdk/examples/services/quickjs-project services/worker
cd services/worker
npm install
npm run typecheck
npm test
```

在 `tsconfig.json` 的 `compilerOptions` 部分，可以指定 `"strict": true`、`"lib": ["ES2022"]`、`"types": ["muon-plugin-sdk/service-globals"]` 这些依赖项。服务类型可以通过 `muon-plugin-sdk/services` 进行导入。构建工具会从项目中移除服务所使用的 npm 依赖项，并将它们合并到 JavaScript 代码中。请选择那些仅依赖 JavaScript 即可运行的依赖项。如果引入 Node.js 内置模块或原生插件等依赖项，那么在构建过程中将会出现错误。

## 获取启动和停止原因

每次启动新的服务运行实例时都会调用 `start(context)`。`context.startReason` 表示该实例的启动原因。运行期间若界面重新连接，仍由同一实例响应调用。

| 启动原因 | 触发条件 |
| --- | --- |
| `acquire` | 从画面中获取相关数据/信息 |
| `app-start` | 通过应用程序启动时的持续运行设置来开始运行。在 Android 系统中，这也包括设备在重新启动后，仍然使用相同的设置来开始运行的情况。 |
| `login-autostart` | 通过电脑的登录注册功能来启动程序 |
| `autostart-enabled` | 在操作过程中，将永久保留设置处于激活状态 |
| `development-update` | 正在开发中的服务更新 |

当停止操作开始的时候，`context.signal` 以及当前正在执行的调用的 `signal` 都会被取消。成功启动的 `stop(info)` 版本只会被调用一次，而它最初被接受的原因则是因为 `info.reason` 版本已经处于运行状态。在进行结束处理并保存文件时，请传递 `info.signal` 作为参数。如果成功获取了有效期，可以通过 `info.remainingMs` 来查看剩余的毫秒数。

| 停止原因 | 触发条件 |
| --- | --- |
| `reference-released` | 已经释放了最后一个引用对象。 |
| `app-exit` | 请求整个应用程序终止运行 |
| `session-ending` | PC 设备的用户会话已结束，或者已在 Android 设备上收到设备结束的通知。 |
| `development-update`、`development-exit` | 正在开发中的服务更新，或者开发任务的结束 |
| `execution-timeout` | 操作系统已通知服务其运行期限已到 |
| `host-stop` | 主机收到了一般的终止请求。 |

例如，可以在用户登录计算机时记录服务启动的时间，以及收到会话结束通知的时间。在这个示例中，我们将 `read-write` 指定为服务 `io.fs.data` 的参数。要测试登录时的服务启动情况，请启用服务的持续运行设置。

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

在 Windows 和 Linux 系统中，当会话结束通知被取消后，服务仍然会继续运行。而 Linux 系统中的会话通知则需要相应的桌面门户来接收。在 Android 系统中，负责运行的服务主机会处理接收到的通知。如果主机因崩溃或断电等原因而无法发送结束通知，那么 `stop` 就不会被调用。 [Windows 的关闭通知](https://learn.microsoft.com/en-us/windows/win32/shutdown/wm-endsession) [Linux 会话通知功能](https://flatpak.github.io/xdg-desktop-portal/docs/doc-org.freedesktop.portal.Inhibit.html) [安卓系统的关闭通知](https://developer.android.com/reference/android/content/Intent#ACTION_SHUTDOWN)

## 服务中的文件、HTTP 和本地服务器

对于每个服务，可以允许在 `muon.json` 中的 `io` 处执行相应的操作。屏幕上的权限不会被继承。以下示例表示：允许对专用域的读写操作、读取项目内的初始值、向单个源发送 HTTP 请求，以及通过回环方式进行等待。其中，源是指某种模式、主机名和端口的组合。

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

- 在 `context.fs` 中，`readBytes`、`writeBytes` 处理 `Uint8Array`，`readText`、`writeText` 处理 UTF-8 文本。文件名是存储区内的相对路径。默认存储区 `data` 由服务独占。写入时以原子方式替换文件，替换前若发生错误，原内容会保留。 可以使用 `mkdir`、`list`、`rename` 这些参数。单个文件的最大大小是 1 MiB。
- 会读取在 `context.fs.readBytes('initial', { area: 'assets' })` 中捆绑的初始值。`assets` 中的键代表逻辑名称，而值则代表项目内的文件。额外的区域则按照 `fs.directories` 中的方式，为每个区域指定一个 `{"path":"/absolute/path","access":"read"}` 形式的名称。`read-write` 区域还允许进行写入操作。而通用 API 则拒绝指向区域外部的路径或链接。

  在“返回初始值”这个方法的示例中，它会读取合并后的资产文件，并将服务专用的文件替换掉。`context` 是 `start` 的参数，`call` 则是公开方法的第一个参数。

  ```ts
  const initial = await context.fs.readBytes('initial', {
    area: 'assets',
    signal: call.signal,
  });
  await context.fs.writeBytes('state.bin', initial, { signal: call.signal });
  ```

- `context.http.request({ url, method, headers, body, responseType, signal })` 使用小写的名称来表示 `status`；同时返回 `headers`、`body`。默认情况下，正文数据采用二进制格式；如果采用 `responseType: 'text'` 格式，则转换为 UTF-8 文本格式。4xx 和 5xx 状态码也可以作为 HTTP 响应返回。重定向次数最多为 5 次，且重定向目标必须仅限于被允许的原源地址。在 HTTPS 协议中，系统会根据操作系统的安全设置来验证证书和主机名。每个请求和响应的正文大小均为 1MiB；同时处理的请求数量最多为 8 个。 `timeoutMs` 表示包含重定向的过期时间，默认值为 30000，指定范围则从 1 到 120000。

  该方法通过 GET 请求获取状态信息，如果状态为 200，则会将响应内容作为字符串返回。如果在方法声明中指定了 `errors: ['http-status']`，那么其他状态信息将被视为错误并在客户端显示错误提示。在测试时，请将 `url` 替换为实际的 API 网址，并将原始地址指定为 `io.http.origins`。当界面取消调用该方法时，所有使用相同 `signal` 参数的 HTTP 请求也会被取消。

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

- `context.server.listen({ name, port, fetch, websocket, allowedOrigins, bearerToken })` 会在 `127.0.0.1` 的端口 1025 到 65535 之间等待连接。`fetch` 会接收来自客户端的 `method`、`url`、`headers`、`body` 等请求信息，并返回相关的状态信息、头部数据、文本数据或二进制数据。 在使用 WebSocket 时，可以通过 `websocket.accept` 接收连接请求，然后通过 `message` 接收字符串或二进制数据。如果主机能够验证 Host 和 Origin 字段，并且指定了 `bearerToken`，那么还会进行身份验证操作。返回值的 `close()` 用于关闭连接。对于持续运行的服务，即使关闭界面后，连接仍然会保持，直到该服务被停止为止。

  接下来是 `start` 的主体部分。会直接返回 HTTP 请求体或 WebSocket 消息。如果继续调用 `curl --data hello http://127.0.0.1:43123/`，那么响应结果将是 `hello`。如果通过浏览器进行连接，请将其源地址指定为 `allowedOrigins`。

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

当使用设置了“Bearer”方式的令牌进行 HTTP 连接时，需要在 Authorization 头中指定 `Bearer <token>`。对于浏览器的 WebSocket 客户端来说，需要在子协议中指定 `muon.auth`，并将令牌转换为 Base64URL 格式，然后在字符串的开头加上 `muon.bearer.`。 [WebSocket 认证示例](local-server.md#从浏览器进行-websocket-身份验证)

当使用通用 API 时遇到错误，可以通过 `isServiceIoError(error)` 进行判断。如果 `error.code` 被禁止使用，则结果为 `permission-denied`；如果证书验证失败，则结果为 `tls-error`；如果正文内容过于冗长，则结果为 `size-limit`；如果超过时间限制，则结果为 `timeout`；如果操作被取消，则结果为 `cancelled`。对于直接调用 Node.js 标准库或原生代码的操作，会应用进程的 OS 权限限制。 Android 构建工具会在网络安全设置中反映那些为需要使用通信功能的服务授予了 `INTERNET` 权限，并允许发送明文数据的主机。 [安卓系统的通信权限](https://developer.android.com/develop/connectivity/network-ops/connecting) [安卓系统的网络安全设置](https://developer.android.com/privacy-and-security/security-config)

在 C ABI v3 中，操作从 `muon_service_context.io->request` 开始执行。例如，在 `fs.write` 中，会将区域和路径以 JSON 格式传递，而内容则通过二进制缓冲区进行传输。完成回调会在服务调度器中被调用一次。结果缓冲区仅在回调期间有效。而在 C++20 中，`muon_service_io_cpp.h` 中的 `muon::request_service_io` 负责返回具有所有权的结果，而 `cardio` 则可以在循环体内等待结果。 在 SDK 的 `examples/services` 部分，有一个示例展示了如何分别使用 C 语言和 TS 语言来实现保存结束数据、对外提供 HTTP 服务以及处理本地服务器相关功能。

## 引用与自动启动

在画面能够保持引用状态期间，服务将继续运行。如果启用自动启动功能，那么每个主机都会为相应的服务拥有一个持续的引用。

当 QuickJS 服务接收到需要持续执行的任务时，可以调用 `const release = context.retainWork!()`。当任务完成或发生失败时，请调用 `release()`。如果承担了多个任务，那么同一个服务将持续运行，直到所有任务都被释放为止。此设置仅对当前执行的时代有效。是否支持此功能可以通过 `context.retainWork` 来查看。

| 操作 | 对服务的影响 |
| --- | --- |
| `acquire(id)` | 获取该特定于调用的引用，如果需要的话，则等待调用完成。 |
| `handle.release()` | 只释放那个引用节点。即使重复操作，也不会减少其他引用节点的数量。 |
| 页面被删除，与用户界面的连接也已断开。 | 收回该页面的引用信息以及等待启动的状态。 |
| `setAutostart(id, true)` | 保存“ON”状态，并设置一个永久的引用。 |
| `setAutostart(id, false)` | 保存 OFF 状态，仅保留持续引用的功能。 |
| 最后一次释放引用权限 | 正在开始处理服务的终止操作。 |

`muon.json` 中的 `autostart: true` 是默认设置。用户修改的值会被优先保留，并在下次启动时继续生效。即使反复设置相同的值，引用数量也不会发生变化。即使设置为“关闭”状态，如果其他页面仍然引用了该页面，那么该页面仍然可以正常运行，之后也可以再次获取该页面中的数据。

`setAutostart()` 的完成意味着所有的设置已保存，并且对常驻引用的配置也已完成相应的修改。此时并不需要等待启动或停止操作的完成。`release()` 同样也需要等待引用被释放之后才能继续操作。屏幕上的开关和运行状态可以分别进行查看。

```ts
const watcher = await services.watchState('echo', state => {
  checkbox.checked = state.autostart;
  status.textContent = `${state.state}: ${state.error}`;
});
await services.setAutostart('echo', checkbox.checked);
// When this panel is no longer used:
await watcher.close();
```

`getState(id)` 和 `watchState(id, listener)` 不会增加引用次数。 状态包括 `state`、`autostart`、`resident`、`clientReferences`、`generation`、`revision`、`error` 这些选项。 `state` 可以是 `stopped`、`starting`、`running`、`stopping`、`failed` 中的任何一个。`generation` 是每次执行时的标识符，`revision` 则是已保存设置的修订号，两者都被视为字符串进行处理。如果监控出现延迟，系统会通知用户最新状态，因此这些记录并不包含所有转换过程的完整历史记录。

当服务结束时，该世代的手柄将变得无效。若要重新使用，需要通过 `acquire()` 获取新的手柄。启动失败后，系统不会自动重试。请先检查状态原因，然后再尝试获取手柄。即使将手柄赋值给 JS 变量，也不会增加引用数量；请不要仅以垃圾回收作为释放手柄的契机。

## 方法、回调和事件

当需要将类型定义与界面一起共享时，会将 `defineServiceInterface()` 的声明放在一个与实现独立的 TS 文件中。在界面中，可以使用 `bindServiceClient(interfaceDefinition, handle)` 来实现运行时类型的匹配，以及参数、返回值及事件的静态类型定义。而原生的处理操作则仍然由调用方负责处理。

对于整数类型，使用 `int64` 和 `uint64` 时，应使用 `bigint`；使用 `bytes` 时，应使用 `Uint8Array`。还可以处理字符串、真值、32 位整数、浮点数这些类型。与类型定义不匹配的值将被拒绝。方法特有的错误代码被列在 `errors` 中；在 JS/TS 的实现中，会抛出带有 `code` 和 `message` 的错误。

可以通过 `call(method, args, { signal })` 来取消某个方法。在 JS/TS 中，方法的第一个参数包含了调用信息，而 `signal` 则用于确认是否要取消该方法的执行。请实现与取消操作相关的 I/O 处理，并在方法停止执行时释放已占用的资源。

在公开方法 `returns` 中，需要写明当 `Promise` 被解决时的值的类型。请修改第一个 `echo` 服务的 `start`，将其改为如下形式，并在 `io.fs.data` 处指定 `read-write`。由于实现会返回 `Promise<string>`，因此在接口中应声明为 `returns: 'string'`。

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

在写入完成后，画面上的 `await handle.call('echo', ['Hello'])` 会返回 `'Hello'` 的结果。如果写入失败，可以通过画面的 `try`/`catch` 板块来查看错误信息。

这些参数相关的函数，实际上是一种回调机制，仅在父方法完成之后才会被调用。在父方法完成或被取消后，这些参数将无法被保留或使用。对于持续性的通知，应该使用事件来进行传递。服务端通过 `start` 来传递通知给 `context.emit(name, value)`，而客户端则通过 `handle.subscribe(name, listener)` 来订阅这些通知。

```ts
const subscription = await handle.subscribe('progress', async value => {
  console.log(value);
});
// When the listener is no longer needed:
await subscription.close();
```

这些事件会在同一订阅范围内依次被处理。订阅本身并不包含额外的生存引用信息。当订阅被释放、连接断开或通知延迟时，订阅就会终止，而 `subscription.closed` 则会被用作终止的原因，或者通过 `undefined` 来解决问题。

## 使用 C/C++ 实现

可以从公开的 SDK 中创建用于服务的原型代码。

```bash
npx muon-plugin init native/echo --kind service --name echo --language c
npx muon-plugin build native/echo/muon-plugin.build.json --target linux-amd64 --out artifacts/echo
```

生成的 `service.c` 或 `service.cpp` 会使用公共头部信息 `muon_service_api.h` 进行展示。需要从 `muon_get_service_factory()` 处公开工厂接口以及相关的接口，并实现启动、方法调用、取消和停止等操作。关于 ABI 的注释中，还提到了参数以及完成回调的归属问题。在异步处理完成之前，请不要释放实例或回调相关的资源。

我们将使用相同的源代码为所需的目标版本进行构建，并将成果文件标记为 `muon-plugin.json`。服务相关的成果文件需要与页面相关的插件成果文件进行区分处理。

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

OS 固有的处理功能需要分别针对各个目标平台进行实现。而服务 API 本身则无需依赖 CEF 或 JNI，可以使用相同的 C99 和 C++20 标准源代码。SDK 中的 `examples/services/native-echo.c` 部分展示了如何公开方法的示例。对于使用已编译好的原生成果来构建应用程序的情况，就不需要使用原生编译器了。

如果通过应用程序来构建源代码，那么应该将 SDK 的构建设置指定到 `source` 而不是 `artifact` 中。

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

`source` 和 `artifact` 不能同时被指定。如果使用了 `source`，可以根据需要同时指定用于交叉编译的 `sysroot` 路径。这些路径都是以 `muon.json` 目录为基准来解析的。请准备好 SDK 以及目标平台的构建环境。关于构建方式及依赖库的声明，请参考 [SDK 指南](muon-plugin-sdk.md#makecmake-和自定义构建) 文档。

## 使用 Node.js 实现

Node.js 服务与 QuickJS 使用相同的 `defineService()` 和界面 API。每个服务各有一个 Node.js 子进程。关闭界面后，服务仍按引用规则继续运行。

在服务项目中，需要安装 `package.json` 这个包，同时还需要安装所使用的 npm 包。例如，可以像下面这样创建 `services/worker/package.json` 这个包。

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

请将 SDK 中的 `examples/services/node-files.ts` 和 `node-greeting.txt` 复制到该项目内，并将以下配置添加到 `muon.json` 中。这个示例会使用 Node.js 的文件 API 来读取资源，并公开 `greet` 方法。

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

`project` 以 `muon.json` 目录为基准进行定位，`entry` 则以该项目为基准进行定位。入口文件和本地源代码都存放在项目中。`autostart` 以及字符串的 `config` 部分与其他实现方式保持一致。在 Node.js 中，不需要指定 `artifact`、`source`、`plugins` 这些参数。 在包含 Android 的版本中，如果指定了 `runtime: "node"`，那么相关的服务将会被识别出来，从而导致构建失败。

TS 会被转换为 ES 模块格式，同时保留原有的相对目录结构和资源文件。可以使用以 `import.meta.url` 为基准的文件加载方式。在运行时，还会自动加载相关的 npm 依赖项和间接依赖项，因此请确保在目标操作系统上已预先安装这些依赖项。如果缺少必要的包，则构建过程将会失败。在 muon 的构建过程中，不会执行与 `npm install` 或相关脚本相关的操作。

muon 会准备一款符合所有服务的 `package.json` 中的 `engines.node` 以及 muon 相关要求的 Node.js 版本。如果某些条件无法同时满足，系统会提示相应的项目及版本限制问题。

正常停止时，系统会等待正在执行的方法和回调完成清理，并等待服务的异步 `stop()` 完成。示例将最后一个名称保存到传给 `start` 的 `context.dataDirectory` 中。该目录是服务专用的持久化数据区。启动和停止的超时时间各为 10 秒。超时、子进程异常退出或通信中断都会报告失败。

## 从 QuickJS 调用原生代码

请明确告知 QuickJS 服务中的 `plugins` 模块，允许使用的插件和函数。这些插件应该是通过 [公开 SDK](muon-plugin-sdk.md) 工具创建的常规 C/C++插件。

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

在该服务中，可以使用 `import { increment } from 'muon:counter'`，并通过 `await increment(41)` 进行调用。在 `native` 中，可以指定与常规插件相同的 `source`、`manifest`、`package` 中的任意一种。TS 的模块化声明由插件开发者负责提供。在 SDK 中的 `examples/services/quickjs-native.ts` 和 `counter.d.ts` 就是具体的使用示例。

服务不会继承界面的插件权限。多个服务使用同一插件时，应共用构建产物和配置，并可按服务分别限制函数权限。不支持原始指针类型。服务通信中的字符串可包含 NUL，但插件 ABI 的 C 字符串不可包含 NUL。停止时必须释放原生端的长期回调和函数代理。

## QuickJS 运行环境

每个服务都拥有独立的 JS 运行环境。除了标准的 JS 功能之外，还可以使用 `setTimeout`、`clearTimeout`、`console` 等模块。如果需要进行类型声明，则可以添加 `import type {} from 'muon-plugin-sdk/service-globals'` 模块。

DOM、`window.muon`、Node.js 的内置模块 `fetch`、`setInterval` 是不被提供的。与文件进行通信时，可以使用各服务所允许的公共 API。构建工具会将服务及相关模块整合到一个单独的 JS 文件中，并将声明好的资源文件与服务一起进行分发。

在 SDK 的 `quickjs-project` 中，通过 npm 包 `base64-js` 将二进制文件转换为 Base64 字符串格式。如果您要在自己的服务中使用这些文件，请确保在服务的项目中执行 `npm install base64-js` 操作。 [base64-js 的 API 接口](https://github.com/beatgammit/base64-js#methods)

```ts
import { fromByteArray } from 'base64-js';

const bytes = Uint8Array.of(0, 128, 255);
console.log(fromByteArray(bytes)); // AID/
```

关于如何读取文件、发送 HTTP 请求，以及通过 HTTP 和 WebSocket 进行响应的示例，都可以在 [服务中的文件、HTTP 和本地服务器](#服务中的文件http-和本地服务器) 中找到。

当前的上限为 JS 包 8 MiB、JS 堆 64 MiB、栈 1 MiB。单次 JS 执行最多 2 秒，启动和停止各限 10 秒。异步 I/O 等待时间与 JS 占用 CPU 的执行时间分开计算。超出限制或发生运行错误时，系统会报告服务失败。如果原生代码无法停止或进程异常退出，同一进程中的其他服务也会受到影响。

## 开发期间的启动与更新

在 CEF 中，可以使用与分发版本相同的 `services` 配置，通过 `npx muon run` 来启动本地界面和服务。在使用 muon 的 Vite 插件的项目中，则需要通过 `npx vite` 来启动界面和服务。如果服务启动失败，系统会显示错误信息，同时也会使界面无法正常显示。

Vite 负责监控服务的源代码、资产、配置、npm 依赖项，以及原生构建过程的输入和输出结果。当准备好新的配置后，需要重新启动整个服务，并重新加载页面。在页面初始化过程中，请重新获取服务的相关信息。所有不受此次更改影响的服务也需要被重新启动，原有的处理函数也会失效。`muon run` 这个版本并不包含这种更改监控功能。

HMR 是 Vite 的模块热替换功能，可以更新发生变化的模块而无需重新加载整个页面。只更新界面时，HMR 不会重启服务宿主。但如果页面销毁导致非常驻服务失去最后一个引用，服务仍会正常停止。只要存在常驻服务，关闭界面后开发命令就会继续等待。调用 `muon.browser.shutdown()`、退出 Vite 或中断开发命令，都会结束整个开发环境，包括其中的服务。

在构建过程中出现失败时，旧版本的服务仍会继续运行，下次编辑时将会重新尝试更新操作。如果启动或停止失败，系统会显示诊断信息，用户可以在修正后再次尝试编辑操作。不过，此时无法再次使用旧版本的控制台。连续的编辑操作会依次处理，而那些因更新或终止而不再使用的进程和配置则会被回收。

用于开发的配置文件和服务数据会被从分发应用程序中分离出来。在重新启动服务或用户界面时，会保持自动启动的设置；而当开发命令结束时，该会话的所有设置和数据都会被清除。在开发过程中，不会记录操作系统的登录信息。在 Android 平台上，可以使用原生代码或 QuickJS 进行构建，但无法支持对终端的开发启动功能，也无法使用 Vite 进行实时预览。

## 桌面端界面与登录时启动

在 PC 上，服务是在与用户界面不同的进程中运行的。即使关闭所有窗口，只要仍然存在持续性的引用，服务仍然会继续运行；再次打开应用程序后，可以重新连接到同一运行实例。`muon.browser.close()` 会关闭窗口，而 `muon.browser.shutdown()` 则会终止包含服务的整个应用程序。通过显式终止方式，可以保留自动启动的设置，并将其应用到下一次正常的启动过程中。

`muon.environments.getAutostart()` 和 `setAutostart()` 负责处理登录时 UI 的自动显示功能。而服务层面的设置则通过 `muon.services.setAutostart()` 进行单独配置。即使 UI 的自动显示功能被关闭，只要某个服务的自动启动功能处于开启状态，那么登录后的相关设置仍然会被保留。这些机制不会在用户会话结束之后继续运行，而是作为操作系统守护进程或 Windows 服务持续运行。

## Android 运行条件

在 Android 系统中，各种服务会在与 UI 不同的进程中运行。每个服务都可以指定其执行的任务类型，以及执行过程中需要显示的通知。例如，用于与连接设备通信的服务可以这样配置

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

请将这个 `android` 添加到 `services.<id>` 中。请选择与实际功能相匹配的类型，并确保该类型满足所需的权限和执行条件。此外，`specialUse` 中还需要包含用于说明用途的 `specialUseSubtype`。关于可以声明的类型和条件的详细信息，请参考 [Android 中的服务类型列表](https://developer.android.com/develop/background-work/services/fgs/service-types)。

正在运行的服务也会根据类型受到 Android 运行时限制的影响。 [前场服务的休息时间](https://developer.android.com/develop/background-work/services/fgs/timeout)

根据默认设置，在服务启动时，会激活所有已声明可用的功能，并显示相关通知。如果需要根据处理情况来切换功能，可以在 `services.<id>.android.foregroundMode` 处指定 `"on-demand"` 的值。通过此设置，可以从界面直接连接到服务并查询其状态。当服务要求以前台模式运行时，会显示相关通知。

在 QuickJS 服务中，当用户在屏幕上授予权限后，在打开输入界面之前，会调用 `await context.android.setForegroundServiceTypes(['connectedDevice'])` 函数。如果同时使用后置摄像头，则需要在声明中添加 `camera`，并将当前执行的类型更新为 `['connectedDevice', 'camera']`。当停止使用 USB 设备时，调用 `['camera']` 函数；当关闭所有输入界面后，则传递 `[]` 参数。如果传递的是空数组，则通知将消失。如果 Android 无法满足额外的权限或启动条件，那么调用将会以 `permission-denied` 方式失败。 [启动 Android 前景服务的条件](https://developer.android.com/develop/background-work/services/fgs/launch)

关闭屏幕的操作与操作系统导致的应用程序整体停止是不同的。在 Android 系统中，如果通过“活动应用程序”来停止某个应用程序，那么整个应用程序将会终止，而且也不会有终止回调函数被调用。muon 则不会因为引用数量的问题而引发操作系统的停止。 [由用户自行进行停止操作的相关规定](https://developer.android.com/develop/background-work/services/fgs/handle-user-stopping)

从 Android API 30 起，服务宿主启动时会读取操作系统的退出记录，并通过 `getState()` 和 `watchState()` 的 `lastHostExit` 字段返回。可获取退出原因 `reason`、系统原因代码 `reasonCode` 和退出时间 `timestampMs` 等。时间为十进制字符串，表示从 Unix 纪元起经过的毫秒数。无法获取系统记录时，以及在 API 29 及更早版本和 PC 上，该值为 `null`。 [ApplicationExitInfo 的规范说明](https://developer.android.com/reference/android/app/ApplicationExitInfo)

该信息代表了整个服务主机在过去某个时刻的终止情况。在同一台主机上运行的服务会返回相同的记录，而各个服务是否在该时刻处于运行状态则不一定。关于当前的服务运行状况及失败原因，请继续参考 `state` 和 `error` 中的信息。

```ts
const state = await window.muon.services!.getState('echo');
if (state.lastHostExit) {
  console.log(state.lastHostExit.reason, state.lastHostExit.timestampMs);
}
```

### 设备重启后自动启动

安装完成后，只需打开应用程序一次，在设备重启后，即可通过首次解锁来自动启动该服务。默认情况下，muon 会使用 `services.<id>.autostart` 作为初始值（如果未指定则默认为关闭状态），而 `muon.services.setAutostart(id, enabled)` 则决定了服务是开启还是关闭状态。如果所有服务都处于关闭状态，那么该服务将不会启动。如果服务处于开启状态，且符合 Android 系统的启动条件，那么该服务会在打开应用程序界面之前开始运行。 之后，即使再次打开屏幕或收到启动通知，已经启动的服务仍然会持续运行在相同的版本上。 [启动通知的规格/方式](https://developer.android.com/reference/android/content/Intent#ACTION_BOOT_COMPLETED) [安装后首次启动时](https://developer.android.com/develop/background-work/services/alarms)

在 muon 生成的 APK 中，只要指定了其中一种服务类型，该服务的启动就会被推迟，直到应用程序的界面显示出来为止。 [根据 Android 版本进行启动限制设置](https://developer.android.com/about/versions/15/changes/foreground-service-types)

| 设备操作系统 | 无法从启动通知开始运行的类型 |
| --- | --- |
| 从 Android 14 版本开始 | `microphone` |
| 从 Android 15 版本开始新增该功能。 | `camera`、`dataSync`、`mediaPlayback`、`mediaProjection`、`phoneCall` |

对于其他类型的服务来说，如果缺少获取位置信息等必要的权限，Android 系统可能会拒绝启动这些服务。而 muon 则会将相关服务的启用状态保持开启状态，并将原因记录到 `getState(id)` 的 `error` 中。其他服务则会根据各自的条件进行启动。如果用户授予了必要的权限，那么处于保留状态的服务就可以在重新打开或返回屏幕时再次尝试启动。 [从后台启动的条件](https://developer.android.com/develop/background-work/services/fgs/restrictions-bg-start) [构建时添加的权限与运行时授权](android.md#构建时添加的权限与运行时授权)

如果用户强制关闭了应用程序，那么就需要重新打开该应用程序了。从 Android 13 开始，当用户将应用程序在后台运行的电池消耗设置为“限制”时，Android 会暂停发送启动通知，直到有其他原因导致应用程序再次被激活为止。 [在解除强制停止后进行的播放情况](https://developer.android.com/reference/android/content/Intent#ACTION_BOOT_COMPLETED) [禁止使用电池](https://developer.android.com/about/versions/13/behavior-changes-13#battery-resource-utilization)
