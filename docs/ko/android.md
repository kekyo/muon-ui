# Android 앱 빌드 및 배포

muon-ui npm 패키지로 웹 에셋을 포함한 Android APK를 만들 수 있습니다. Vite 빌드와 공개 CLI를 사용하므로 Gradle이나 JNI 소스를 수정할 필요가 없습니다. 배포한 APK는 개발 서버 없이 실행할 수 있습니다.

공개된 CLI를 사용하면, debug APK와 서명된 release APK를 만들 수 있습니다. [백그라운드 서비스](services.md)에는 C/C++ 또는 QuickJS를 사용하여 실행되는 JS/TS가 포함될 수 있습니다. FCM과 공개된 CLI를 사용하여 AAB 파일을 생성하는 기능은 지원되지 않습니다.

## 필수 환경

| 항목 | 조건 |
| --- | --- |
| 빌드 PC | Linux x64 |
| Node.js/npm | Node.js 24에서 검증했습니다. Vite를 비롯한 의존 패키지의 실행 요건을 충족해야 합니다 |
| JDK | 17~25. 21.0.12.1과 25.0.3에서 실행을 검증했습니다 |
| Android SDK | Platform `platforms/android-37.0`, Build Tools `build-tools/36.0.0` |
| Gradle/AGP | 포함된 Gradle Wrapper로 Gradle 9.4.1과 AGP 9.2.1 사용 |
| 앱 ABI | `arm64-v8a`과 `x86_64`. 기본적으로 둘 다 포함되어 있습니다. |
| 기기 | 실기기는 Pixel 6(API 37), x86_64 에뮬레이터는 API 33, 35, 36, 37에서 검증했습니다. 16 KiB 페이지는 API 36과 37에서 검증했습니다 |

일반 앱을 빌드할 때 NDK, CMake 또는 muon 소스가 필요하지 않습니다. muon의 Java 및 네이티브 구성 요소는 미리 빌드한 AAR로 npm 패키지에 포함되어 있습니다. Gradle과 AndroidX 등을 처음 다운로드할 때는 네트워크 연결이 필요합니다. Android Studio를 설치하거나 기기를 연결하지 않아도 빌드할 수 있습니다.

