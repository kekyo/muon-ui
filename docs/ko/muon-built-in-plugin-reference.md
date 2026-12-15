# muon 내장 플러그인 레퍼런스

이 장에서는, 플러그인의 이름 공간과 함수 경로를 더 쉽게 이해할 수 있도록, API를 `window.muon.*` 형식으로 표기하고 있습니다.
이는 `plugin.mode: "simple"`에서 실제로 공개되는 객체 계층도입니다.
지정된 `validate` 모드에서는, 해당 가상 모듈에서 함수를 임포트하여 사용합니다.

Android의 WebView 백엔드는, 이 장에서 설명된 데스크톱 API의 일부만을 공개합니다. Android에서 사용할 수 있는 함수들과 플랫폼에 특화된 동작들에 대해서는 [Android WebView 백엔드의 제약 사항](./limitation.md#android-webview-백엔드)과 [안드로이드 가이드](./android.md#설정과-muon-api)를 참조하시기 바랍니다. 공개되지 않는 함수들은 no-op로 대체되지 않습니다.

예를 들어, `window.muon.executor.spawn`은 `plugin.plugins[].imports` 또는 Vite`pluginAccess.plugins[].imports`을 통해 `muon.executor.spawn`를 허용한 후, `muon:executor`에서 `spawn`을 임포트합니다.

```ts
import { spawn } from "muon:executor";
```

## CEF 버전의 HTTP 및 WebSocket 서버

`window.muon.server.createServer(options)`는, 생성된 페이지에 속하는 loopback 서버를 생성합니다. validate 모드에서의 import 원본은 `muon:server`이며, 필요한 권한은 `muon.server.createServer`입니다. HTTP는 Fetch 형식으로 처리되며, WebSocket은 연결 핸들러를 통해 처리됩니다. 임의의 Bearer 인증을 지정할 수 있으며, MCP의 공개에도 사용될 수 있습니다. Android에서는 지원되지 않습니다. [구동 예시, 인증, 수명, MCP 연동](./local-server.md)

## 알림 및 Android 전용 기능

Android, Windows, Linux에서의 로컬 알림은 `muon.notifications`을 통해 조작됩니다. Android의 시스템 바, 알림 권한 및 채널, OS 설정 화면은 `muon.android`에 있습니다. CEF 버전에서는 `muon.android`을 공개하지 않습니다.

| simple 모드의 네임스페이스 | validate 모드에서의 임포트 원인 | 용도 |
| --- | --- | --- |
| `window.muon.notifications` | `muon:notifications` | 알림의 게시, 취소, 작업 이벤트 |
| `window.muon.android.systemBars` | `muon:android.systemBars` | 시스템 표시줄과 안전 영역 |
| `window.muon.android.notifications` | `muon:android.notifications` | Android 알림 권한 및 채널 |
| `window.muon.android.settings` | `muon:android.settings` | 앱 관련 OS 설정 화면 |

알림 API는 `notifications.enabled: true`에서 빌드된 앱에만 포함됩니다. 또한, 해당 함수가 허용되어야 합니다. validate 모드에서는, 예를 들어 `muon.notifications.post`를 `imports[].allow`으로 지정합니다. 알림을 비활성화하려는 경우, 알림 함수의 import와 관련 설정도 삭제해야 합니다. [통지 메시지의 빌드 설정](./muon-json-reference.md#notifications-키)

### 공통 알림 API

| 함수 | 반환값 | 동작 |
| --- | --- | --- |
| `post(options)` | `Promise<void>` | 동일한 앱 내의 `id`을 지정하여 게시하거나 업데이트합니다. |
| `cancel(id)` | `Promise<void>` | 지정된 알림을 취소합니다. 존재하지 않는 ID도 성공적으로 처리됩니다. |
| `getCapabilities()` | `Promise<MuonNotificationCapabilities>` | 환경이 어떤 기능을 가지고 있으며, 그 기능을 사용하는 이유는 무엇인지 알아내는 것입니다. |
| `getStatus(category?)` | `Promise<MuonNotificationStatus>` | 현재의 게시 가능 여부를 확인합니다. |
| `watchEvents(listener)` | `Promise<MuonNotificationWatcher>` | 이 페이지에서 새로 받은 조작들을 구독합니다. |
| `getPendingEvents()` | `Promise<readonly MuonNotificationEvent[]>` | 받지 못한 이벤트들을 오래된 순서대로 가져옵니다. 단, 가져온 이벤트들은 삭제되지 않습니다. |
| `acknowledgeEvent(eventId)` | `Promise<void>` | 처리된 이벤트를 수신했는지 확인한 후, 아직 수신되지 않은 이벤트들을 목록에서 삭제합니다. |

`post()`의 필수 항목은 문자열의 `id`, `title`, `body`입니다. `category`는 용도를 나타내는 식별자이며, 생략될 경우 `notifications.defaultCategory`을 사용합니다. Android에서는 등록된 채널과 연동됩니다. CEF에서는 원하는 용도를 선택할 수 있으며, Android용 채널 설정은 필요하지 않습니다.

```ts
import { getCapabilities, post } from "muon:notifications";

const capabilities = await getCapabilities();
await post({
  id: "order-42",
  title: "Order ready",
  body: "Your order is ready to collect.",
  category: "orders",
  data: { orderId: 42 },
  ...(capabilities.actions.state === "supported"
    ? { actions: [{ id: "view", title: "View order" }] }
    : {}),
});
```

`id`과 `category`는 각각 최대 128개의 값을 저장할 수 있으며, `title`은 최대 1024개의 값을 저장할 수 있습니다. `body`는 최대 4096개의 UTF-16 코드 단위를 저장할 수 있습니다. `body`에는 빈 문자도 포함될 수 있습니다. `data`에는 JSON 형식으로 표현할 수 있는 값을 전달할 수 있습니다. 최대 크기는 UTF-8로 16 KiB이며, 깊이는 64입니다. 생략된 경우의 이벤트 데이터는 `null`입니다. 함수나 순환 참조는 저장될 수 없습니다. `actions`는 최대 3개까지 가능하며, 각 `id`와 `title`은 최대 128개의 코드 단위로 구성된 문자열입니다. 작업 ID는 알림 내에서 중복될 수 없습니다.

`post()`는 암묵적으로 권한을 요구하지 않습니다. 무효화가 감지된 경우, 안드로이드에서 등록되지 않은 카테고리를 지정한 경우, 지원되지 않는 추가 버튼을 지정한 경우에는 Promise를 거부합니다. 성공은 OS에 대한 요청이 완료된 것을 의미하지만, 배너의 표시나 사용자의 확인은 보장되지 않습니다. OS의 알림 방지 및 저장 정책도 적용됩니다. [안드로이드의 알림 권한](https://developer.android.com/develop/ui/views/notifications/notification-permission) [Linux 알림 사양](https://specifications.freedesktop.org/notification/latest/)

`getCapabilities()`의 각 항목들은 `{ state, reason }`입니다. `state`은 `supported`, `unsupported`, `unknown` 중 하나이며, 설명이 필요 없는 `reason`은 `null`입니다.

| 항목 | 확인 기능 |
| --- | --- |
| `interaction` | 실행 중인 앱에 대한 알림 전송 기능 |
| `launch` | 종료된 앱의 실행 및 조작 처리 |
| `persistence` | 일반적인 프로세스가 완료된 후에 알림을 유지하는 기능입니다. |
| `actions` | 이름이 표시된 추가 버튼 |
| `appStatus` | 앱 전체의 게시 가능 여부를 확인하기 |
| `categoryStatus` | 용도별로 분류된 OS 설정 정보를 가져오기 |

기능에 대한 지원과, 현재의 게시 가능 여부는 별개의 문제입니다. `getStatus()`은 `app`와 `category`을 반환합니다. 게시 가능 여부를 나타내는 `state`는 `enabled`, `disabled`, `unknown`입니다. 매개변수를 생략한 경우, `category`은 `null`가 됩니다. 이 경우, 기본적으로 정의된 분류는 검색되지 않습니다. 분류를 지정한 경우, 그 `id`도 함께 반환됩니다. Linux에서는 전체 및 분류별로 상태를 확인할 수 있지만, Windows에서는 분류별로 상태를 확인할 수 없습니다. 그래서 `unknown`와 같은 값이 나타날 수도 있습니다. `unknown`를 허용된 값으로 해석하지 마세요.

### 알림 이벤트와 수신 확인

이벤트의 경우, `{ eventId, id, type, actionId, data }`입니다. 일반적인 알림을 클릭할 때는 `type: "activate"`와 `actionId: null`이 반환되며, 추가 버튼을 클릭할 때는 `type: "action"`와 같은 작업 ID가 반환됩니다. `"default"`이라는 작업 ID도 일반적인 클릭과 구별됩니다. `data`은 작업이 수행된 시점의 값입니다.

구독을 시작한 후, 수신된 메시지 목록을 확인하여 `eventId`에서 중복된 메시지를 제거해 주세요. 콜백이 정상적으로 완료되더라도 자동으로 수신 확인이 이루어지지 않습니다. 앱의 처리가 완료된 후에 `acknowledgeEvent(eventId)`를 호출합니다. 앱의 처리와 수신 확인 사이에 프로세스가 종료된다면, 다시 배송이 이루어집니다. 따라서 주문이 확정되는 등 중복된 작업을 수행할 경우, 저장된 `eventId`을 사용하여 앱 측에서 중복을 방지하는 조치가 필요합니다.

`watchEvents()`은 기존의 이벤트를 다시 전송하지 않고, 새로운 이벤트만을 알려줍니다. 리스너는 구독할 때마다 순서대로 호출됩니다. 반환값인 `close()`를 사용하여 해제할 수 있으며, 페이지를 삭제해도 해제됩니다. 해제하더라도 알림과 미수신된 이벤트는 남아 있습니다. 여러 페이지에 동일한 이벤트가 도달할 수 있으며, 수신 확인은 앱 전체에 적용됩니다. 이미 시작된 콜백은 취소되지 않습니다.

저장할 수 있는 최대 개수에는 한계가 있습니다. 아직 처리되지 않은 게시물과 받지 못한 이벤트는 총 256개까지 저장될 수 있습니다. 이 숫자가 다 차면 새로운 게시물은 받아들여지지 않습니다. 아직 처리되지 않은 게시물의 경우, 게시된 후 30일이 지나면, 받지 못한 이벤트의 경우도 수신된 후 30일이 지나면 유효하지 않게 됩니다. OS나 사용자가 알림을 삭제했다고 해서 그 자리에 있는 자리를 해제시키지는 않습니다. 그러므로 더 이상 필요하지 않은 ID는 `cancel()`을 사용하여 삭제해야 합니다. 같은 ID를 계속 사용하는 경우, 처리되지 않은 이전 게시물들은 무효가 되고, 이미 수신된 이벤트는 그대로 유지됩니다. 오래된 게시물에 대한 늦은 조작으로 인해 새로운 이벤트가 생성되지 않습니다.

Linux에서는 업데이트 중에 기존의 알림과 새로운 알림이 동시에 표시될 수 있습니다. OS에 저장된 알림과 로컬에 저장된 알림을 모두 처리하는 것은 하나의 단일한 프로세스가 아닙니다. 안드로이드의 APK 업데이트 경우, OS는 기존의 알림을 삭제할 수 있으며, 자동으로 다시 알림을 보내지는 않습니다. 같은 앱 ID와 데이터를 유지하는 업데이트의 경우, 이미 저장된 미수신 알림을 가져올 수 있습니다. 앱을 삭제하거나 데이터를 삭제해도 해당 알림은 유지됩니다. [안드로이드의 패키지 변경 및 알림 삭제](https://android.googlesource.com/platform/frameworks/base/+/1cdfff555f4a21f71ccc978290e2e212e2f8b168/services/core/java/com/android/server/notification/NotificationManagerService.java#2010)

CEF의 시작 조건과 업데이트/삭제 절차에 대해서는 [배포 시 알림 등록](./package-install-location-advanced-topics.md#배포-시-알림-등록)을 참조하시기 바랍니다.

### Android 시스템 표시줄과 안전 영역

| 함수 | 반환값 | 동작 |
| --- | --- | --- |
| `configure(options)` | `Promise<void>` | 위쪽과 아래쪽의 버튼 표시, 아이콘의 색상, 콘텐츠의 배치 방식 등을 지정해야 합니다. |
| `getState()` | `Promise<MuonAndroidSystemBarsState>` | 요구된 값`requested`과 OS에서 보고된 값`actual`을 가져옵니다. |
| `getInsets()` | `Promise<MuonAndroidSystemBarsInsets>` | 첫 번째 화면 정보를 기다린 후, 현재의 여백을 가져옵니다. |
| `watchInsets(listener)` | `Promise<MuonAndroidInsetsWatcher>` | 첫 번째 회와 그 이후의 여백 변화에 대한 정보를 구독합니다. `close()`을 눌러 구독을 해제할 수 있습니다. |

`configure()`은 부분적인 업데이트입니다. `statusBar`와 `navigationBar`에 `visible`와 `icons: "light" | "dark"`를 지정하고, 생략된 값들은 그대로 유지됩니다. `contentLayout`은 `safe-area` 또는 `edge-to-edge`입니다. 일치하지 않는 항목이나 잘못된 값은 거부되며, 전체 요청은 부분적으로만 적용됩니다. API 24·25에서는 탐색 바의 진한 색상 아이콘을 지정할 수 없습니다.

`requested`는 앱이 요청하는 값이며, 사용자가 스와이프로 화면을 일시적으로 표시할 때도 변하지 않습니다. `actual`는 Android의 공개된 API가 보고하는 값입니다. 초기화 전에는 각 버튼의 `visible`과 `icons`가 `null`가 됩니다. 이 값은 화면상에서의 그림자를 측정한 값이 아니라, 화면을 일시적으로 “비표시” 상태로 만드는 경우에 사용되는 값입니다. API 29 이전의 경우, AndroidX의 Insets 정보를 기반으로 한 근사값도 포함됩니다. [WindowInsets.isVisible](https://developer.android.com/reference/android/view/WindowInsets#isVisible(int)) [Android의 InsetsController](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/core/java/android/view/InsetsController.java)

`browser.enterFullscreen()`은 위아래 부분을 숨깁니다. `exitFullscreen()`는 위아래 부분을 표시하라는 요청으로, 이 상태는 공유됩니다. 이러한 조작들은 아이콘의 색상이나 배치 방식을 변경하지 않습니다. `configure()`이 완료된다는 것은 해당 요청이 적용된 것을 의미하며, OS 애니메이션이 끝난 것을 의미하지는 않습니다.

Insets는 화면의 가장자리에서의 거리를 나타내며, `top`, `right`, `bottom`, `left`를 CSS 픽셀 단위로 반환합니다. `systemBars`는 현재 표시되고 있는 부분을 나타냅니다. `displayCutout`는 노치나 다른 모서리 부분을 나타냅니다. `systemGestures`는 제스처 예약 영역을 나타냅니다. `ime`는 소프트웨어 키보드를 나타냅니다. `safeArea`는 바와 커트아웃 영역 사이의 최대값입니다. 키보드와 제스처 영역은 자동으로 합산되지 않습니다.

`safe-area`에서는 네이티브 측이 안전한 영역을 확보하게 되며, 웹 측의 추가 여백인 `contentSafeArea`는 0이 됩니다. `edge-to-edge` 방식에서는 웹쪽에서 배치됩니다. CSS 변수인 `--muon-safe-area-top`, `--muon-safe-area-right`, `--muon-safe-area-bottom`, `--muon-safe-area-left`는 `contentSafeArea`와 호환되며, 회전이나 확대/축소와 같은 동작에 의해 업데이트됩니다. 안드로이드 버전에서는, 이 변수와 동일한 여백을 CSS의 `env(safe-area-inset-*)` 태그를 사용하여 중첩시키지 마세요.

```css
.app-controls {
  padding: var(--muon-safe-area-top, 0px)
    var(--muon-safe-area-right, 0px)
    var(--muon-safe-area-bottom, 0px)
    var(--muon-safe-area-left, 0px);
}
```

시작 시의 배치 및 바 설정에 대해서는 [안드로이드 가이드](./android.md#시스템-표시줄과-안전-영역)을 참조하시기 바랍니다.

### Android 알림 권한 및 채널

| 함수 | 동작 |
| --- | --- |
| `getCapabilities()` | 안드로이드에 특화된 `channels`의 대응 상황을 확인합니다. |
| `ensureChannel(options)` | 채널을 등록하고, 운영체제에 저장된 설정을 반환합니다. |
| `getChannel(id)` | 현재의 채널 설정을 반환합니다. 등록되어 있지 않다면 `null`을 반환합니다. |

통지 권한은 `muon.permissions.getState("notifications")`에서 확인할 수 있으며, `muon.permissions.request("notifications")`에서 요청할 수 있습니다. API 33 미만의 경우, 둘 다 `"not-required"`을 반환합니다. 또한, 운영체제 설정으로 인해 통지 기능이 비활성화된 경우도 있으므로, 게시할 수 있는지 확인할 때는 `muon.notifications.getStatus()`의 `app.state`를 확인해 주세요. [안드로이드의 알림 권한](https://developer.android.com/develop/ui/views/notifications/notification-permission)

채널은 API 26 이상에서 사용할 수 있습니다. 등록할 때는 `id`, `name`, `importance: "min" | "low" | "default" | "high"`을 지정해야 하며, `description`는 생략할 수 있습니다. 기존 채널의 사용자 설정은 덮어쓰지 않습니다. 반환값은 `{ id, name, description, importance, enabled }`이며, 비활성화된 중요도는 `none`입니다. API 24 및 25에서는 채널 조작이 거부되며, 빌드 시 명시된 용도에 따라만 게시할 수 있습니다. [안드로이드의 채널 관련 사양들](https://developer.android.com/develop/ui/views/notifications/channels)

### Android OS 설정 화면

`isAvailable(target)`는 화면 자체가 사용 가능한지 여부를 반환합니다. `open(target, options?)`는 앞쪽의 Activity에서 화면을 열도록 합니다. `{ requestedTarget, target, fallbackUsed }`은 설정이 변경된 경우를 반환합니다. 이러한 API는 설정 변경 여부를 반환하는 API가 아닙니다. 다시 로그인한 후에 권한이나 상태를 다시 확인해 주세요.

`target`에는 `"app-details"`, `"notifications"`, `{ type: "notification-channel", channelId }`를 지정할 수 있습니다. 채널 화면에서는 API 26 이후에 등록된 ID가 필요합니다. 알림 전용 화면이 없는 경우, `{ fallback: "app-details" }`가 표시될 때만 앱 정보로 전환됩니다. API 24・25의 알림 전용 화면은 지원되지 않습니다. Activity을 사용할 수 없는 경우나, 전환할 수 있는 위치가 없는 경우에는 Promise를 거부합니다. [안드로이드의 설정 화면에서 수행할 수 있는 작업들](https://developer.android.com/reference/android/provider/Settings)

## muon.services 네임스페이스

`window.muon.services`은 `muon.json`에 등록된 서비스들을 조작하는 역할을 합니다. `validate` 모드에서는 `muon:services`에서 해당 서비스들을 불러옵니다. 사용하려면 `muon.services.*`와 같은 권한이 필요합니다.

| 함수 | 반환값 | 내용 |
| --- | --- | --- |
| `acquire(id)` | `Promise<MuonServiceHandle>` | 시작을 기다린 후, 해당 페이지가 가지고 있는 참조들을 가져옵니다. |
| `getState(id)` | `Promise<MuonServiceState>` | 참조 항목을 늘리지 않고도 설정 및 실행 상태를 얻을 수 있습니다. |
| `watchState(id, listener)` | `Promise<MuonServiceWatcher>` | 참조 항목을 늘리지 않고 상태를 모니터링합니다. `close()`에서 모니터링을 종료합니다. |
| `setAutostart(id, enabled)` | `Promise<void>` | 사용자의 설정을 저장하고, 호스트의 상주 참조를 변경합니다. 다른 페이지들의 참조는 그대로 유지됩니다. |

핸들은 `call(method, args, options?)`, `subscribe(event, listener)`, `release()`을 가집니다. 각각의 값은 별도의 참조가 되며, 페이지가 삭제될 때에도 다시 회수됩니다. 인자의 타입, 콜백의 수명, 이벤트, OFF 후의 동작에 대해서는 [서비스 가이드](services.md)를 참조하십시오.

## muon.browser 네임스페이스

`window.muon.browser`는 현재의 muon 브라우저 창과 페이지 표시 방식을 조작합니다.

| 함수 | 인수 | 반환값 | 설명 |
| :-------------------- | :------------------ | :-------------- | :--------------------------------------------------------------- |
| `reload()` | 없음 | `Promise<void>` | 현재 페이지를 다시 로드합니다. |
| `hardReload()` | 없음 | `Promise<void>` | 현재 페이지를 다시 로드하기 위해, 캐시를 무시합니다. |
| `toggleFullscreen()` | 없음 | `Promise<void>` | 풀스크린 모드를 해제합니다. |
| `enterFullscreen()` | 없음 | `Promise<void>` | 전체 화면 모드로 설정합니다. |
| `exitFullscreen()` | 없음 | `Promise<void>` | 풀스크린 상태를 해제합니다. |
| `zoomIn()` | 없음 | `Promise<void>` | 페이지의 줌 수준을 높입니다. |
| `zoomOut()` | 없음 | `Promise<void>` | 페이지의 줌 수준을 낮추세요. |
| `resetZoom()` | 없음 | `Promise<void>` | 페이지의 줌 레벨을 초기값으로 복원합니다. |
| `show()` | 없음 | `Promise<void>` | 현재의 창을 표시합니다. |
| `hide()` | 없음 | `Promise<void>` | 현재의 창을 숨깁니다. |
| `focus()` | 없음 | `Promise<void>` | 현재의 창을 포커스합니다. |
| `blur()` | 없음 | `Promise<void>` | 현재 창의 포커스를 해제합니다. |
| `minimize()` | 없음 | `Promise<void>` | 현재의 창을 최소화합니다. |
| `maximize()` | 없음 | `Promise<void>` | 현재의 창을 최대화합니다. |
| `restore()` | 없음 | `Promise<void>` | 최소화되거나 최대화된 창을 원래 상태로 돌려놓습니다. |
| `getWindowBounds()` | 없음 | `Promise<MuonWindowBounds>` | 현재의 최상위 창 영역을 가져옵니다. |
| `setWindowBounds(bounds)` | `bounds: MuonWindowBounds` | `Promise<void>` | 현재의 최상위 창 영역을 변경해 주시기 바랍니다. |
| `setContextMenuItems(items, handler?)` | `items: MuonBrowserContextMenuItem[]`, `handler?: (command) => void` | `Promise<void>` | 네이티브 컨텍스트 메뉴에 추가할 사용자 정의 항목을 등록합니다. |
| `clearContextMenuItems()` | 없음 | `Promise<void>` | 등록된 커스텀 콘텍스트 메뉴 항목을 해제합니다. |
| `createTray(options, handler?)` | `options: MuonBrowserTrayOptions`, `handler?: (event) => void` | `Promise<string>` | 브라우저가 가지고 있는 시스템 트레이 항목들을 생성합니다. |
| `setTrayMenu(id, items, handler?)` | `id: string`, `items: MuonBrowserTrayMenuItem[]`, `handler?: (event) => void` | `Promise<void>` | 시스템 트레이 항목의 메뉴와 이벤트 핸들러를 대체합니다. |
| `setTrayIcon(id, iconPath)` | `id: string`, `iconPath: string` | `Promise<void>` | 시스템 탭의 아이콘들을 PNG 이미지로 교체합니다. |
| `setTrayTooltip(id, tooltip)` | `id: string`, `tooltip: string \| null` | `Promise<void>` | 시스템 탭의 도구 설명을 설정하거나 해제합니다. |
| `removeTray(id)` | `id: string` | `Promise<void>` | 시스템 탭의 항목들을 삭제합니다. |
| `setTitleBarVisibility(visible)` | `visible: boolean` | `Promise<void>` | 타이틀바의 표시/비표시 상태를 전환합니다. |
| `setTitleBarIcon(path)` | `path: string \| null` | `Promise<void>` | 현재 창의 타이틀바 아이콘을 설정하거나 해제할 수 있습니다. |
| `close()` | 없음 | `Promise<void>` | 현재의 창을 닫습니다. |
| `shutdown(exitCode?)` | `exitCode?: number` | `Promise<void>` | 서비스를 포함한 앱 전체를 종료합니다. `exitCode`을 생략하는 경우는 `0`입니다. |
| `recycle()` | 없음 | `Promise<void>` | muon 프로세스를 종료한 후, 해당 프로세스가 지원하는 경우에는 자동으로 다시 실행됩니다. |

- `reload()`, `hardReload()`, `close()`, `shutdown()`, `recycle()`는 페이지 콘텐츠가 삭제되거나 프로세스가 종료되는 것을 의미합니다. 따라서, Promise가 반환되기 전에 JavaScript 측의 실행 환경이 사라질 수도 있습니다.
- `recycle()`는 `muon-launcher`나 `muon run`과 같이, 재활용 종료 코드를 인식하는 경우에만 자동으로 다시 실행됩니다. `shutdown(88)`는 재활용을 위한 예약 종료 코드이기 때문에 거부됩니다.
- `close()`은, 해당 창이 소유하고 있는 모달 파일 디스플레이 창을 중단시킨 후, 그 창을 닫습니다.
- `getWindowBounds()`과 `setWindowBounds()`의 경계는 브라우저가 표시하는 영역이 아니라, muon 커스텀 타이틀바나 네이티브 프레임을 포함하는 최상위 윈도우 영역입니다.
  좌표와 크기의 단위는 CEF Views와 동일한 DIP 화면 좌표입니다.
  `setWindowBounds()`에서는 `x`, `y`, `width`, `height`에 32비트 부호 있는 정수 범위의 안전한 정수를 지정해야 합니다. 또한, `width`과 `height`은 1 이상이어야 합니다.
  Wayland에서는 최상위 창의 배치가 compositor에 의해 관리되기 때문에, 창의 위치나 크기에 대한 요구사항이 무시되거나 조정될 수 있습니다.
  정밀한 위치 제어가 필요한 경우에는 X11 백엔드를 사용하십시오 (예: `--ozone-platform=x11`).
- `setContextMenuItems()`는 브라우저 창 단위로 하나의 등록 정보를 저장합니다. 다시 호출될 때는 이 정보가 대체됩니다.
  메인 프레임의 네비게이션 기능과 브라우저의 종료가 이루어지면, `clearContextMenuItems()`에 등록된 정보도 해제됩니다.
  일반적인 항목들은 `id`, `label`, `enabled`, `placement`, `when`를 지정할 수 있으며, 구분자로는 `type: "separator"`을 지정합니다.
  `placement`은 `"start"`, `"afterEdit"`, `"end"` 중 하나입니다. 생략될 경우에는 `"end"`이 됩니다.
  `when`에는 `editable`, `selection`, `link`, `image`, `canCopy`, `canPaste`과 같은 부울 조건들을 지정할 수 있습니다.
  `id`는 빈 문자, 제어 문자입니다. 또한, `muon.`로 시작하거나 `standard.`으로 시작하는 문자도 사용할 수 없습니다.
- `createTray()`은 브라우저 창 단위로 트레이 항목을 저장합니다. 그리고 메인 프레임 내비게이션 기능이나 브라우저 종료 시에는 `removeTray()`에 의해 삭제됩니다.
  라이브 상태인 트레이 항목의 수는, 각 브라우저 창마다 16개이며, 전체 프로세스에서 총 64개까지 가능합니다. 최대 수를 초과하는 요청은, 네이티브 리소스를 확보하기 전에 거부됩니다.
  `options.id`을 생략하면, muon이라는 값이 유일한 ID로 반환됩니다.
  `id`는 빈 문자, 제어 문자입니다. 또한, `muon.`로 시작하거나 `standard.`으로 시작하는 문자도 사용할 수 없습니다.
  메뉴 항목들은 일반적인 항목들인 `type: "separator"`, `type: "checkbox"`, `type: "radio"`에 해당합니다.
- `setTitleBarVisibility()`는 muon이라는 커스텀 타이틀바를 표시/비표시 상태로 전환하는 기능을 수행합니다.
  Linux X11의 네이티브 타이틀바에서는, 윈도우 관리자에 대한 네이티브 장식의 표시/비표시 설정을 할 수 있습니다.
  이 힌트는 윈도우 관리자와 관련이 있기 때문에, 호환되지 않는 환경에서는 반영되지 않을 수 있습니다.
- `setTitleBarIcon()`는 아이콘의 자산 경로를 받아옵니다. `null`를 지정하면, 현재 창의 타이틀바 아이콘이 해제됩니다.
  `path`에는 `"asset://main/icons/app.png"`와 같은 `asset://main/` URL을 지정할 수도 있고, `"icons/app.png"`와 같은 `main`에서 상대적으로 접근할 수 있는 자산 경로를 지정할 수도 있습니다.
  PNG 파일의 경우, 인코딩된 데이터의 크기는 1 MiB 이하여야 하며, 너비와 높이는 각각 256px 이하여야 합니다. 또한, 총 화소 수도 65,536 이하여야 합니다. 이러한 제한은 `createTray()`과 `setTrayIcon()`로 지정된 PNG 파일에도 적용됩니다.
  `"muon"` 타이틀바에서는 SVG와 같은 브라우저에서 표시할 수 있는 이미지 형식을 지정할 수 있습니다.
  `"native"` 제목 표시줄에서 PNG 이외의 형식을 지정하면 Promise가 거부됩니다.

```js
await window.muon.browser.zoomIn();
await window.muon.browser.resetZoom();
const bounds = await window.muon.browser.getWindowBounds();
await window.muon.browser.setWindowBounds({
  ...bounds,
  width: 960,
  height: 640,
});
await window.muon.browser.setContextMenuItems(
  [
    {
      id: "app.searchSelection",
      label: "Search Selection",
      placement: "afterEdit",
      when: { selection: true },
    },
    { type: "separator", placement: "end" },
  ],
  (command) => {
    console.log(command.id, command.selectionText);
  },
);
const trayId = await window.muon.browser.createTray(
  {
    id: "main",
    icon: "icons/app.png",
    tooltip: "Ready",
    menu: [
      { id: "open", label: "Open" },
      { type: "separator" },
      { id: "quit", label: "Quit" },
    ],
  },
  async (event) => {
    if (event.type === "activate" || event.id === "open") {
      await window.muon.browser.show();
      return;
    }
    if (event.type === "menu" && event.id === "quit") {
      await window.muon.browser.shutdown(0);
    }
  },
);
await window.muon.browser.setTrayTooltip(trayId, "Running");
await window.muon.browser.setTitleBarVisibility(false);
await window.muon.browser.setTitleBarIcon("icons/app.png");
await window.muon.browser.shutdown(0);
await window.muon.browser.recycle();
```

## muon.launcher 네임스페이스

`window.muon.launcher`은, 다음 번 `muon-launcher`이 실행될 때 사용될 runtime catalog의 업데이트 설정을 처리합니다.
설정 내용은 runtime 디렉터리의 `muon-launcher.ini`에 저장됩니다. 따라서, 현재 실행 중인 CEF나 Node.js 서비스에는 아무런 영향을 미치지 않습니다.

| 함수 | 인수 | 반환값 | 설명 |
| :---------------------- | :----------------------------------------------------------------------------- | :------------------------------- | :------------------------------------------------------------------- |
| `getSettings()` | 없음 | `Promise<MuonLauncherSettings>` | 현재 유효한 라우너 설정을 반환합니다. |
| `setSettings(settings)` | `MuonLauncherSettingsPatch` | `Promise<void>` | 다음에 프로그램이 실행될 때 사용될 CEF 버전 정책과 런타임 카탈로그의 업데이트 간격을 저장합니다. `null`으로 지정된 항목들은 명시적으로 설정된 값이 삭제됩니다. |
| `triggerUpdate()` | 없음 | `Promise<void>` | 다음 번 `muon-launcher`이 실행될 때, 적용 대상인 CEF와 Node.js의 카탈로그를 업데이트하도록 요청됩니다. |

```js
await window.muon.launcher.setSettings({
  cefVersionPolicy: "compat-latest",
  catalogRefreshIntervalSeconds: 604800,
});
await window.muon.launcher.triggerUpdate();
```

- `cefVersionPolicy`과 `cefExactVersion`는 CEF 전용입니다. Node.js의 버전은 빌드 시 라우너에 포함된 Node.js 실행 요구 사항을 기반으로 선택됩니다. 이 API에는 Node.js용 버전 정책 설정이 없습니다.
- `catalogRefreshIntervalSeconds`과 `triggerUpdate()`는, 다음 번 런타임 준비 단계에서 적용될 카탈로그에 공통적으로 적용됩니다. Node.js 카탈로그는, 애플리케이션이 Node.js를 필요로 하는 경우에만 적용됩니다.
- 카탈로그 업데이트나 런타임의 변경은 실행 중에는 이루어지지 않습니다. 현재의 CEF와 모든 Node.js 서비스는 그대로 작동하며, 변경 사항은 다음 번 launcher가 실행될 때에만 반영됩니다.

## muon.environments 네임스페이스

`window.muon.environments`은 muon 프로세스의 환경 정보와, 사용자 세션이 시작될 때 UI를 표시하는 설정을 처리합니다. 서비스의 자동 시작은 `muon.services.setAutostart()`에서 별도로 관리됩니다. 어떤 서비스든 자동 시작이 활성화된 경우, UI의 자동 표시 기능을 비활성화해도 OS의 시작 설정은 그대로 유지됩니다.

| 함수 | 인수 | 반환값 | 설명 |
| :---------------------- | :----------------- | :-------------------------------- | :-------------------------------------------------------------------------------------------------------------- |
| `getVariables()` | 없음 | `Promise<Record<string, string>>` | 현재의 프로세스 환경 변수를 반환합니다. |
| `getConfigValues()` | 없음 | `Promise<Record<string, string>>` | 최상위 수준의 애플리케이션 `config`의 실제 값을 반환합니다. |
| `getCommandLine()` | 없음 | `Promise<string[]>` | muon이 실행될 때 기록된 명령줄 정보를 반환합니다. 사용 가능한 경우, `argv[0]`도 포함됩니다. |
| `getProcessId()` | 없음 | `Promise<number>` | 네이티브 muon 프로세스의 ID를 반환합니다. |
| `getRuntimeInfo()` | 없음 | `Promise<MuonRuntimeInfo>` | 현재의 백엔드에 맞는 실행 시간 정보를 반환합니다. |
| `getAutostart()` | 없음 | `Promise<boolean \| undefined>` | 사용자 세션이 시작될 때 UI가 자동으로 표시되도록 설정된 값을 반환합니다. 구분할 수 없는 경우에는 `undefined`이 됩니다. |
| `setAutostart(enabled)` | `enabled: boolean` | `Promise<void>` | UI의 자동 표시 기능을 활성화하거나 비활성화할 수 있습니다. 서비스의 자동 시작 설정은 변경하지 않습니다. |

- `getRuntimeInfo()`은 `backend`에서 분기되는 타입을 반환합니다.
  `backend === "cef"`의 경우, 기존의 muon-core 빌드 정보, 참조 CEF 정보, 실행 중인 CEF 정보를 반환합니다. `muonCore`에는 `version`, `gitCommitHash`, `buildDate`, `gitCommitDate`이 포함되어 있으며, 날짜는 ISO 8601 형식으로 표시됩니다.
  `backend === "android-webview"`의 경우, Android OS 버전/API 레벨, ABI, 애플리케이션 ID/버전, WebView 프로바이더의 패키지/버전을 반환합니다. CEF에 특화된 필드는 존재하지 않습니다.
- Android의 WebView 백엔드에서 공개되는 environment 함수는 `getVariables()`, `getConfigValues()`, `getProcessId()`, `getRuntimeInfo()`입니다. `getCommandLine()`, `getAutostart()`, `setAutostart()`는 공개되지 않습니다.
- 안드로이드는 앱 프로세스를 다시 생성할 수 있기 때문에, 프로세스 ID나 런타임 정보를 설치 ID나 영구적인 세션 ID로 사용하지 마세요.
- `getAutostart()`과 `setAutostart()`는, 시작 시의 launch source에 따라 다른 플랫폼 버전의 백엔드를 사용합니다.
  POSIX 데스크톱에서는 XDG Autostart를 사용하며, Windows에서는 현재 사용자의 Run 레지스트리 항목을 사용합니다.

Windows 자동 시작에 등록하는 명령 전체는 따옴표를 포함해 UTF-16 코드 단위 260개 이하여야 합니다. Windows의 문자열 표현 방식인 UTF-16에서 대부분의 일본어 문자는 1단위, 많은 이모지는 2단위를 차지합니다. 한도를 넘으면 `setAutostart(true)`이 `Windows Run command is too long` 오류로 거부되고 자동 시작 항목이 등록되지 않습니다. [Run 레지스트리 키 제한](https://learn.microsoft.com/en-us/windows/win32/setupapi/run-and-runonce-registry-keys)

```js
const variables = await window.muon.environments.getVariables();
const config = await window.muon.environments.getConfigValues();
const processId = await window.muon.environments.getProcessId();
const runtimeInfo = await window.muon.environments.getRuntimeInfo();

if (runtimeInfo.backend === "android-webview") {
  console.log(runtimeInfo.apiLevel, runtimeInfo.webViewVersion);
} else {
  const commandLine = await window.muon.environments.getCommandLine();
  const autostart = await window.muon.environments.getAutostart();
  console.log(runtimeInfo.muonCore.version, runtimeInfo.cefRuntime.version);
  console.log(commandLine);
  if (autostart !== true) {
    await window.muon.environments.setAutostart(true);
  }
}
```

`validate` 모드에서는, import 명령어에 `muon.environments.getConfigValues`를 허용하여, `muon:environments` 가상 모듈을 사용할 수 있습니다.

```ts
import { getConfigValues } from "muon:environments";

const config = await getConfigValues();
const baseUrl = config.apiBaseUrl;
```

## muon.executor 네임스페이스

`window.muon.executor`은, muon 외부의 기능들을 실행할 수 있는 기능들을 집합적으로 나타내는 부분입니다.
예를 들어 자식 프로세스를 시작하거나 동적 라이브러리의 특정 함수를 호출할 수 있습니다.

이러한 기능들은 매우 강력합니다. 또한, muon이나 CEF의 보안 계층으로부터 보호받지도 않습니다.
원하는 경로의 실행 파일을 실행할 수 있으며, 원하는 동적 라이브러리의 네이티브 코드도 제한 없이 실행할 수 있습니다.

사용할 때는 매우 주의를 기울여야 합니다. 이러한 기능들이 필요하지 않다면, 반드시 `muon.json`의 화이트리스트에 포함시키지 마세요.

| 함수 | 인수 | 반환값 | 설명 |
| :------------------ | :---------------------------------- | :----------------------------- | :----------------------------------------- |
| `spawn(options)` | `options: MuonExecutorSpawnOptions` | `Promise<MuonExecutorProcess>` | 자식 프로세스를 시작하고 제어용 핸들을 반환합니다. |
| `loadLibrary(path)` | `path: string` | `Promise<MuonAdhocLibrary>` | `.so` / `.dll`을 읽어들인 후, 임시 FFI용 핸들을 반환합니다. |

### 자식 프로세스 실행

`MuonExecutorSpawnOptions`:

| 속성 | 타입 | 설명 |
| :--------- | :----------------------------- | :------------------------------------------------------------------------------------------------------------ |
| `command` | `string` | 실행 파일의 경로, 또는 `PATH`에서 해결할 수 있는 실행 파일의 이름입니다. 필수적인 항목이며, 빈 문자열이나 NUL 문자를 사용할 수 없습니다. |
| `args` | `readonly string[]` | 이것은 명령줄 인수입니다. 셸 해석은 이루어지지 않으며, 각 요소들은 그대로 자식 프로세스로 전달됩니다. |
| `cwd` | `string` | 자식 프로세스의 작업 디렉터리입니다. |
| `env` | `Record<string, string>` | 이것은 환경 변수의 값을 덮어쓰는 기능입니다. 현재 프로세스의 환경과 합쳐집니다. 키는 빈 문자열, `=`, NUL 문자를 포함할 수 없습니다. |
| `daemon` | `boolean` | 데몬으로 실행할지 여부를 지정합니다. 생략할 경우는 `false`입니다. |
| `onStdout` | `(chunk: Uint8Array) => void` | 표준 출력의 데이터를 순차적으로 받아들입니다. 지정된 경우, `wait()`의 결과에는 `stdout`가 포함되지 않습니다. |
| `onStderr` | `(chunk: Uint8Array) => void` | 표준 오차의 부분집합을 순차적으로 받습니다. 지정된 경우, `wait()`의 결과에는 `stderr`가 포함되지 않습니다. |

`MuonExecutorProcess`:

| 속성 또는 함수 | 타입 | 설명 |
| :------------------- | :--------------------------------------------------- | :----------------------------------------------------------------------------------- |
| `processId` | `number` | 실행 중인 자식 프로세스의 ID입니다. |
| `writeStdin(data)` | `(data: string \| BufferSource) => Promise<void>` | 표준 입력에 하나씩 데이터를 기록합니다. 문자열은 UTF-8 형식으로 인코딩되며, 호출 순서에 따라 처리됩니다. |
| `closeStdin()` | `() => Promise<void>` | 미완성된 작업들을 처리한 후에는, 표준 입력을 종료합니다. |
| `wait()` | `() => Promise<MuonExecutorSpawnResult>` | 루트 프로세스가 종료될 때까지 기다립니다. 같은 Promise를 다시 사용합니다. |
| `kill()` | `() => Promise<void>` | 연결 중인 핸들이 관리하는 전체 프로세스 트리의 종료를 요청합니다. |
| `release()` | `() => Promise<void>` | 네이티브 핸들을 해제합니다. 프로세스의 처리 방식은 `daemon`에 따라 달라집니다. |

`MuonExecutorSpawnResult`:

| 속성 | 타입 | 설명 |
| :---------- | :----------- | :------------------------------------------------------------------- |
| `processId` | `number` | 실행 중인 자식 프로세스의 ID입니다. |
| `exitCode` | `number` | 자식 프로세스의 종료 코드입니다. 0이 아닌 값으로 종료해도 Promise는 이행됩니다. |
| `stdout` | `Uint8Array` | `onStdout`이 지정되지 않은 경우, 표준 출력으로 수집된 바이트열입니다. |
| `stderr` | `Uint8Array` | `onStderr`이 지정되지 않은 경우, 표준 오류로 수집된 바이트열입니다. |

`daemon: false`의 경우, muon은 실행 중인 프로세스 트리를 소유합니다.
루트 프로세스가 자연스럽게 종료되거나, `release()` 함수가 호출되거나, 컨텍스트가 해제된 경우, 또는 muon이 종료될 때, 남아 있는 프로세스 트리는 모두 종료됩니다.

`daemon: true`의 경우, `release()`가 발생하거나, 컨텍스트가 해제되거나, muon이 종료될 때 신호를 보내지 않고, 실행 중인 프로세스 트리를 분리합니다.
`wait()`는 어떤 모드에서든 루트 프로세스가 종료된 후에 해결됩니다. 그리고 핸들을 자동으로 해제합니다.
따라서, `daemon: true`에서는 루트 프로세스가 종료된 후에도 남아 있는 자식 프로세스들은 여전히 추출됩니다.
하지만, 핸들이 연결된 상태에서의 `kill()`은, 어떤 모드에서든 프로세스 트리를 완전히 종료시킵니다.

핸들을 해제할 때는, muon 측의 표준 입출력 및 콜백도 함께 닫히게 됩니다.
분리된 프로세스는 표준 입력의 EOF나, 표준 출력/표준 오류에 대한 쓰기 실패를 감지할 수 있습니다.
해방된 상태로 다시 연결될 수는 없습니다.

Linux에서는, 부팅 시에 생성된 동일한 프로세스 그룹을 프로세스 트리로 처리합니다.
만약 프로세스 자체가 그 그룹에서 벗어나게 되면, 그 프로세스는 관리 대상에서 제외됩니다.
Windows에서는 Job Object에 속하는 프로세스들이 관리 대상이 됩니다.

Windows에서는 `command`에 긴 실행 파일 경로를 지정할 수 있습니다. 인수들은 `args`로 나누어서 전달해야 합니다. 단순한 명령어의 경우는 기존과 같이 검색됩니다. `cwd`에는 해결된 후에 260 UTF-16 코드 단위 이하가 되는 작업 디렉터리를 지정해야 합니다. 자식 프로세스가 받는 인수나 처리하는 파일의 최대 크기는 해당 프로그램의 사양에 따라 결정됩니다. [Windows에서 프로세스가 실행되고 있는 상황과 작업 디렉터리에 대해 설명합니다](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-setcurrentdirectory)

```js
const child = await window.muon.executor.spawn({
  command: "node",
  args: ["script.js"],
  onStdout: (chunk) => console.log(new TextDecoder().decode(chunk)),
});

await child.writeStdin("input text");
await child.closeStdin();

const result = await child.wait();
console.log(result.exitCode);
```

예를 들어, muon이 종료된 후에도 프로세스를 계속 실행하려면 `daemon: true`을 지정해야 합니다.

```js
const service = await window.muon.executor.spawn({
  command: "node",
  args: ["service.js"],
  daemon: true,
});

await service.release();
```

### 동적 라이브러리 로드 및 실행

`loadLibrary()`은 지정된 동적 라이브러리를 로드하고, 라이브러리 내의 엔트리포인트를 호출할 수 있도록 합니다.

반환된 핸들(`MuonAdhocLibrary`)을 사용하여, 라이브러리 내의 함수 엔트리 포인트를 식별할 수 있으며, 그 결과로 JavaScript의 함수 객체를 얻을 수 있습니다.
이 함수 객체를 통해, 동적 라이브러리의 기능들을 호출할 수 있습니다.

`MuonAdhocLibrary`:

| 함수 | 타입 | 설명 |
| :-------------------------------- | :----------------------------------------------------------- | :---------------------------------------------------------------- |
| `getFunction(name, signature)` | `<T>(name: string, signature: MuonAdhocSignature) => Promise<T>` | native symbol을 해결한 후, async JavaScript proxy 함수를 반환합니다. |
| `release()` | `() => Promise<void>` | 새로운 호출을 거부하고, 실행 중인 호출이 완료된 후에 라이브러리를 해제합니다. |

해당 엔트리포인트의 함수가 어떤 시그니처(인수와 반환값의 타입)를 가정하고 있는지는, `getFunction()`의 인수를 통해 지정해야 합니다.
따라서, 알 수 없는 시그니처의 엔트리포인트를 호출할 수는 없습니다.

`MuonAdhocSignature`은 `{ argTypes, returnType }`에 해당합니다. 형식 상수로는 `voidType`, `boolType`, `int8Type`, `uint8Type`, `int16Type`, `uint16Type`, `int32Type`, `uint32Type`, `int64Type`, `uint64Type`, `float32Type`, `float64Type`, `stringType`, `pointerType`, `bufferViewType`, `usizeType`을 지정할 수 있습니다.
64비트 정수와 `usize`은 JSON에서는 십진수 문자열로 전달됩니다. JavaScript 측에서는 `number`, `bigint`, `string`와 같은 값을 인수로 전달할 수 있습니다.

다음 예시는, `libc.so` 내부의 `malloc`와 `free`을 호출하는 예입니다

```ts
import {
  loadLibrary,
  pointerType,
  usizeType,
  voidType,
} from "muon:executor";

type MallocType = (size: MuonAdhocIntegerValue) => Promise<MuonNativePointer>;
type FreeType = (p: MuonNativePointer) => Promise<void>;

// libc.so를 로드합니다
const library = await loadLibrary("libc.so");
try {
  // malloc에 대한 함수 객체를 얻는 것
  const malloc = await library.getFunction<MallocType>("malloc", {
    argTypes: [usizeType],
    returnType: pointerType,
  });

  // free에 대한 함수 객체를 얻는 것
  const free = await library.getFunction<FreeType>("free", {
    argTypes: [pointerType],
    returnType: voidType,
  });

  // 호출하기
  const p = await malloc(123n);
  await free(p);
} finally {
  await library.release();
}
```

- 모든 엔트리포인트 함수는 일반적인 반환값의 시그니처를 가집니다. 즉, 동시적으로 반환되는 값을 가정합니다.
  하지만 JavaScript 측에서는, `getFunction()`이 반환하는 함수 객체가 반드시 `Promise<T>`를 반환합니다.
  즉, 내부에서는 동시에 엔트리포인트 함수가 호출됩니다. 하지만 JavaScript 측에서는 반드시 `await`이 완료될 때까지 `Promise<T>`가 완료되기를 기다려야 합니다.
- ENTRYPOINT 함수의 호출은 임시 작업 스레드에서 실행되기 때문에, 함수가 호출을 오랫동안 차단한다고 해도 muon의 작동에는 아무런 영향을 미치지 않습니다.
  하지만, `loadLibrary()`에서 로드된 라이브러리를 `release()`에서 해제할 경우, 이러한 함수 호출들의 `Promise`이 모두 완료되어야 합니다. 완료되지 않았다면 `release()`는 대기 상태로 남게 됩니다.

> 참고: 이 기능은 매우 간단하고, 임시적인 용도로 사용하기에 적합합니다.
> 예를 들어, 반환값이나 인자의 포인터는 `MuonNativePointer`으로 처리됩니다. 또한, muon은 소유권을 관리하지 않습니다.
> 또한, `getFunction()`에서 처리하는 타입 메타데이터 정의에서는, 임의의 구조를 가진 구조체 등을 정의할 수 없습니다.
> 복잡한 콜백 소유권이나, 긴 수명을 가진 인스턴스, 또는 엄격한 관리가 필요한 인스턴스를 처리해야 하는 경우, 구조체를 사용하여 데이터를 전달해야 하는 경우에는, 일반적인 muon 플러그인으로 구현하는 것을 고려해 보세요.

## muon.fs 네임스페이스

`window.muon.fs`은 로컬 파일 시스템을 조작합니다.
각 함수의 `path`, `source`, `destination`, `target`는 파일의 위치를 나타내는 문자열입니다.
대부분의 함수에서는 마지막 인수에 `{ signal?: AbortSignal }`을 지정할 수 있습니다.
이미 abort된 signal을 전달한 경우에는 즉시 거절됩니다. 처리 중에 abort된 경우에는 가능한 한 네이티브 처리를 취소하도록 요청합니다.

Linux 환경에서는 GIO/GVfs를 사용하기 때문에, 일반적인 `muon.fs` 함수에 전달되는 파일 위치 인수에는 로컬 경로나 URI를 지정할 수 있습니다.
GTK 파일 디아로그에서 `gtk.localOnly: false`인 경우, GVfs상의 URI가 선택 결과로 반환될 때도, 그 URI를 일반적인 `muon.fs` 함수에 전달할 수 있습니다.
Linux가 아닌 다른 환경에서는, 일반적인 `muon.fs` 함수는 로컬 파일 시스템 내의 경로를 처리합니다.
Android의 WebView 백엔드의 현재 구현 방식은, Android OS가 허용하는 실제 파일 시스템 경로만을 처리합니다. `content://` URI는 현재는 거부되며, 직접 지정하는 방식은 추후에 처리될 예정입니다. `muon.fs.dialogs`도, 해당 URI를 처리할 수 있는 기능이 구현될 때까지는 Android에 공개되지 않습니다.

Windows에서는 일반적으로 긴 경로를 읽고 쓰거나, 목록으로 표시하거나, 복사하거나, 이동시키거나, 삭제하거나, 모니터링하는 등의 작업을 수행할 수 있습니다. 긴 경로를 처리하기 위해 관리자 권한이 필요하거나 OS 설정을 변경할 필요도 없습니다. 상대 경로는 기존의 기준 디렉터리에서 자동으로 해결됩니다. `symlink()`의 상대 목표는 링크 내에서 상대적으로 표시됩니다.

`realpath()`은 동일한 대상을 나타낼 경우, 일반적인 절대 경로를 반환합니다. 입력된 `\\?\`나, 끝에 있는 공백, 쉼표 등과 같은 이름을 정확하게 표현하기 위해 필요한 접두사는 그대로 유지됩니다. `readlink()`이 반환하는 상대적 목표도 여전히 상대적인 상태입니다. 반환된 경로는 접두사를 수동으로 제거하지 않고, 다음 `muon.fs` 단계로 넘겨주세요. `readdir()`이 반환하는 이름도 문자를 그대로 처리해야 합니다. [Windows의 배치 제한 및 경로 길이](./limitation.md#windows의-긴-경로)

| 함수 | 인수 | 반환값 | 설명 |
| :----------------------------------------------- | :------------------------------------------------------------------------------------------------------------------- | :------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `readFile(path, options?)` | `path: string`, `options?: { position?: number, length?: number, signal?: AbortSignal }` | `Promise<ArrayBuffer>` | 바이너리 파일을 읽습니다. `position`은 읽기를 시작하는 바이트 위치이며, `length`는 읽어야 할 바이트 수입니다. 둘 다 양수인 안전한 정수여야 합니다. |
| `writeFile(path, data, options?)` | `path: string`, `data: BufferSource`, `options?: { position?: number, signal?: AbortSignal }` | `Promise<void>` | 바이너리 데이터를 저장합니다. `position`을 생략하면 파일 전체가 대체됩니다. 지정된 위치에 데이터를 저장하려면 해당 바이트 위치에 데이터를 기록합니다. |
| `readTextFile(path, encoding, options?)` | `path: string`, `encoding: "utf8" \| "utf-8"`, `options?: { signal?: AbortSignal }` | `Promise<string>` | UTF-8 형식의 텍스트 파일을 읽습니다. 해당 파일은 NUL 문자를 포함하지 않는 유효한 UTF-8 형식이어야 하며, 원시 바이트의 수도 설정된 최대 값 이내여야 합니다. |
| `writeTextFile(path, data, encoding, options?)` | `path: string`, `data: string`, `encoding: "utf8" \| "utf-8"`, `options?: { signal?: AbortSignal }` | `Promise<void>` | 파일 전체를 UTF-8 형식의 텍스트로 변환합니다. |
| `stat(path, options?)` | `path: string`, `options?: { signal?: AbortSignal }` | `Promise<MuonFsStats>` | 시뮬리칼 링크를 따라 메타데이터를 반환합니다. 경로가 존재하지 않는 경우에는 에러를 발생시킵니다. |
| `lstat(path, options?)` | `path: string`, `options?: { signal?: AbortSignal }` | `Promise<MuonFsStats>` | 상징적 링크를 따르지 않고, 대신 메타데이터를 반환합니다. |
| `exists(path, options?)` | `path: string`, `options?: { signal?: AbortSignal }` | `Promise<boolean>` | 경로가 존재하고, 검사가 가능하다면 `true`을 반환합니다. 검사 중에 파일 시스템 관련 오류가 발생하면 `false`가 반환됩니다. |
| `access(path, options?)` | `path: string`, `options?: { mode?: readonly ("read" \| "write" \| "execute")[], signal?: AbortSignal }` | `Promise<boolean>` | 경로가 존재하고, 지정된 액세스 모드가 모두 허용된 경우에는 `true`을 반환합니다. `mode`가 생략된 경우에는 단지 경로가 존재하는지 확인하는 것만 이루어집니다. |
| `readdir(path, options?)` | `path: string`, `options?: { withFileTypes?: false, signal?: AbortSignal }` | `Promise<string[]>` | 디렉터리 항목의 이름을 반환합니다. |
| `readdir(path, options)` | `path: string`, `options: { withFileTypes: true, signal?: AbortSignal }` | `Promise<MuonFsDirent[]>` | 디렉터리 항목의 이름과 메타데이터를 반환합니다. |
| `mkdir(path, options?)` | `path: string`, `options?: { recursive?: boolean, signal?: AbortSignal }` | `Promise<void>` | 디렉터리를 생성합니다. `recursive`을 생략할 경우, `false`가 사용됩니다. |
| `rm(path, options?)` | `path: string`, `options?: { recursive?: boolean, force?: boolean, signal?: AbortSignal }` | `Promise<void>` | 파일이나 디렉터리를 삭제합니다. 디렉터리 트리를 삭제하려면 `recursive: true`이 필요합니다. `force: true`는 경로가 존재하지 않는 경우 발생하는 오류를 방지하는 역할을 합니다. |
| `unlink(path, options?)` | `path: string`, `options?: { signal?: AbortSignal }` | `Promise<void>` | 파일이나 심볼릭 링크를 삭제합니다. 디렉터리의 경우는 거부됩니다. |
| `rmdir(path, options?)` | `path: string`, `options?: { signal?: AbortSignal }` | `Promise<void>` | 빈 디렉터리를 삭제합니다. |
| `rename(oldPath, newPath, options?)` | `oldPath: string`, `newPath: string`, `options?: { signal?: AbortSignal }` | `Promise<void>` | 패스를 이름을 변경하거나 이동시킵니다. |
| `copyFile(source, destination, options?)` | `source: string`, `destination: string`, `options?: { overwrite?: boolean, signal?: AbortSignal }` | `Promise<void>` | 일반 파일을 복사합니다. `overwrite`을 생략할 경우, `true`가 됩니다. |
| `appendFile(path, data, options?)` | `path: string`, `data: BufferSource`, `options?: { signal?: AbortSignal }` | `Promise<void>` | 바이너리 데이터를 파일의 끝부분에 추가합니다. 파일이 이미 존재하지 않는 경우에는 새로 만들어줍니다. |
| `appendTextFile(path, data, encoding, options?)` | `path: string`, `data: string`, `encoding: "utf8" \| "utf-8"`, `options?: { signal?: AbortSignal }` | `Promise<void>` | UTF-8 형식의 텍스트를 파일의 끝부분에 추가합니다. 파일이 없는 경우, 해당 파일을 생성합니다. |
| `truncate(path, length?, options?)` | `path: string`, `length?: number`, `options?: { signal?: AbortSignal }` | `Promise<void>` | 파일의 크기를 지정된 바이트 길이로 조정하거나, 확장할 수 있습니다. `length`은 음의 값이 아닌 안전한 정수입니다. 생략된 경우에는 `0`가 사용됩니다. |
| `truncate(path, options)` | `path: string`, `options: { signal?: AbortSignal }` | `Promise<void>` | `options`를 두 번째 인수로 전달하여, 파일을 0바이트로 축소시킵니다. |
| `realpath(path, options?)` | `path: string`, `options?: { signal?: AbortSignal }` | `Promise<string>` | 정규화된 절대패스를 반환합니다. 패스나 구성 요소가 존재하지 않는 경우에는 reject 처리됩니다. |
| `readlink(path, options?)` | `path: string`, `options?: { signal?: AbortSignal }` | `Promise<string>` | 상징적 링크의 링크된 주소를 반환합니다. |
| `symlink(target, path, type?, options?)` | `target: string`, `path: string`, `type?: "file" \| "dir" \| "junction"`, `options?: { signal?: AbortSignal }` | `Promise<void>` | 상징적 링크를 생성합니다. `type`을 생략할 경우, `"file"`가 됩니다. `"dir"`과 `"junction"`는 디렉터리 링크를 생성합니다. |
| `symlink(target, path, options)` | `target: string`, `path: string`, `options: { signal?: AbortSignal }` | `Promise<void>` | `options`를 세 번째 인수로 전달하여, 파일 링크를 생성합니다. |
| `watch(path, listener, options?)` | `path: string`, `listener: (event: MuonFsWatchEvent) => void \| Promise<void>`, `options?: { signal?: AbortSignal }` | `Promise<MuonFsWatcher>` | 지정된 경로와 디렉터리의 경우, 해당 디렉터리 아래에 있는 항목들을 감시하고, 그 결과를 watcher로 반환합니다. |

- 네이티브 계층은 `readFile()`의 읽기 작업마다 상한을 적용합니다. 기본값은 64 MiB(`67108864`바이트)입니다.
  만약 명시된 `length`이 상한치를 초과하는 경우, 파일에 접근하기 전에 `Promise`를 거부합니다.
- `length`을 생략하는 경우, `position`부터 파일의 끝까지의 모든 바이트가 상한선 내에 있어야 합니다. 또한, 상한선까지 암묵적으로 데이터가 축소되는 일은 없습니다.
  `length`이 설정된 상한선 내에 있고, `position`가 파일의 끝 부분 이후에 위치하는 경우, 빈 `ArrayBuffer`을 반환합니다. `length: 0`의 경우도 파일에 접근하지 못하므로 빈 `ArrayBuffer`을 반환합니다.
- 네이티브 계층은 `readTextFile()`의 각 읽기 작업에도 원시 바이트 수에 대한 별도의 상한을 적용합니다. 기본값은 64 MiB(`67108864`바이트)입니다.
  최대값에 도달하는 소스만을 읽을 수 있습니다. 최대값을 초과하는 소스는 잘라내지 않고, UTF-8/NUL 검증이나 문자열화를 수행하기 전에 `Promise`을 거부합니다.

상한값은 `muon.json`의 내장 플러그인 설정으로 변경할 수 있습니다. JavaScript API의 시그니처는 변경되지 않습니다.

```json
{
  "plugin": {
    "plugins": [
      {
        "name": "internal",
        "config": {
          "fs.readFile.maxBytes": "67108864",
          "fs.readTextFile.maxBytes": "67108864"
        }
      }
    ]
  }
}
```

`fs.readFile.maxBytes`과 `fs.readTextFile.maxBytes`는 각각 바이트 수를 나타내는 부호 없는 10진 정수 문자열입니다. 빈 문자열, 부호, 공백, 소수점, 지수 표기, 단위 접미사는 허용되지 않으며 값은 `uint64_t` 범위에 있어야 합니다. 앞자리의 0과 `"0"`는 허용됩니다.
`fs.readFile.maxBytes`이 `"0"`인 경우에는, 오직 빈 범위만이 성공합니다. `fs.readTextFile.maxBytes`이 `"0"`인 경우에는, 오직 빈 소스만이 성공합니다. 잘못된 값은 기본값으로 전환되지 않으며, 내장 플러그인의 초기화가 실패하게 됩니다.
두 개의 상한치는 서로 독립적이며, 각각 해당 함수에만 적용됩니다. 둘 다 여러 작업을 합산한 결과로 생성된 할당량이 아닙니다.

`MuonFsStats`:

| 속성 또는 메서드 | 타입 | 설명 |
| :------------------ | :---------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------ |
| `type` | `"file" \| "directory" \| "symlink" \| "blockDevice" \| "characterDevice" \| "fifo" \| "socket" \| "other"` | 이것은 항목의 종류입니다. |
| `size` | `number` | 일반 파일의 바이트 크기입니다. 그 외의 경우에는 `0`입니다. |
| `mtimeMs` | `number` | 마지막으로 업데이트된 시간입니다. “Unix epoch”에서부터 시작하는 밀리초 단위로 표시됩니다. |
| `readonly` | `boolean` | 쓰기 권한 비트가 하나도 설정되어 있지 않은 경우에는 `true`입니다. |
| `isFile()` | `() => boolean` | `type === "file"`의 경우에는 `true`를 반환합니다. |
| `isDirectory()` | `() => boolean` | `type === "directory"`의 경우에는 `true`를 반환합니다. |
| `isSymbolicLink()` | `() => boolean` | `type === "symlink"`의 경우에는 `true`를 반환합니다. |

- `MuonFsDirent`은 `MuonFsStats`에 `name: string`을 더한 형태입니다.
- `name`는 읽어들인 디렉터리 내의 상대적 항목 이름입니다.

`MuonFsWatchEvent`:

| 속성 | 타입 | 설명 |
| :---------- | :-------------------------------- | :----------------------------------------------------------------- |
| `eventType` | `"rename" \| "change" \| "error"` | 통지의 유형입니다. 생성 및 삭제는 `"rename"`으로 통지됩니다. |
| `filename` | `string \| null` | 변경된 항목의 이름입니다. 모니터링 대상 자체가 변경된 경우는 `null`입니다. |
| `message` | `string` | `eventType === "error"`의 경우에 나타나는 오류 메시지입니다. |

- 안드로이드 버전의 경우, OS에서 변경 사항에 대한 알림이 도착할 때까지 기다립니다. 감시 대상을 같은 경로로 교체하거나 삭제한 후 다시 생성해도 계속 감시를 유지합니다. OS에 처리되지 않은 알림이 너무 많아지면, 마지막으로 확인된 상태와 현재 상태의 차이를 알려줍니다. 감시를 계속할 수 없는 경우에는 `error`이라는 알림을 보내서 감시를 종료합니다. [inotify의 알림 및 제한 사항들](https://man7.org/linux/man-pages/man7/inotify.7.html)
- 데스크톱 버전은 정기적으로 파일의 상태를 확인하고, 이전 상태와의 차이를 알려줍니다.
- `MuonFsWatcher`은 `close(): Promise<void>`을 가지고 있습니다.
- `close()`을 여러 번 호출해도 문제는 없습니다.
- `watch()`의 `listener`가 예외를 발생시키거나 `Promise`을 반환하는 경우, 그 오류는 무시됩니다.
  watcher를 생성하기 전에 abort가 발생하는 경우, `watch()`이 reject됩니다. 반대로, watcher 생성 후에 abort가 발생하는 경우, watcher는 닫히게 됩니다.
- 동시에 유지할 수 있는 파일 시스템 감시자는 데스크톱에서는 JavaScript 실행 컨텍스트당, Android에서는 WebView당 최대 16개입니다.
  데스크톱 버전에서 상한치를 초과하는 경우, `watch()`은 첫 번째 스냅샷을 시작하기 전에 `"Filesystem watcher limit exceeded"`에서 거부됩니다.

```js
await window.muon.fs.writeTextFile("/tmp/muon-note.txt", "hello\n", "utf8");
const text = await window.muon.fs.readTextFile("/tmp/muon-note.txt", "utf8");

const entries = await window.muon.fs.readdir("/tmp", { withFileTypes: true });
for (const entry of entries) {
  console.log(entry.name, entry.isDirectory() ? "dir" : entry.type);
}

const watcher = await window.muon.fs.watch("/tmp/muon-note.txt", (event) => {
  console.log(event.eventType, event.filename);
});
await watcher.close();
```

## muon.fs.dialogs 네임스페이스

`window.muon.fs.dialogs`는 네이티브 파일 디아로그를 표시합니다.
이 이름 공간의 함수는 파일이나 디렉터리를 생성하거나 변경하지 않고, 단지 사용자가 선택한 경로나 URI를 반환할 뿐입니다.

Windows의 선택 결과는, OS의 셸에 따라 8.3 형식의 짧은 별칭이나 `\\?\`이 붙은 경로로 나타날 수 있습니다. 지정된 초기 폴더와 문자 표기법이 반드시 같지는 않습니다. 반환된 경로를 그대로 `muon.fs`에 전달해 주세요. 파일 입출력 및 셸의 긴 경로 처리에 대해서는 별도의 제한이 있습니다. [마이크로소프트의 셸에 관한 설명](https://learn.microsoft.com/en-us/windows/win32/fileio/maximum-file-path-limitation)

| 함수 | 인수 | 반환값 | 설명 |
| :---------------------------- | :---------------------------------- | :------------------------ | :---------------------------------------------------------------------------- |
| `selectFile(options?)` | `options?: MuonFsOpenDialogOptions` | `Promise<string \| null>` | 파일을 하나 선택할 수 있는 대화상자가 나타납니다. 취소하려면 `null`을 선택하세요. |
| `selectFiles(options?)` | `options?: MuonFsOpenDialogOptions` | `Promise<string[]>` | 여러 파일을 선택할 수 있는 대화상자가 나타납니다. 취소할 경우, 빈 배열이 반환됩니다. |
| `selectDirectory(options?)` | `options?: MuonFsOpenDialogOptions` | `Promise<string \| null>` | 디렉터리를 하나 선택할 수 있는 대화상자가 나타납니다. 취소하려면 `null`을 입력하세요. |
| `selectDirectories(options?)` | `options?: MuonFsOpenDialogOptions` | `Promise<string[]>` | 여러 디렉터리를 선택할 수 있는 대화상자가 나타납니다. 취소할 경우, 빈 배열이 반환됩니다. |
| `selectSaveFile(options?)` | `options?: MuonFsSaveDialogOptions` | `Promise<string \| null>` | 저장할 파일을 선택하는 대화상자가 나타납니다. 취소하려면 `null`을 선택하세요. |

공통 옵션

| 속성 | 타입 | 설명 |
| :------------ | :----------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `signal` | `AbortSignal` | 대화상자의 작업을 중단시키는 신호입니다. |
| `title` | `string` | 이것은 대화상자의 제목입니다. |
| `defaultPath` | `string` | 초기 표시된 경로 또는 URI입니다. GTK에서는 `gtk.localOnly: false`인 경우에도 GVfs URI도 받아들입니다. |
| `buttonLabel` | `string` | 결정 버튼의 라벨입니다. |
| `modal` | `boolean` | 호출하는 브라우저의 화면을 대화상자가 표시되는 동안 비활성화할지 여부입니다. 이 옵션이 생략된 경우, 값은 `true`입니다. `true`인 경우, 소유하고 있는 창이 닫히면 대화상자는 실패하게 됩니다. |
| `showHidden` | `boolean` | 백엔드가 지원하는 경우, 숨겨진 파일들을 표시합니다. |
| `filters` | `readonly { name: string, extensions: readonly string[] }[]` | 이것은 파일 유형별 필터입니다. `extensions`은 `"png"`, `".png"`, `"*.png"`, `"*"`와 같은 형태로 지정될 수 있습니다. 각 필터에는 비어 있지 않은 `name`과 하나 이상의 확장자가 필요합니다. |
| `gtk` | `MuonFsGtkDialogOptions` | 이것은 GTK에 고유한 옵션입니다. |
| `win32` | `MuonFsWin32DialogOptions` | 이것은 Win32에서만 사용할 수 있는 옵션입니다. |

`MuonFsSaveDialogOptions` 그러면, 공통 옵션 외에도 다음과 같은 내용들을 지정할 수 있습니다.

| 속성 | 타입 | 설명 |
| :----------------- | :-------- | :------------------------------------------------------------- |
| `defaultName` | `string` | 저장 대화상자에 표시될 초기 파일의 이름입니다. |
| `confirmOverwrite` | `boolean` | 기존 파일을 덮어쓰기하기 전에 먼저 확인해야 합니다. 생략할 경우는 `true`입니다. |

GTK 고유 옵션들

| 속성 | 타입 | 설명 |
| :-------------- | :------------------ | :--------------------------------------------------------------------------------------------------- |
| `localOnly` | `boolean` | 로컬 파일에만 제한합니다. 생략된 경우는 `false`으로 처리됩니다. 이때 GVfs 위치에서 URI가 반환될 수도 있습니다. |
| `createFolders` | `boolean` | 저장 및 폴더 선택 대화상자에서 폴더 생성을 허용합니다. |
| `mimeTypes` | `readonly string[]` | 추가된 MIME 타입 필터입니다. 각 요소는 비어 있지 않은 문자열입니다. |

Win32 고유의 옵션들

| 속성 | 타입 | 설명 |
| :------------------- | :-------- | :--------------------------------------------------------------------- |
| `forceFilesystem` | `boolean` | 파일 시스템에 의해 지원되는 셸 항목만을 선택할 수 있도록 합니다. |
| `noDereferenceLinks` | `boolean` | 단축키나 링크가 가리키는 위치가 아니라, 그 링크 항목 자체를 반환합니다. |
| `dontAddToRecent` | `boolean` | 선택한 위치를, 최근에 사용한 문서에 추가하지 않습니다. |
| `noValidate` | `boolean` | 일반적인 셸 테스트를 통과하지 못하는 경로 입력을 허용합니다. |
| `strictFileTypes` | `boolean` | 입력된 파일 이름을 미리 정해진 파일 유형으로 제한합니다. |
| `pathMustExist` | `boolean` | 선택 가능한 경로가 존재해야 합니다. |
| `fileMustExist` | `boolean` | 선택된 파일이 존재하는지 확인해 주세요. |

```js
const path = await window.muon.fs.dialogs.selectFile({
  title: "Open image",
  filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg"] }],
});

if (path !== null) {
  const image = await window.muon.fs.readFile(path);
  console.log(image.byteLength);
}
```