APK를 설치하기 위한 최소 API 수준은 24입니다. OS 버전 외에도, 아래에 나열된 WebView 기능도 필요합니다. WebView는 `WEB_MESSAGE_LISTENER`, `WEB_MESSAGE_ARRAY_BUFFER`, `DOCUMENT_START_SCRIPT`이 필요하며, 이 기능들이 없으면 시작 화면에 관련된 오류 메시지가 표시됩니다. 확인된 WebView 버전은 Pixel 6의 경우 153.0.8010.36이며, 에뮬레이터의 경우 149.0.7827.5입니다. arm64 아키텍처에서 16 KiB의 메모리 할당은 이미 검증된 상태입니다. 실행 검증은 arm64에서는 Pixel 6의 4 KiB 크기로 이루어지며, x86_64 에뮬레이터에서는 4 KiB와 16 KiB 크기로 이루어집니다. [WebView 기능 감지](https://developer.android.com/reference/androidx/webkit/WebViewFeature) [16 KiB 페이지 지원](https://developer.android.com/guide/practices/page-sizes)

JDK와 [Android CLI](https://developer.android.com/tools/agents/android-cli)을 준비한 다음, SDK의 라이선스를 확인한 후, 필요한 SDK 패키지를 설치합니다.

```bash
export JAVA_HOME=/path/to/jdk-21
export ANDROID_HOME="$HOME/Android/Sdk"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH"
android --sdk="$ANDROID_HOME" sdk install platforms/android-37.0 build-tools/36.0.0 platform-tools
```

SDK와 JDK의 설치 위치는 환경에 맞게 결정해야 합니다. `platform-tools`은 실제 기기에 설치할 때 사용됩니다. muon의 `prepare`는 SDK/JDK가 부족하거나 버전이 일치하지 않는 경우를 진단하고, 정식 버전의 Gradle을 준비합니다. SDK/JDK의 설치나 라이선스 동의는 하지 않습니다.

## Vite 프로젝트에 추가하기

기존의 Vite 및 TypeScript 프로젝트에서 muon-ui를 개발 의존성으로 추가합니다.

```bash
npm install -D muon-ui
```

`vite.config.ts`의 muon 플러그인을 다음과 같이 구성합니다. 기존의 React와 같은 플러그인들은 그대로 유지됩니다. 다음은 simple 모드의 예시입니다. 가상 모듈을 사용하여 import할 대상과 허용하는 함수를 지정하는 validate 모드에 대해서는 나중에 설명하겠습니다.

```ts
import { defineConfig } from 'vite';
import muon from 'muon-ui/vite';

export default defineConfig({
  plugins: [muon({
    pluginAccess: false,
    build: { targets: ['android'] },
  })],
});
```

프로젝트 하위의 `muon.json`에 앱 정보를 기재합니다. `icons/app.png`는 자신의 PNG 이미지를 사용할지, 아니면 기본 아이콘을 사용할지 결정합니다. 기본 아이콘을 사용하는 경우에는 `icon`을 생략해도 됩니다.

```json
{
  "android": {
    "applicationId": "com.example.notes",
    "label": "Muon Notes",
    "versionCode": 1,
    "versionName": "1.0.0",
    "abis": ["arm64-v8a", "x86_64"],
    "icon": "icons/app.png"
  },
  "config": { "channel": "production" }
}
```

SDK/JDK의 문제를 진단하고, Gradle을 준비합니다.

```bash
npx muon prepare --target android
```

`muon build`은 위의 Vite 설정을 사용하여, 웹 어셋을 빌드한 후 debug APK를 생성하는 과정을 수행합니다.

```bash
npx muon build --target android
```

`vite build` 하지만 같은 debug APK를 생성할 수도 있습니다. `muon build`와 `vite build` 중 한 가지만 있으면 충분합니다.

```bash
npx vite build
```

APK의 출력 위치는 `dist-muon/android/com.example.notes-1-debug.apk`입니다. 동일한 이름을 가진 `.json`에는 버전, 서명 상태, ABI, 앱 ID, 버전 정보가 기록됩니다. CLI의 `--json`을 사용해도 결과를 얻을 수 있습니다. `.muon/android`는 다음 빌드에서 대체될 영역이므로, 직접 수정하지 마세요.

Android는 `--target android` 또는 Vite 설정을 통해 명시적으로 선택됩니다. 지정된 타겟과 `--all` 옵션은 데스크톱용입니다. Vite의 개발 서버에서 안드로이드를 자동으로 실행하는 기능과 HMR은 이번 프로젝트의 범위에 포함되지 않습니다.

muon의 Vite 플러그인을 설정하지 않은 프로젝트의 경우, `--assets`에서 이미 빌드된 웹 애셋을 지정할 수 있습니다.

```bash
npx muon build --target android --assets ./dist
```

## 설정과 muon API

`android`의 각 항목들은 Vite의 `build.android`에서도 지정할 수 있습니다. 우선순위는 Vite/API의 명시적인 지정, `muon.json`, 그리고 기본값입니다. CLI의 `--app-id`와 `--name`는 `muon.json`의 앱 ID와 레이블을 덮어씁니다. 명시적으로 지정된 `build.android.applicationId`과 `label`이 있다면, 그쪽을 우선적으로 고려합니다.

| 항목 | 의미 및 기본값 |
| --- | --- |
| `applicationId` | 설치와 업데이트를 구분하는 식별자입니다. 생략된 경우, 패키지 이름에서 `dev.muon.…`을 생성합니다. |
| `label` | 랜치의 표시 이름입니다. 기본값은 패키지 이름입니다. |
| `versionCode` | 1부터 2100000000까지의 정수입니다. 기본값은 1입니다. 출시될 때마다 값이 증가합니다. |
| `versionName` | 표시되는 버전입니다. 기본값은 `package.json`의 버전입니다. |
| `abis` | 포함할 ABI입니다. 기본적으로 지원하는 두 ABI를 모두 포함합니다. |
| `minSdk` | 설치에 필요한 최소 API 레벨입니다. 런타임의 최소 API 레벨(기본값은 24)부터 목표로 하는 API 레벨까지의 정수를 지정할 수 있습니다. [안드로이드의 API 수준](https://developer.android.com/guide/topics/manifest/uses-sdk-element) |
| `features` | 각 기능에 대해, 필수인 경우는 `true`을, 선택적인 경우는 `false`를 지정해야 합니다. 예를 들어, `{"android.hardware.usb.host": true}`은 USB 호스트 기능을 필수로 만듭니다. 기본값은 비어 있습니다. [Android 기능 선언](https://developer.android.com/guide/topics/manifest/uses-feature-element) |
| `icon` | PNG 이미지 경로 |
| `libraries` | APK에 포함되는 JAR 및 AAR 파일들의 경로입니다. AAR의 매니페스트와 리소스들은 앱에 통합됩니다. 네이티브 라이브러리는 플러그인이나 그에 의존하는 파일로 지정됩니다. [안드로이드 라이브러리](https://developer.android.com/studio/projects/android-library) |
| `permissions` | 앱이 명시하는 권한들의 전체 목록입니다. 기본값은 비어 있습니다. [빌드 시 추가되는 권한과 런타임 권한](#빌드-시-추가되는-권한과-런타임-권한) |
| `permissionTargets` | 페이지에서 조회하거나 요청할 수 있는 권한의 대상 이름과, 안드로이드의 권한 이름과의 대응표입니다. 해당 권한들은 매니페스트에도 추가됩니다. |
| `sdkPath` | SDK 위치. 생략하면 `ANDROID_HOME`, `ANDROID_SDK_ROOT` 또는 PATH에 있는 adb에서 찾습니다 |
| `plugins` | 아래에서 설명하는 사전 빌드 플러그인. 기본값은 빈 목록입니다 |
| `systemBars` | 시작 시의 시스템 바와 콘텐츠 배치 |
| `notifications` | 알림 아이콘이 작은 크기로 표시되고, 정적 채널도 함께 표시됩니다. |
| `signing` | 후에 설명할 릴리스 서명 설정 부분입니다. |
| `fcm`, `quickjs` | 제공되지 않았습니다. 생략하거나, false 값만을 받습니다. |

`muon.json` 내부의 상대 경로 기준은 해당 파일의 디렉토리입니다. Vite/API에서 전달되는 경로는 프로젝트의 루트를 기준으로 합니다. `prepare`에서 SDK를 변경할 경우, 환경 변수 `muon.json` 또는 `--sdk-path`를 지정해야 합니다.

동일한 페이지의 기본 시작 URL은 `https://main.asset.muon.invalid/index.html`입니다. 만약 Vite의 `base`에 하위 경로가 있다면, 그 경로도 사용됩니다. 동일한 페이지의 경우 `asset://main/…`을 사용하고, 서버에서 전송되는 페이지의 경우에는 HTTPS URL을 `browser.startPage`로 지정합니다. 네이티브 API를 사용할 수 있는 경우는, 시작 URL과 동일한 원본에서 메인 프레임이 열리는 경우입니다.

`android.web.resourceOrigins`에는, 페이지에서 이미지 등을 가져오기 위한 추가적인 HTTPS 원본 주소를 지정합니다. 단말기 내의 HTTP 서비스를 통해 동영상을 가져오려면, `android.web.loopbackResourcePaths`에 `/video/`과 같은 디렉터리를 지정해야 합니다. 기존의 웹 애플리케이션에 시작 시 처리 과정을 추가하려면, `android.web.documentStartScript`에 JavaScript 파일을 지정해야 합니다. muon은 이 파일을 APK에 포함시킨 후, 허용된 주요 플랫폼에서 muon API의 초기화가 이루어진 직후에 실행됩니다.

자체적인 인증 기관을 사용할 경우, `android.web.certificateAuthority`에 PEM 또는 DER 형식의 공개 CA 인증서를 지정해야 합니다. 이 증명서를 신뢰할 수 있는 범위는, 해당 시작 URL의 호스트까지입니다. Android 17 이상에서는 LAN 상의 시작 페이지에 연결할 경우, `android.permissions`에 `android.permission.ACCESS_LOCAL_NETWORK`를 더해야 합니다. 처음으로 파일을 읽어보았을 때 권한이 부족한 경우, 오류 화면에서 “Allow local network access”를 선택하여 다시 시도할 수 있습니다. [안드로이드의 인증서 설정](https://developer.android.com/privacy-and-security/security-config) [LAN에 대한 접근 권한](https://developer.android.com/privacy-and-security/local-network-permission)

위치 정보에는 `navigator.geolocation`을 사용합니다. `android.permissions`에는 `android.permission.ACCESS_COARSE_LOCATION`을 지정하고, 정확한 위치 정보가 필요한 앱의 경우에는 `android.permission.ACCESS_FINE_LOCATION`도 함께 지정해야 합니다. 사용자가 화면에서 위치 정보를 요청할 때, 안드로이드에서는 허용 화면이 열립니다.

muon API는 앱의 JavaScript보다 먼저 초기화됩니다. 별도의 어댑터를 import할 필요가 없습니다. simple 모드에서 TypeScript를 사용하는 예시를 보여줍니다.

```ts
import type {} from 'muon-ui';

const runtime = await window.muon.environments.getRuntimeInfo();
const config = await window.muon.environments.getConfigValues();
await window.muon.fs.writeTextFile('note.txt', 'Saved on Android', 'utf8');
const note = await window.muon.fs.readTextFile('note.txt', 'utf8');
```

simple 모드에서는 `plugin.plugins`을 생략하면, 해당하는 내장 함수들이 공개됩니다. 하지만 알림 함수를 공개하려면 별도의 `notifications.enabled: true`가 필요합니다. 명시적으로 지정된 경우에만 해당 함수들이 공개됩니다. 비어 있는 배열이나, `internal`이 포함되지 않는 리스트의 경우에는 내장 함수들을 공개하지 않습니다. 각 항목의 `allow`를 통해 함수를 제한할 수 있으며, 직접 RPC를 구성하는 경우에도 네이티브 측에서 권한을 확인합니다.

### 빌드 시 추가되는 권한과 런타임 권한

muon은 앱이 `android.permissions`로 지정된 권한들과, 사용하는 기능에 따라 추가되는 권한들을 합쳐서 APK의 매니페스트에 명시합니다. 설정 파일에 권한들을 기재할 때는, 이름 앞에 `android.permission.`를 붙여야 합니다.

| 앱 기능 및 설정 | muon이 빌드 과정에서 추가하는 권한들 | 개발자가 지정하거나 요구하는 사항들 |
| --- | --- | --- |
| WebView의 외부 통신 | WebView를 사용하는 것만으로는 추가 기능이 제공되지 않습니다. | `INTERNET`을 선언합니다. 설치 시에 부여됩니다. |
| 서비스의 `io.http.origins`에 연결 대상이 있거나, `io.server.listen`를 지정해야 합니다. | `INTERNET` | 동일한 권한을 다시 언급할 필요는 없습니다. 평문 HTTP를 사용하는 경우, 허용된 연결 대상을 `http://`의 origin으로 지정해야 합니다. muon은 해당 호스트에 대해 네트워크 보안 설정에서 평문 통신을 허용합니다. |
| 안드로이드 서비스를 포함하여 | `FOREGROUND_SERVICE`는 서비스의 종류에 따라 달라집니다. `FOREGROUND_SERVICE_*`와 `POST_NOTIFICATIONS`도 마찬가지입니다. `shortService`에는 특정 종류에 해당하는 권한은 없습니다. | `services.<id>.android`에는 사용 목적에 맞는 `foregroundServiceType`와 실행 중인 `notification`을 지정해야 합니다. `specialUse`에는 사용 목적을 나타내는 `specialUseSubtype`도 필요합니다. |
| native 또는 QuickJS 서비스가 하나 이상 포함되어야 합니다. | `RECEIVE_BOOT_COMPLETED` 그리고, 단말기가 시작된 것을 알리는 리시버가 하나 있습니다. 모든 서비스의 초기 설정이 OFF이더라도, 이를 추가합니다. | 권한이나 리시버의 수동 등록은 필요하지 않습니다. 수신 권한은 설치 시 자동으로 부여됩니다. 서비스가 없는 APK의 경우, muon도 자동으로 추가되지 않습니다. |
| 로컬 알림을 활성화하세요 (`notifications.enabled: true`) | `POST_NOTIFICATIONS` | Android 13 이상에서는 일반적인 알림을 표시하기 위해, 화면에서 `muon.permissions.request("notifications")`을 통해 사용자의 허가를 요청합니다. 포어그라운드 서비스는 이러한 허가가 없어도 작동할 수 있습니다. 하지만 시작 시에는 알림이 필요합니다. |

단말기가 다시 부팅된 후에 서비스가 자동으로 실행되도록 하려면, 설치가 완료된 후에 앱을 한 번 열어주세요. 처음으로 잠금 해제할 때의 설정은 일반적인 앱 실행 시와 동일합니다. `services.<id>.autostart`의 초기값은 OFF입니다. 사용자가 변경한 경우, 저장된 값이 우선적으로 적용됩니다. ON 상태의 서비스는 Android의 시작 조건을 충족하면, 화면을 열지 않고도 실행됩니다. [기기 재부팅 후 자동 시작](services.md#기기-재부팅-후-자동-시작) [Android 브로드캐스트 수신 권한](https://developer.android.com/reference/android/Manifest.permission#RECEIVE_BOOT_COMPLETED)

예를 들어, WebView을 사용하여 외부의 HTTPS 사이트에 연결하려면 다음과 같이 지정해야 합니다.

```json
{
  "android": { "permissions": ["android.permission.INTERNET"] }
}
```

기본적으로는 `muon.json5`, `muon.jsonc`, `muon.json` 순으로 파일을 검색하며, 처음으로 찾은 파일을 읽습니다. Vite의 `build.android.permissions`를 지정하는 경우, 그 배열이 설정 파일의 배열보다 우선합니다. 다음 예시에서는 빌드 후의 권한 목록에 `android.permission.INTERNET`가 포함되어 있습니다. 변경할 때는 원래의 설정을 수정한 후 다시 빌드해야 합니다. [Android SDK의 apkanalyzer](https://developer.android.com/tools/apkanalyzer)

```bash
npx muon build --target android
apkanalyzer manifest permissions dist-muon/android/com.example.notes-1-debug.apk
apkanalyzer manifest print dist-muon/android/com.example.notes-1-debug.apk
```

Manifest에 명시된 내용만으로는 실제로 권한을 부여하는 대화상자가 열리지 않습니다. 예를 들어, 위치 정보 서비스의 경우, muon이 추가하는 `FOREGROUND_SERVICE_LOCATION` 외에도, 앱 개발자가 `ACCESS_COARSE_LOCATION` 또는 `ACCESS_FINE_LOCATION`과 같은 권한을 선언하고 사용자의 허가를 받아야 합니다. 백그라운드에서 작업을 시작하려면, 조건에 따라 `ACCESS_BACKGROUND_LOCATION`의 권한도 필요합니다. 화면에서는 다음과 같은 절차를 통해 선언된 권한을 요청할 수 있습니다. [위치 정보 서비스의 요구사항](https://developer.android.com/develop/background-work/services/fgs/service-types#location) [안드로이드의 알림 권한](https://developer.android.com/develop/ui/compose/notifications/notification-permission) [네트워크 보안 설정](https://developer.android.com/privacy-and-security/security-config)

### Android 런타임 권한

페이지에서 권한을 사용하려면, 대상 이름과 Android의 권한 이름을 `android.permissionTargets`에 선언해야 합니다. 예를 들어, `{ "mic": "android.permission.RECORD_AUDIO" }`를 지정하고, 내장 함수의 허용 목록에 `muon.permissions.mic.getState`와 `muon.permissions.mic.request`를 추가합니다. 이렇게 하면, 페이지에서 `muon.permissions.getState("mic")`를 검색할 수 있으며, 앞서 언급된 Activity에서는 `muon.permissions.request("mic")`를 호출하여 허가를 요청할 수 있습니다. 다른 대상을 사용하려면, 그 대상의 조작도 허용해 주셔야 합니다.

반환값은 `"granted"` (허용됨), `"denied"` (허용되지 않음), `"not-required"` (이 OS에서는 요청할 필요가 없음) 중 하나입니다. OS가 요청을 중단하거나 화면에 내용이 표시되지 않는 경우, Promise는 실패합니다. [Android 런타임 권한](https://developer.android.com/training/permissions/requesting)

각 장비에 대한 승인을 요청하는 플러그인은, 기존의 네이티브 플러그인 카탈로그에 `muon.permissions.<target>.getState`과 `muon.permissions.<target>.request`를 등록합니다. 인수로는 플러그인이 발행한 연결 ID(문자열)를 받아서, 권한 상태를 문자열로 반환합니다. 장비를 지정하지 않는 권한 관련 작업의 경우, 인수 없이도 등록할 수 있습니다. OS의 결과가 도착할 때까지 요청을 보류시킵니다. 장비를 제거할 경우, 이전의 ID로의 요청은 `permission_target_gone`을 통해 실패로 처리됩니다. 기기를 열 때도, 플러그인이 허가를 받았는지 반드시 확인해 주세요.

예를 들어, 플러그인이 `attachments`이라는 객체를 등록했다면, 페이지는 `muon.permissions.request({ id: "attachments", resourceId: connectionId })`을 호출합니다. `validate` 모드에서는 `muon:permissions`에서 `request`을 불러오며, 이 호출 원인에 대해서는 `muon.permissions.attachments.request`을 허용합니다. 허용 목록은 제공하는 플러그인의 항목에 기록됩니다. 안드로이드에 특화된 클래스나 Manifest가 필요하다면, 플러그인의 AAR 파일을 `android.libraries`에 포함시킵니다.

### validate 모드에서 가져오기

Vite 설정의 `pluginAccess: false`을 제거하고, `muon.json`에 허용할 import 요소와 함수를 지정합니다.

```json
{
  "plugin": {
    "mode": "validate",
    "plugins": [{
      "name": "internal",
      "imports": [{
        "sources": ["src/**"],
        "allow": ["muon.environments.*", "muon.fs.readTextFile", "muon.fs.writeTextFile"]
      }]
    }]
  }
}
```

```ts
import type {} from 'muon-ui';
import { getRuntimeInfo } from 'muon:environments';
import { readTextFile, writeTextFile } from 'muon:fs';

const runtime = await getRuntimeInfo();
await writeTextFile('note.txt', 'Saved on Android', 'utf8');
const note = await readTextFile('note.txt', 'utf8');
```

`sources`에는 프로젝트의 소스 경로를, `packages`에는 허용할 npm 패키지 이름을 입력해 주세요. Vite가 직접 import를 검사하고, 생성된 capability ID와 함수의 조합을 네이티브 측에서 검사합니다. validate 모드에서는 `window.muon`을 공개하지 않습니다. 지원되지 않는 함수 이름이나, 일치하는 함수가 없는 경우에는 빌드 시 오류가 발생합니다. Android와 데스크톱용 JS는 각각의 대상을 지정하여 별도로 빌드해야 합니다.

`plugin.pages`가 생략된 경우, 신뢰할 수 있는 자산의 원본 메인프레임에서 RPC를 수신합니다. 지정할 수 있는 값은 `asset://main/**`와 `https://main.asset.muon.invalid/**`입니다. 비어 있는 배열인 경우, 브리지는 중단되며, 패스 단위와 같은 미지원 조건들은 빌드 시 거부됩니다.

`sources`・`packages`는 빌드 과정에서 발생하는 import 검사입니다. 같은 페이지 내에서 유효한 기능을 가져온 코드는 해당 허용 범위 내에서 RPC를 호출할 수 있습니다. 하지만, 각 JS 파일별로 발생하는 실행 시 인증이나, 동일한 origin을 가진 iframe에서 부모 페이지로의 접근 같은 경우는 보장되지 않습니다. WebMessage가 전송하는 정보에는 원본 주소와 메인 프레임 여부만 포함됩니다. JS 파일의 이름이나 문서의 전체 URL은 포함되지 않습니다. [WebMessageListener의 사양](https://developer.android.com/reference/androidx/webkit/WebViewCompat.WebMessageListener) [Android 버전의 제약 사항](./limitation.md#android-webview-백엔드)

`muon.fs`의 상대 경로는 앱 전용의 파일 영역을 가리킵니다. 같은 앱 ID와 서명 키를 사용한다면, 업데이트 후에도 저장된 데이터를 계속 사용할 수 있습니다. 하지만 앱을 삭제하면 해당 파일들도 함께 삭제되므로 주의해야 합니다. `content://`와 파일 선택 대화상자는 제공되지 않습니다. API의 사용 방법에 대해서는 [내장 플러그인 참조](./muon-built-in-plugin-reference.md)을 참조하시기 바랍니다. Android에서는 지원되지 않는 함수들은 공개되지 않으며, no-op로 처리될 수도 있습니다.

안드로이드 버전에서는 CEF 버전의 `network.allow`과 같은 방식으로 주소 제한을 적용하지 않습니다. 평문 HTTP는 기본적으로 비활성화되어 있습니다. 로컬 네트워크 권한과 같은 개별적인 허용 절차가 필요한 통신 기능들은 공개된 경로에서는 제공되지 않습니다. [빌드 시 추가되는 권한과 런타임 권한](#빌드-시-추가되는-권한과-런타임-권한) [Android 버전의 제약 사항](./limitation.md#android-webview-백엔드) [안드로이드의 로컬 네트워크 권한](https://developer.android.com/privacy-and-security/local-network-permission)

## 시스템 표시줄과 안전 영역

안드로이드의 상태 표시줄과 탐색 바는 `muon.android.systemBars`을 사용하여 개별적으로 제어할 수 있습니다. 시작 시의 설정값은 `muon.json`의 `android.systemBars` 또는 Vite의 `build.android.systemBars`에 기록해야 합니다.

```json
{
  "android": {
    "systemBars": {
      "statusBar": { "visible": true, "icons": "dark" },
      "navigationBar": { "visible": true },
      "contentLayout": "safe-area"
    }
  }
}
```

기본적으로는 `safe-area`이 설정되어 있습니다. OS가 바의 뒤쪽까지 그래픽을 표시하는 환경에서도, muon은 WebView의 바와 노치 사이에 여유 공간을 확보합니다. `edge-to-edge`에서는 WebView를 가장자리까지 배치하고, 페이지 측면에서는 CSS 변수 `--muon-safe-area-top` 등을 사용하여 조작 가능한 요소들을 피합니다. 이 변수는 웹 측에서 여전히 필요한 여유 공간이므로, `safe-area`에서는 0으로 설정됩니다. 네이티브 측과 CSS 측에서 동일한 여유 공간을 두 번 더 추가하지 마세요.

실행 중인 `configure()`은 지정된 항목만을 업데이트합니다. 기존의 fullscreen API와도 요청 상태를 공유하며, Activity가 재생성될 때 실행 중인 요청을 복원합니다. 프로세스를 새로 시작할 경우, 빌드 시 설정된 값으로 시작됩니다. 위쪽 및 아래쪽의 바를 숨기더라도, 사용자는 OS의 스와이프 조작을 통해 이를 일시적으로 표시할 수 있습니다. `getState().actual`는 OS가 보고하는 값이며, 이 일시적인 표시를 반드시 감지할 수 있는 것은 아닙니다.

안드로이드의 버전이나 멀티윈도우 기능 등에 따라, 운영체제가 표시 요청을 조정할 수 있습니다. 요청된 값과 실제로 표시된 값을 분리하여 처리해야 합니다. API 24/25에서는 탐색바의 진한 색상 아이콘을 지정할 수 없습니다. API와 CSS 변수에 대한 자세한 내용은 [내장 플러그인 참조](./muon-built-in-plugin-reference.md#android-시스템-표시줄과-안전-영역)을 참조하십시오. 운영체제 측의 조건에 대해서는 [안드로이드의 에지투-에지 모드](https://developer.android.com/develop/ui/views/layout/edge-to-edge)를 참조하십시오.

## 로컬 알림과 OS 설정 화면

알림을 사용할 경우, 공통된 `notifications`을 활용하여 알림을 활성화해야 합니다. 또한, 안드로이드용의 작은 아이콘과 용도를 `android.notifications`에 지정해야 합니다. 용도별 ID는 API 26 이상의 OS 채널 ID로도 사용될 수 있습니다.

```json
{
  "notifications": { "enabled": true, "defaultCategory": "orders" },
  "android": {
    "notifications": {
      "smallIcon": "icons/notification.png",
      "channels": [
        {
          "id": "orders",
          "name": "Orders",
          "description": "Order progress and collection",
          "importance": "default"
        }
      ]
    }
  }
}
```

`smallIcon`는 24~1024픽셀 크기의 정사각형 PNG 이미지입니다. 투명한 배경 위에 흰색의 실루엣이 그려진 이미지가 필요합니다. 색상이 있는 이미지나, 완전히 불투명한 이미지, 또는 라이너 아이콘을 사용하는 것은 허용되지 않습니다. 빌드 과정에서 각 화면에 맞는 24dp 크기의 아이콘들이 생성됩니다. 일반적인 앱 아이콘은 여전히 `android.icon`와 같은 방식으로 지정됩니다.

앱을 실행하거나 알림을 게시할 때, 권한 관련 대화상자가 자동으로 열리지는 않습니다. 알림을 활성화한 빌드에서는 사용자에게 해당 기능의 용도를 설명한 후에야 권한을 요청해야 합니다. 알림을 비활성화한 빌드에서는 알림 API를 공개하지 않습니다. [빌드 시 추가되는 권한과 런타임 권한](#빌드-시-추가되는-권한과-런타임-권한)

알림을 활성화하면, 권한이 적용될 대상의 이름인 `notifications`이 등록됩니다. 다음 예시를 validate 모드에서 사용하려면, 페이지에서 `muon.permissions.notifications.request`, `muon.notifications.getStatus`, `muon.notifications.post`에 대한 권한을 허용해 주세요.

```ts
import { getStatus, post } from "muon:notifications";
import { request } from "muon:permissions";

const permission = await request("notifications");
if (permission !== "denied" && (await getStatus()).app.state === "enabled") {
  await post({
    id: "order-42",
    title: "Order ready",
    body: "Your order is ready to collect.",
    data: { orderId: 42 },
  });
}
```

정적 채널은 앱이 실행될 때 자동으로 등록됩니다. 동적으로 채널을 추가하려면, 게시하기 전에 `ensureChannel()`을 호출해야 합니다. 기존 채널의 중요도나 사용자 설정은 덮어쓰지 않습니다. API 24·25에는 채널 기능이 없으므로, 빌드 시 명시된 분류를 사용해야 하며, `ensureChannel()`와 `getChannel()`은 사용할 수 없습니다. `defaultCategory`는 정적으로 명시된 ID를 참조해야 합니다. [안드로이드 채널](https://developer.android.com/develop/ui/views/notifications/channels)

OS 설정 화면을 열려면 `muon.android.settings.open()`을 사용합니다. 이 기능은 앱 정보, 알림 전체, 등록된 채널 등과 관련된 화면들을 열 수 있습니다. 다시 로그인한 후에는 `muon.permissions.getState("notifications")`나 `getStatus()`을 다시 가져와야 합니다. 화면을 열었을 때, 사용자가 설정을 변경했는지 여부는 알 수 없습니다.

알림 처리는 앱이 종료된 상태에서도 수신될 수 있으며, 페이지 초기화 전에 수신된 이벤트도 저장됩니다. 구독 및 미수신 목록을 함께 사용하여, `eventId`으로 중복을 제거한 후 수신 확인을 해주세요. APK 업데이트로 인해 OS상의 알림이 삭제된 경우에도, 동일한 앱 ID와 데이터를 유지하는 업데이트의 경우, 저장된 미수신 이벤트를 다시 얻을 수 있습니다. 자동 재게시는 이루어지지 않습니다. [이벤트와 저장 가능한 최대 개수](./muon-built-in-plugin-reference.md#알림-이벤트와-수신-확인) [안드로이드 업데이트 시의 알림 처리](https://android.googlesource.com/platform/frameworks/base/+/1cdfff555f4a21f71ccc978290e2e212e2f8b168/services/core/java/com/android/server/notification/NotificationManagerService.java#2010)

예약 알림이나 FCM, 또는 알림을 직접 처리하는 백그라운드 작업은 현재 제공되지 않습니다. 알림 버튼을 클릭하면 해당 앱을 열고 작업 ID를 전달해야 합니다. 화면이 종료된 후에도 계속해서 작업을 수행하려면 [서비스](services.md)을 사용할 수 있습니다.

## 릴리스 APK 서명하기

Vite 설정을 사용하는 경우, `muon pack`에서 웹 어셈트의 빌드부터 release APK의 생성, 서명, 검증까지 모든 과정을 수행합니다. 미리 `muon build`나 `vite build`을 실행할 필요는 없습니다.

자신이 직접 관리할 키스토어를 준비하여, 웹 어셈트나 Vite의 `public` 디렉토리 외부에 저장해 주세요. 다음은 새로운 키를 생성하는 예시입니다. `keytool`의 대화상자에서 비밀번호와 인증서 정보를 입력해 주세요.

```bash
mkdir -p "$HOME/.local/share/notes-signing"
keytool -genkeypair -keystore "$HOME/.local/share/notes-signing/release.p12" \
  -alias release -keyalg RSA -keysize 2048 -validity 10000
```

`muon.json`의 `android.signing`에, 키의 위치와 비밀번호를 전달할 환경 변수의 이름을 지정합니다. `keystore`에는 실제 경로를 입력하세요. 문자열 내의 `$HOME`는 확장되지 않습니다.

```json
{
  "keystore": "/home/me/.local/share/notes-signing/release.p12",
  "keyAlias": "release",
  "storePasswordEnv": "NOTES_STORE_PASSWORD",
  "keyPasswordEnv": "NOTES_KEY_PASSWORD"
}
```

만약 키와 keystore의 비밀번호가 같다면, `keyPasswordEnv`은 생략할 수 있습니다. 비밀번호 자체를 설정 파일에 기록하지 마세요. 다음은 Bash에서 입력하는 예시입니다.

```bash
read -rs -p 'Keystore password: ' NOTES_STORE_PASSWORD
export NOTES_STORE_PASSWORD
npx muon pack --target android --type apk
unset NOTES_STORE_PASSWORD
```

위의 예시에서 `NOTES_KEY_PASSWORD`을 지정한 경우, 해당 환경 변수도 함께 설정해야 합니다. CI에서는 동일한 환경 변수에 CI의 비밀 정보를 전달합니다.

검증된 release APK의 출력 위치는 `artifacts/apk/com.example.notes-1-release.apk`입니다. 동일한 이름의 `.json`에 공개 인증서의 SHA-256 해시 값을 포함시킵니다. 비밀 정보는 결과물 정보에 기록되지 않습니다. 서명 설정이 부족하거나 기본적인 debug 키가 사용된 경우에는 오류가 발생합니다. [Android 앱 서명](https://developer.android.com/studio/publish/app-signing)

업데이트된 버전에서는 `applicationId`과 서명 키를 유지하고, `versionCode`의 수를 늘려서 다시 패키징합니다. debug APK와 release APK의 서명 키는 일반적으로 다르므로, debug 버전에서 release 버전으로 전환하려면 앱을 삭제해야 합니다. 이 과정에서 저장된 데이터도 함께 삭제됩니다.

## 설치 및 동작 확인

단말기의 USB 디버깅 또는 무선 디버깅 기능을 활성화한 후, adb를 사용하여 연결합니다. 여러 단말기가 있는 경우에는 `ANDROID_SERIAL`을 지정해 주세요.

```bash
adb devices
export ANDROID_SERIAL=your-device-serial
adb install -r artifacts/apk/com.example.notes-1-release.apk
adb shell am start -W -n com.example.notes/dev.muon.runtime.MuonAppActivity
adb logcat -s MuonActivity AndroidRuntime chromium
```

시작에 실패할 경우, 화면의 오류 메시지와 logcat 결과를 확인해야 합니다. 빌드 과정에서 실패가 발생한 경우에는 CLI의 출력 결과와 `.muon/android` 파일을 확인해 주세요. APK를 다시 생성할 때도 공개된 CLI를 사용합니다.

## 미리 빌드된 네이티브 플러그인

개별 플러그인은 선택된 모든 ABI의 `.so`을 준비하여 `android.plugins`에 등록해 주세요. 권한과 플러그인에 관련된 설정은 같은 이름의 `plugin.plugins`에 기록됩니다. 소스 코드를 통해 플러그인을 빌드하는 기능은 없습니다.

```json
{
  "android": {
    "plugins": [{
      "name": "calculator",
      "soname": "libcalculator.so",
      "libraries": {
        "arm64-v8a": "plugins/arm64-v8a/libcalculator.so",
        "x86_64": "plugins/x86_64/libcalculator.so"
      },
      "metadata": "plugins/calculator.json"
    }]
  },
  "plugin": {
    "mode": "validate",
    "plugins": [{
      "name": "calculator",
      "imports": [{ "sources": ["src/**"], "allow": ["muon.calculator.*"] }],
      "config": { "precision": "double" }
    }]
  }
}
```

이 예시에서는 `import { add } from 'muon:calculator'`을 사용하여 함수를 호출합니다. 함수의 TypeScript 선언은 플러그인 제공자가 처리합니다. 내장 API도 사용할 경우에는 `internal`에 해당하는 항목을 추가해야 합니다. simple 모드에서는 `imports` 대신 `allow`를 해당 항목 아래에 지정해야 합니다.

`metadata`는 제공자가 배포하는 다음과 같은 형식의 JSON 파일입니다. 해시 문자열은 strip과 같은 처리를 거친 후, 각 라이브러리의 SHA-256 해시 값으로 대체됩니다.

```json
{
  "schemaVersion": 1,
  "functions": ["muon.calculator.add"],
  "sha256": {
    "arm64-v8a": "<소문자 16진수 64자리>",
    "x86_64": "<소문자 16진수 64자리>"
  }
}
```

validate 모드에서는 메타데이터가 필수입니다. 빌드 시에는 ABI별로 다른 해시 값을 확인하고, 각 플러그인의 함수 목록과 완전한 이름 및 와일드카드를 일치시킵니다. 실행 시에는 허용된 함수와 실제로 등록된 결과가 일치하는지 확인합니다. 일치하지 않으면 플러그인 이름을 포함한 오류 메시지가 표시됩니다. simple 모드에서는 메타데이터를 생략할 수 있지만, 지정된 경우에도 동일한 확인 작업이 수행됩니다. Android용 바이너리를 호스트에서 실행할 필요는 없습니다.

등록된 이름, SONAME, ABI, `muon_init_plugin` 등도 빌드 전에 검사됩니다. 또한, 의존하는 라이브러리와 16 KiB 크기의 데이터도 함께 검사됩니다. 플러그인에 고유한 설정값들은 문자열 형태로 표시됩니다. 공통 설정인 `signature`와 `salt`은 Android에서는 허용되지 않습니다. 대신 메타데이터의 ABI에 따라 결정되는 SHA-256 알고리즘을 사용합니다. 버퍼, 양방향 콜백, 반환된 함수의 프록시 및 그 해방은 공통된 플러그인 ABI에 따라 작동합니다. [플러그인 개발](./muon-plugin-develop.md)

## 서비스 및 미지원 기능

서비스의 종류나 통신 설정에 따라, APK에 필요한 권한도 달라집니다. [빌드 시 추가되는 권한과 런타임 권한](#빌드-시-추가되는-권한과-런타임-권한)

FCM의 알림 전송 및 백그라운드 처리는 후속 작업입니다. 이번에 배포된 APK는 Firebase 설정 없이도 작동합니다.

QuickJS 서비스는 개발용 PC에서 단일 ESM으로 번들링된 후, 허용된 네이티브 모듈들을 외부 참조로 남겨둡니다. 코드를 APK에 포함시켜 앱과 함께 업데이트됩니다. 영구적인 데이터는 코드와 분리됩니다. 어떤 npm 패키지든, Node.js 전체와의 호환성도 제공되지 않습니다. JavaScript만을 독립적으로 업데이트하는 기능도 제공되지 않습니다. 설정 및 실행 환경에 대한 자세한 내용은 [서비스 가이드](services.md)을 참조하십시오.
