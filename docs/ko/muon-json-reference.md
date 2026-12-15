# muon.json 레퍼런스

`android`항에서는 공통 설정의 적용 범위와 서명의 지정 방법에 대해서는 [Android 앱 빌드 및 배포](./android.md)를 참조하시기 바랍니다. CEF의 설정은 데스크톱 버전에 적용됩니다.

`muon.json`은 muon의 동작을 결정하는 역할을 합니다. 그리고 몇몇 기능들은 오직 이 파일에서만 결정될 수 있습니다.
특히, 작동을 허용하는 허용 목록은 프로그래밍을 통해 변경할 수 없습니다.

설정 파일은 `muon.json5`, `muon.jsonc`, `muon.json`의 순서로 검색됩니다.

> 참고: 파일의 확장자와 관계없이, 이 모든 파일들은 JSON5 형식으로 해석됩니다.

muon Vite 플러그인에서 실행할 때(`vite dev`) 설정 파일이 없거나 파일을 파싱할 수 없으면 경고를 표시하고 모든 프로젝트 설정을 기본값으로 실행합니다.
`muon run` 그렇다면, 설정 파일이 존재하지 않는 경우에는 개발용 설정만을 사용하여 프로그램이 실행됩니다. 하지만, 파일을 읽을 수 없거나 파싱이 불가능한 경우에는 오류가 발생합니다.

반면에, `muon build`에서는 설정 파일이 존재하지 않는 경우 모두 기본값으로 처리됩니다. 하지만, 존재하는 파일을 읽을 수 없거나 파싱이 불가능한 경우에는 빌드 오류가 발생합니다.
`--config`에서 명시된 설정 파일이 존재하지 않는 경우도 오류가 발생합니다.

아래는 데스크톱 버전의 `muon.json`의 예시입니다.

```json
{
  "iconPath": "icons/app.png",
  "config": {
    "apiBaseUrl": "https://api.example.com"
  },
  "browser": {
    "userAgent": "MyApp/1.0",
    "initialWindowState": "normal",
    "backgroundColor": "system",
    "titleBarType": "muon",
    "initialTitleBarVisibility": true,
    "keybinds": {
      "devtools": "f12",
      "zoomIn": "ctrl+plus",
      "zoomOut": "ctrl+minus"
    }
  },
  "network": {
    "allow": [
      "asset://main/**",
      "https://img.examples.com/images/**"
    ]
  },
  "plugin": {
    "mode": "validate",
    "pages": ["asset://main/**"],
    "plugins": [
      {
        "name": "internal",
        "config": {
          "fs.readFile.maxBytes": "67108864",
          "fs.readTextFile.maxBytes": "67108864"
        },
        "imports": [
          {
            "sources": ["src/native/**"],
            "allow": [
              "muon.environments.getConfigValues",
              "muon.environments.getCommandLine"
            ]
          },
          {
            "packages": ["@example/trusted-muon-helper"],
            "allow": ["muon.fs.readTextFile"]
          }
        ]
      },
      {
        "name": "foobar",
        "config": {
          "foobar.mode": "strict"
        },
        "imports": [
          {
            "sources": ["src/native/**"],
            "allow": ["foobar.native.*"]
          }
        ]
      }
    ]
  },
  "cdp": {
    "enable": true,
    "port": 9222
  }
}
```

## 최상위 키

| 키 | 타입 | 기본값 | 개요 |
| :--------- | :---------------- | :--------------- | :------------------------------------------------------------------- |
| `iconPath` | `string` | muon의 기본 아이콘 | 정적 애플리케이션 아이콘으로 사용될 PNG 파일입니다. |
| `config` | `readonly object` | `{}` | renderer 코드에서 참조할 수 있는, 애플리케이션용의 문자열 키-값 설정입니다. |
| `notifications` | `object` | `{ "enabled": false }` | 안드로이드와 CEF에서 공통적으로 사용할 수 있는 로컬 알림 설정입니다. |
| `android` | `object` | 없음 | [안드로이드의 빌드 및 표시 설정](./android.md)입니다. |
| `services` | `object` | `{}` | 화면과는 별개로 실행되는 서비스들의 목록입니다. |

- `iconPath`는 `.png`만을 받아들입니다. 상대 경로는 `muon.json`이 위치한 디렉토리에서 해결됩니다.
- `iconPath`는 Windows PE/NSIS, Linux 데스크톱, 그리고 부팅 시 표시되는 타이틀바 아이콘을 생성하는 데 사용되는 공통 소스입니다.
  내부적으로는, `asset://main/.muon/app-icon.png"`에 배치됩니다. 따라서, 기존의 자산에 동일한 항목이 존재하는 경우, 빌드 오류가 발생합니다.
- 만약 Windows만이나 Linux만을 별도의 아이콘으로 표시하고 싶다면, 각각 `windows.resource.iconPath`과 `linux.desktop.iconPath`를 오버라이드로 지정해야 합니다.
- 실행 중에 일반적으로 브라우저 창의 타이틀바 아이콘만 변경해야 하는 경우에는 `window.muon.browser.setTitleBarIcon()`을 사용합니다.

## services 키

서비스 ID를 키로 사용하며, 다음과 같은 값을 지정합니다. ID는 영문자로 시작하는 64자 이내의 영숫자, `_`, `.`, `-`입니다. 경로는 이 설정 파일 내의 상대 경로로 처리됩니다.

| 키 | 타입 | 기본값 및 조건 | 내용 |
| --- | --- | --- | --- |
| `runtime` | `"native" \| "quickjs" \| "node"` | 필수 | 서비스의 실행 방식입니다. `node`은 데스크톱에서 사용할 수 있습니다. |
| `artifact` | `string` | native에서 필수 | SDK를 통해 생성된 서비스의 결과물들 중에서 `muon-plugin.json` |
| `project` | `string` | Node.js에서 필수 | 이 디렉터리에는 서비스의 `package.json` 파일이 있습니다. 상대 경로의 기준은 `muon.json`입니다. |
| `entry` | `string` | QuickJS와 Node.js에서는 반드시 필요한 기능입니다. | `defineService()`을 기본 출력으로 설정하는 JS/TS 파일입니다. Node.js에서는 `project`에 대한 상대 경로를 사용합니다. |
| `autostart` | `boolean` | `false` | 사용자에 의한 덮어쓰기가 없는 경우의 상주 설정 |
| `config` | `object` | `{}` | 서비스에 전달될 문자열의 키와 값입니다. NUL은 포함되지 않습니다. |
| `plugins` | `object` | QuickJS 전용 | 네이티브 플러그인의 이름에 따라 `native`, `allow`, 그리고 원하는 `config`을 지정할 수 있습니다. |
| `android` | `object` | 안드로이드용으로는 반드시 필요한 요소입니다. | `foregroundServiceType`과 `notification`. specialUse에는 `specialUseSubtype`도 필요합니다. |

구현 예시, 안드로이드의 용도와 알림 기능, 자동 실행 설정, 화면과의 통신 방법에 대해서는 [서비스 가이드](services.md)을 참조하시기 바랍니다. 서비스에 대한 조작 권한은 `plugin`에서 별도로 지정됩니다.

## config 키

`config`은 애플리케이션용 설정을 키-값 형태로 저장합니다. 키와 값 모두 문자열이어야 하며, muon은 그 내용의 의미를 해석하지 않습니다.
muon 앱은 실제 값을 나타내는 객체를 `muon.environments.getConfigValues()`으로 가져옵니다.

muon 앱을 실행할 때 여러 설정 파일을 지정하는 경우, 각 파일의 `config` 항목들은 명령줄에서 지정된 순서대로 결합됩니다.
동일한 키는 나중에 값으로 덮어씌워지며, 경쟁하지 않는 키는 추가됩니다.
삭제를 나타내는 구문이 없기 때문에, 이후의 설정으로부터 이전의 키를 삭제할 수는 없습니다.

```json
{
  "config": {
    "apiBaseUrl": "https://api.example.com",
    "environmentName": "production"
  }
}
```

모든 값은 muon 앱에서 가져올 수 있으므로, 비밀번호나 토큰과 같은 중요한 정보를 `config`에 저장하지 마세요.
`plugin.plugins[].config`는 별도의 설정 테이블이며, 해당 네이티브 플러그인이 초기화될 때만 전달됩니다.

## notifications 키

`notifications`는 Android, Windows, Linux에서 공통적으로 사용할 수 있는 로컬 알림 설정입니다.

| 키 | 타입 | 기본값 | 용도 |
| --- | --- | --- | --- |
| `enabled` | `boolean` | `false` | 통지 API와 필요한 배포 정보를 빌드에 포함시킵니다. |
| `defaultCategory` | `string` | 없음 | `post()`에서 분류를 생략할 경우에 사용되는 ID입니다. |

```json
{
  "notifications": {
    "enabled": true,
    "defaultCategory": "orders"
  }
}
```

유효화된 상태에서도, OS의 권한을 암묵적으로 요구하지 않습니다. `plugin.plugins`에서 허용하는 함수들도 반드시 지정해야 합니다. 비활성화된 빌드의 경우, 알림 API가 공개되지 않으므로, 알림 함수의 import 및 허용 설정도 삭제해야 합니다.

`defaultCategory`는 비어 있지 않은, 최대 128개의 UTF-16 코드 단위로 구성된 문자열입니다. 안드로이드에서는 `android.notifications.channels`에 명시된 ID를 사용합니다. CEF에서는 이를 임의의 용도로 처리하며, 안드로이드용 설정은 필요하지 않습니다. 알림 아이콘, 채널, 시스템 바의 시작 설정에 대한 내용은 [안드로이드 가이드](./android.md#로컬-알림과-os-설정-화면)을 참조하십시오.

앱을 실행하기 위해서는, OS가 해당 기능을 지원해야 하며, 또한 배포 대상에 대한 등록도 필요합니다. `enabled: true`만으로는 앱이 제대로 실행될 수 없습니다. [공통 알림 API](./muon-built-in-plugin-reference.md#공통-알림-api) [배포 시 알림 등록](./package-install-location-advanced-topics.md#배포-시-알림-등록)

## browser 키

표의 기본값은 데스크톱 버전의 값입니다. 안드로이드 버전의 시작 페이지는 기본적으로 `https://main.asset.muon.invalid/index.html`입니다. [안드로이드 설정](./android.md#설정과-muon-api)

| 키 | 타입 | 기본값 | 개요 |
| :------------------------------------ | :---------------------------------------- | :------------------------ | :--------------------------------------------------------------------------------------- |
| `startPage` | `string` | `"asset://main/index.html"` | 시작 시에 처음으로 읽어들여지는 URL입니다. |
| `userAgent` | `string` | `""` (CEF의 기본 동작) | 브라우저에서 사용될 User-Agent 문자열 전체를 지정합니다. |
| `profile` | `string` | state profile | “Chromium” 프로파일을 저장하는 디렉터리입니다. |
| `initialWindowState` | `string` | `"normal"` | 시작 시의 창 상태입니다. |
| `backgroundColor` | `string` | `"system"` | 페이지가 읽어들어지기 전이나, 페이지에 배경색이 지정되어 있지 않을 경우의 브라우저 배경색입니다. |
| `titleBarType` | `string` | `"muon"` | 일반적으로 브라우저 창의 타이틀바를 구현하는 방식입니다. |
| `contextMenu` | `object` | `{"mode":"standard"}` | 페이지 영역의 네이티브 컨텍스트 메뉴 설정입니다. |
| `initialTitleBarVisibility` | `boolean` | `true` | muon이라는 커스텀 타이틀 바가 시작 시에 표시되도록 할지 여부입니다. |
| `keybind` | `object` | `{}` | 브라우저 사용에 관련된 키보드 단축키입니다. |
| `allowUnsafeJavaScriptParentAccess` | `readonly string[]` | `[]` | 팝업 창에서 주 페이지로의 JavaScript 접근을 허용하는 URL 목록입니다. |

- `userAgent`는 시스템이 시작될 때 적용되며, 메인 화면과 팝업 창에서 모두 공통적으로 사용됩니다.
  예를 들어, `"MyApp/1.0"`을 지정하면, 페이지의 로딩 과정이나 `fetch`의 HTTP `User-Agent` 헤더, 그리고 JavaScript의 `navigator.userAgent`가 그 문자열이 됩니다.
  이는 기존의 문자열에 추가하는 것이 아니라, 전체 문자열을 대체하는 것입니다. 변경 사항을 반영하려면 앱을 다시 실행해야 합니다.
  지정되지 않았거나 비어 있는 문자열인 경우에는 [CEF의 기본적인 User-Agent 동작](https://cef-builds.spotifycdn.com/docs/147.0/structcef__settings__t.html)을 사용합니다.
  여러 설정 파일을 지정한 경우, 뒤에 오는 `userAgent`이 우선적으로 적용됩니다. 생략된 파일의 경우, 앞에 있는 값이 그대로 유지됩니다. 뒤에 오는 파일에서 빈 문자열을 지정하면, 그 파일의 설정이 덮어쓰이지 않게 됩니다.
  문자열 외의 내용(예: `null` 포함된 내용) 또는 CR/LF/NUL을 포함하는 문자열은 설정 오류가 발생합니다.
  이 항목은 User-Agent 문자열에 관한 내용입니다. User-Agent Client Hints(`navigator.userAgentData` 또는 `Sec-CH-UA` 계열의 헤더)를 개별적으로 설정하는 것은 아닙니다.
- `profile`에 상대 경로를 지정한 경우, `muon.json`에서의 상대 경로로 처리됩니다.
  `profile`을 명시하지 않는 경우, 사용자의 상태 디렉터리 내의 `<appId>/profile/`가 사용됩니다.
- `initialWindowState`에는 `"normal"`, `"hidden"`, `"minimized"`, `"maximized"`, `"fullscreen"`을 지정할 수 있습니다.
  하지만, 최종적인 표시 상태는 운영체제나 창 관리자의 설정에 따라 달라질 수 있습니다.
- `backgroundColor`에는 `"system"` 또는 RGB 16진수 표현 방식인 `"RRGGBB"` / `"#RRGGBB"`를 지정할 수 있습니다.
  `"system"` OS의 밝기 설정이 수집될 수 있는 경우에는 검은색이나 흰색으로 표시됩니다. 수집할 수 없는 경우에는 CEF의 기본값이 사용됩니다.
- `titleBarType`에는 `"muon"` 또는 `"native"`을 지정할 수 있습니다.
  `"muon"`은 libmuon-ui에서 제공하는 테마에 맞춰 설계된 타이틀바를 사용합니다. `"native"`는 OS/윈도우 관리자의 기본적인 디자인 요소를 사용합니다.
  Linux에서 `"native"`를 지정하는 경우, X11에서는 윈도우 관리자의 장식 기능을 사용할 수 있습니다. 하지만 Wayland과 같은 네이티브 장식 기능을 사용할 수 없는 경우, 경고 로그가 출력되며, `"muon"`와 같은 대체 방식을 사용하게 됩니다.
  `"muon"` 타이틀바에서는, 페이지 내의 원하는 요소에 CSS를 사용하여 `-webkit-app-region: drag`를 지정할 수 있습니다. 그러면 해당 영역을 드래그하여 창의 위치를 조정할 수 있습니다.
  링크, 버튼, 입력란 등, 일반적인 페이지 조작을 수행하는 요소들에는 `-webkit-app-region: no-drag`을 지정해 주세요.
- `contextMenu.mode`에는 `"standard"`, `"disabled"`, `"custom"`를 지정할 수 있습니다.
  `"standard"`은 CEF 표준에 따른 복사/붙여넣기와 같은 메뉴를 표시하며, 등록된 muon이라는 커스텀 항목을 추가합니다.
  `"disabled"`는 표준 항목과 사용자 정의 항목을 모두 포함하여 네이티브 컨텍스트 메뉴를 표시하지 않습니다.
  `"custom"`은 CEF 표준 항목을 삭제하고, 등록된 muon이라는 커스텀 항목만을 표시합니다.
- `initialTitleBarVisibility`은, 일반적으로 브라우저 창의 타이틀바가 초기 화면에 표시될지 여부를 지정합니다.
  `false`를 지정하면, 프로그램이 실행되는 즉시 타이틀바가 표시되지 않습니다.
- 시작 시의 타이틀바 아이콘은 배포된 빌드 때 `iconPath`에서 생성됩니다.
  만약 페이지에 favicon이 지정된 경우, muon은 CEF가 제공하는 favicon URL을 순서대로 시도합니다. 처음으로 성공적으로 얻어진 이미지를 타이틀바 아이콘으로 표시합니다.
  페이지 이동 시, favicon이 존재하지 않거나, 가져오거나 변환할 수 없는 경우에는, 이미 생성된 초기 타이틀 바 아이콘이나, 내장된 muon 아이콘으로 돌아갑니다.
  favicon의 URL을 얻는 과정은, 일반적인 페이지 요청과 마찬가지로, 네트워크 제한의 대상이 됩니다.
  패비콘의 반응 크기는, 이미지 형식과 관계없이 1 MiB 이하여야 합니다. PNG 파일의 경우, 너비와 높이가 각각 256px 이하이며, 총 화소 수도 65,536 이하여야 합니다. 이러한 제한을 초과하는 파일은 사용되지 않고, 다음으로 적합한 파일이나 초기 아이콘으로 대체됩니다.
  이 제한은 타이틀바/애플리케이션/탭용 아이콘의 디코딩 과정에만 적용됩니다. 페이지 내의 일반적인 `<img>`과 같은 요소들은 CEF의 이미지 처리 과정에 맡겨집니다.
  `"muon"` 타이틀바에서는 SVG와 같은 브라우저에서 표시할 수 있는 이미지 형식을 사용할 수 있습니다. 하지만 `"native"` 타이틀바에서는 PNG 형식으로만 읽을 수 있는 이미지만 사용됩니다.
  Linux에서 `"native"`를 사용하는 경우, 타이틀바와 관련된 설정이 올바르게 반영되지 않을 수 있습니다.
- `keybind`에서는 `devtools`, `reload`, `hardReload`, `fullscreen`, `zoomIn`, `zoomOut`, `resetZoom`, `recycle`를 지정할 수 있습니다.
  값은 `"ctrl+shift+i"`과 같이, 수정 키와 키를 `+`로 연결한 문자열입니다.
  수정 키로는 `shift`, `ctrl`/`control`, `alt`, `meta`/`cmd`/`command`/`super`을 사용할 수 있습니다.
  키에는 `f1`부터 `f24`, `a`부터 `z`, `0`부터 `9`, `plus`, `equal`, `minus`, `backspace`, `tab`, `enter`/`return`, `escape`/`esc`, `space`, `insert`, `delete`/`del`, `home`, `end`, `pageup`, `pagedown`, `left`, `right`, `up`, `down`가 사용됩니다.
  빈 문자열, 수정할 키만 지정하는 경우, 동일한 단축키를 여러 번 사용하는 것은 설정 오류가 됩니다.
- `allowUnsafeJavaScriptParentAccess`은 안전성을 낮추는 설정입니다. 일반적으로 이 옵션을 지정할 필요는 없습니다.
  만약 지정된 배열이 없거나 비어 있는 경우, 팝업 창에서 부모 페이지로의 JavaScript 접근은 허용되지 않습니다.
  이 경우, popup는 `noopener`에 해당하는 독립된 창으로 열리며, `window.open()`는 `null`을 반환합니다.
  페이지 측면에서 `noopener` 또는 `noreferrer`를 지정한 경우에도, 허용 목록의 내용과 관계없이 `window.opener`은 `null`가 됩니다.

## linux 키

`linux.desktop`는 배포용 Linux 데스크톱 환경에 필요한 메타데이터입니다.
이 설정은 `muon build`과 `muon pack`의 빌드 시에만 사용됩니다. `muon-core`이나 라우너에 포함된 실행 시 설정에서는 이 설정을 적용할 수 없습니다.

```json
{
  "linux": {
    "desktop": {
      "desktopId": "com.example.my-app",
      "name": "My App",
      "comment": "Example app",
      "iconPath": "icons/app.png",
      "categories": ["Utility"],
      "startupNotify": true
    }
  }
}
```

| 키 | 타입 | 기본값 | 개요 |
| :------------------------ | :--------- | :------------------------- | :------------------------------------------------------------------------- |
| `desktop.desktopId` | `string` | `appId`으로부터 생성된 것 | `.desktop` 파일 이름, `StartupWMClass`, Wayland 앱 ID, X11 WM_CLASS입니다. |
| `desktop.name` | `string` | `package.json`이름 | 랜처에 표시되는 앱의 이름입니다. |
| `desktop.comment` | `string` | `package.json.description` | desktop entry의 `Comment`입니다. |
| `desktop.iconPath` | `string` | `iconPath` 또는 muon의 기본 아이콘 | Linux 타겟에서만 사용되는 PNG 아이콘 오버라이드입니다. |
| `desktop.categories` | `string[]` | `["Utility"]` | 이것은 데스크톱 메뉴의 카테고리입니다. |
| `desktop.startupNotify` | `boolean` | `true` | desktop entry의 `StartupNotify`입니다. |

- `desktop.iconPath`는 `.png`만을 받아들입니다. 입력된 PNG 파일은 빌드 과정에서 정규화된 후, Linux 배포판의 디렉터리에 `muon-desktop-icon.png`이라는 이름으로 저장됩니다.
- `desktopId`을 생략하면, D-Bus의 앱 ID로서 유효한 `appId`를 그대로 사용합니다. 그 외의 경우에는 `appId`의 해시를 기반으로 안정적인 ID를 생성합니다. 알림을 활성화하고 `desktopId`를 명시적으로 지정해야 하는 경우에는, D-Bus의 앱 ID로서 유효한 값이 필요합니다.
- 휴대용 배포물(.tar.gz)을 통해 실행할 경우, `muon-launcher`는 해당 파일이 저장된 위치인 `<packageName>/<target>` 디렉터리 아래에 CEF를 준비합니다. 또한, CEF 프로파일도 같은 디렉터리 내의 `profile/` 폴더에 저장됩니다. 그런 다음 `~/.local/share/applications/<desktopId>.desktop`를 생성하거나 업데이트합니다.
  이 desktop entry의 `Exec`과 `TryExec`는 해당 파일이 저장될 절대 경로를 나타냅니다. `Icon`은 일반적으로 해당 파일이 저장될 이미지의 절대 경로를 의미합니다. 알림 기능이 활성화된 경우, 사용자의 아이콘 테마에 이미지를 등록하고 `desktopId`를 사용해야 합니다.
- 동일한 위치에서 다시 부팅하는 경우, 준비된 CEF를 다시 사용할 수 있습니다. 다른 디렉터리에 배포된 파일을 통해 부팅하는 경우, 해당 위치에 따라 CEF를 준비하고 desktop entry를 업데이트해야 합니다.
- AppImage는 사용자의 상태 디렉토리에 실행 파일을 준비합니다. 메뉴나 자동 실행 기능을 활성화하기 위해 원본 AppImage를 다시 등록합니다. 이동하거나 이름을 변경한 후에는 직접 실행할 때 등록된 위치를 다시 업데이트해야 합니다. [생성 및 실행](./muon-cli-advanced-topics.md#appimage-생성-및-실행)을 참조하십시오.
- `muon pack --type deb`은 `/usr/share/applications/<desktopId>.desktop`과 `/usr/share/icons/hicolor/256x256/apps/<desktopId>.png`을 생성합니다.
  deb를 통해 설치된 runtime에는 `muon-install.json`이 포함되어 있습니다. 또한, `muon-launcher`는 사용자의 홈 디렉터리에 새로운 데스크톱 항목을 생성하지 않습니다.
  기존에 muon-managed 유형의 사용자 데스크톱 항목이 존재하는 경우에만, deb를 설치할 위치로 업데이트합니다. 알림이 비활성화된 경우에는 `/usr/bin/<packageName>`을, 활성화된 경우에는 `/usr/lib/<packageName>/<target>/<launcher>`를 실행할 위치로 설정합니다. 알림이 활성화된 경우에는 D-Bus를 사용하여 실행을 등록하기도 합니다. [배포 시 알림 등록](./package-install-location-advanced-topics.md#배포-시-알림-등록)
- 상대 경로는, 값이 정의된 파일의 디렉토리로부터 결정됩니다.
  CLI/Vite 옵션은 프로젝트의 루트 디렉토리를 의미합니다. 여기서 `muon.json`은 설정 파일이 저장된 디렉토리를 나타냅니다.
- Linux 아이콘의 처리 순서는, CLI / Vite / option의 `linuxDesktop.iconPath` 또는 `--linux-icon`와 `muon.json`의 `linux.desktop.iconPath`입니다. 그 다음으로는 통합된 `iconPath`와 `project.json.iconPath`가 있습니다. 마지막으로는 muon이라는 기본 아이콘이 사용됩니다.
- Linux 데스크톱 메타데이터의 해결 순서는, 각 필드마다 CLI/Vite 옵션, `muon.json`의 `linux.desktop`, `package.json`, 그리고 기본값을 따릅니다.

## windows 키

`windows.resource`은 배포용 Windows PE/NSIS 리소스 메타데이터입니다.
이 설정은 `muon build`과 `muon pack`의 빌드 시에만 사용됩니다. `muon-core`이나 런처에 포함된 실행 시 설정에서는 이 설정을 사용할 수 없습니다.
`windows.codeSigning` 이 역시 빌드 시에만 사용되며, 실행 시에는 설정으로 포함되지 않습니다.

```json
{
  "windows": {
    "resource": {
      "iconPath": "icons/app.png",
      "productName": "My App",
      "fileDescription": "My App",
      "companyName": "Example Inc.",
      "version": "1.2.3",
      "copyright": "Copyright Example Inc."
    },
    "codeSigning": {
      "command": "signtool",
      "args": ["sign", "/fd", "SHA256", "{path}"],
      "targets": ["runtime", "launcher", "nsisInstaller", "nsisUninstaller"]
    }
  }
}
```

| 키 | 타입 | 기본값 | 개요 |
| :--------------------- | :------- | :------------------------- | :----------------------------------------------------------------------- |
| `resource.iconPath` | `string` | `iconPath` 또는 muon의 기본 아이콘 | Windows용으로만 사용되는 PNG 아이콘의 오버라이드입니다. |
| `resource.productName` | `string` | `package.json`이름 | Windows 버전의 리소스인 `ProductName`입니다. |
| `resource.fileDescription` | `string` | `package.json.description` | Windows 버전의 리소스인 `FileDescription`입니다. |
| `resource.companyName` | `string` | `package.json.author` | Windows 버전의 리소스인 `CompanyName`입니다. |
| `resource.version` | `string` | `package.json.version` | `FileVersion`/`ProductVersion`입니다. 고정값은 4개의 요소로 정규화됩니다. |
| `resource.copyright` | `string` | `package.json.copyright` | Windows 버전의 리소스인 `LegalCopyright`입니다. |
| `resource.language` | `number` | `1033` | version resource와 icon resource의 언어 ID입니다. |
| `resource.codePage` | `number` | `1200` | 이것은 version resource의 코드 페이지입니다. |
| `codeSigning.command` | `string` | 없음 | 각 서명 대상 파일에 대해 별도로 실행되는 외부 서명 명령어입니다. |
| `codeSigning.args` | `string[]` | 없음 | 서명 명령어의 인수입니다. `{path}`은 필수입니다. |
| `codeSigning.targets` | `string[]` | 모든 서명을 해야 하는 사람들 | `runtime`, `launcher`, `nsisInstaller`, `nsisUninstaller` 중에서 하나를 선택합니다. |

- `resource.iconPath`는 `.png`만을 받아들입니다. muon은 Windows PE/NSIS가 필요로 하는 `.ico` 파일들을 빌드 과정에서 자동으로 생성합니다.
- 상대 경로는, 값이 정의된 파일의 디렉토리로부터 결정됩니다.
  CLI/Vite 옵션은 프로젝트의 루트 디렉터리에 해당합니다. 여기서 `muon.json`은 설정 파일이 저장된 디렉터리의 경로를 나타내고, `project.json`는 다시 프로젝트의 루트 디렉터리를 나타냅니다.
- Windows 아이콘의 처리 순서는, CLI/Vite 옵션의 `windowsResource.iconPath` 또는 `--windows-icon`, `muon.json`의 `windows.resource.iconPath`, 통합된 `iconPath`, `project.json.iconPath`, 그리고 muon이라는 기본 아이콘입니다.
- Windows 리소스 메타데이터의 해결 순서는, 각 필드마다 CLI/Vite 옵션, `muon.json`의 `windows.resource`, `project.json`, `package.json`의 기본값에 따라 결정됩니다.
  하지만, `muon pack`에서 `--package-version`를 지정한 경우, `resource.version`에서는 `package.json.version` 위치에 `--package-version`의 값이 사용됩니다.
  `--windows-version`, `muon.json`, `project.json`에 의한 명시적인 Windows 리소스 버전은, 여전히 `--package-version`보다 우선적으로 처리됩니다.
- Windows 코드 사이닝을 해결하는 순서는, CLI/API 옵션, Vite 플러그인의 `build.windowsCodeSigning`, `muon.json`의 `windows.codeSigning`입니다.
  `command`은 muon이 구현하는 서명 처리 과정이 아닙니다. 대신, CI나 개발자 환경에서 제공되는 `signtool`나 서명용 wrapper 스크립트를 지정합니다.
  `args`의 `{path}`는 서명 대상 파일의 경로입니다. `{target}`은 `windows-amd64`와 같은 muon 타겟을 나타냅니다. `{kind}`는 서명 대상의 종류에 따라 대체됩니다.
- `version`이 `1.2.3`인 경우, PE의 고정값과 NSIS의 `VIProductVersion` / `VIFileVersion`는 `1.2.3.0`이 됩니다.
  문자열 형태의 `FileVersion` / `ProductVersion`에는 원래의 `1.2.3`이 포함되어 있습니다.
- `muon build`은 런처의 설정 정보가 포함된 후, `muon-builder resource`를 통해 PE 파일의 리소스를 직접 업데이트합니다.
  코드사이닝 서명은, 이 PE 업데이트 이후에 `runtime`과 `launcher`에 대해 실행됩니다.
- `muon pack --type nsis`은, 동일한 해결된 메타데이터를 NSIS 스크립트로 출력합니다. `Icon`, `UninstallIcon`, `VIProductVersion`, `VIFileVersion`, `VIAddVersionKey`도 함께 출력됩니다.
  setup 본체와 `Uninstall.exe`의 표시 정보를 일치시키기 위해, NSIS에서는 PE 후처리보다는 NSIS 지시어를 사용합니다.
  `nsisInstaller`과 `nsisUninstaller`의 코드 사이닝도, NSIS의 `!finalize` / `!uninstfinalize`을 통해 실행됩니다.
  NSIS의 `Name` / `DisplayName` / installer_path / uninstall_registry_key/state에 해당하는 항목들은 Windows 아키텍처에 따라 구분됩니다. 하지만 `ProductName`과 같은 Windows 리소스 메타데이터 및 결과물 파일명은 동일한 메타데이터 규칙을 유지합니다.

## asset 키

아래는 데스크톱 버전의 자산 설정입니다. 안드로이드 버전에서는 디렉터리를 지정하여, 빌드 시 자산을 APK 파일에 포함시킵니다.

| 키 | 타입 | 기본값 | 개요 |
| :---------- | :------- | :------- | :------------------------------------------------------------------- |
| `sourcePath` | `string` | `assets` | `asset://` URL로 공개될 자산 디렉토리나 ZIP 파일입니다. |

- `sourcePath`을 생략하는 경우, 실행 파일과 같은 디렉터리에 있는 `assets`가 사용됩니다.
  상대 경로는 `muon.json`에서의 상대 경로로 해결됩니다.
  디렉터리를 지정한 경우, 그 디렉터리 내의 내용을 참조할 수 있습니다. ZIP 파일을 지정한 경우에는 ZIP 파일 내의 내용을 `asset://main/...` 형태로 참조할 수 있습니다.

> 주의: 여기에 나열되어 있지 않은 `signature`, `salt`에 대해서는, `muon build` 또는 `muon pack`가 되는 경우에 자동으로 계산되어 삽입되는 값입니다.
> 설명은 생략하겠습니다.

## network 키

아래의 설정들은 데스크톱 버전의 웹페이지와 관련된 통신에 적용됩니다. Android용으로 이러한 설정을 지정하면, 빌드 과정에서 경고가 나타납니다. WebView의 통신에는 Android의 권한과 네트워크 보안 설정이 적용됩니다. [Android 버전의 제약 사항](./limitation.md#android-webview-백엔드)

| 키 | 타입 | 기본값 | 개요 |
| :----------------- | :----------------- | :-------------- | :----------------------------------------------------------------------------------- |
| `allow` | `readonly string[]` | `["asset://**", "data:image/**"]` | 로드를 허용하는 URL 패턴들의 목록입니다. |
| `authorizedOrigin` | `readonly object[]` | `[]` | 지정된 원본에서 발생하는 요청에 대해, 추가적인 네트워크 접근을 허용합니다. |
| `localAccess.allowInsecureLocalhost` | `boolean` | `false` | localhost에서 발생하는 유효하지 않은 HTTPS 인증서 오류는 무시됩니다. |
| `localAccess.loopbackOrigins` | `readonly object[]` | `[]` | 루프백 네트워크에 대한 접근 권한을 부여하는 원본입니다. |
| `localAccess.localNetworkOrigins` | `readonly object[]` | `[]` | 로컬 네트워크에 접근할 수 있는 권한을 부여하는 원본입니다. |

- `allow`는 화이트리스트에 포함된 항목입니다.
  공용 배열을 지정하면, 로컬 아티팩트를 포함한 모든 네트워크 액세스가 허용되지 않게 됩니다.
  `data:` 프로토콜의 URL도 이 목록에 포함됩니다. 기본값으로는 `data:image/**`를 통해 이미지 데이터가 허용됩니다. 하지만 명시적인 `allow` 배열이 기본값을 대체하기 때문에, 여전히 필요한 경우에는 이 패턴을 포함시켜야 합니다.
  `data:**`는 `data:text/html,...`도 포함하기 때문에, 신뢰할 수 없는 입력으로부터 생성된 HTML이 읽혀질 경우, 임의의 HTML이나 JavaScript가 실행되거나, UI가 위장되거나, 허가된 네트워크에 접근할 수 있는 상황이 발생할 수 있습니다.
  URL 패턴에서는 `*`과 `**`를 사용할 수 있습니다.
  `*`은 `:`, `/`, `?`, `#`와는 일치하지 않습니다. 반면, `**`은 그 이후의 모든 문자와 일치합니다.
  패턴의 대문자와 소문자는 구분됩니다.
- `authorizedOrigin`의 각 요소에는 반드시 `scheme`와 `domain`을 지정해야 하며, 필요한 경우에만 `port`를 지정할 수 있습니다.
  - `scheme`과 `domain`는 소문자로 정규화됩니다.
  - `domain`에는 `:`, `/`, `?`, `#`, `*`을 포함할 수 없습니다.
  - `port`을 지정할 경우, `1`부터 `65535`까지의 정수여야 합니다.
  - 이 설정은 권한 이양과 유사한 동작을 보이므로, 요청을 보낼 수 있는 신뢰할 수 있는 원본만을 지정해야 합니다. 즉, 신뢰할 수 있는 인증 제공자와 같은 곳만을 원본으로 지정해야 합니다.
- `localAccess.loopbackOrigins`과 `localAccess.localNetworkOrigins`의 각 요소들도 마찬가지로, 동일한 `scheme`, `domain`, `port` 형태로 완전히 일치합니다.
  CEF는 페이지에 요청되는 Local Network Access 권한만을 제어할 수 있기 때문에, 실제로 허용되어야 하는 대상 URL은 `allow`이어야 합니다.
  구 CEF의 통합된 로컬 네트워크 액세스 권한은, 두 리스트 모두에 동일한 원본이 존재하는 경우에만 허용됩니다.
- `localAccess.allowInsecureLocalhost`는 브라우저 프로세스에서 Chromium의 localhost에 대한 인증서 오류를 방지하기 위해 해당 기능을 활성화합니다.
  `allow`에 의한 수신자에 대한 허가나 로컬 네트워크 접근 권한의 부여는 이루어지지 않습니다.
  유효하지 않은 개발용 인증서를 사용하여 localhost의 HTTPS 엔드포인트에 연결해야 하는 경우를 제외하고는, 그대로 두는 것이 좋습니다.
  다른 스칼라 설정과 마찬가지로 나중에 읽은 설정 파일의 값이 이전 값을 덮어씁니다. 모든 설정 파일에서 생략하면 `false`이 적용됩니다.
  `muon build`은 `muon.json`의 값을 채우는 역할을 하므로, 배포용 빌드에도 적용됩니다.

## plugin 키

표시되는 기본값은 데스크톱 버전의 값입니다. 안드로이드 버전의 경우, 외부 플러그인을 APK 형태로 포함시켜야 하며, `pages`으로 허용되는 것은 오직 애셋의 원본 메인프레임에만 해당됩니다. [안드로이드 플러그인 설정](./android.md#validate-모드에서-가져오기)

| 키 | 타입 | 기본값 | 개요 |
| :--------------------------- | :---------------------------- | :--------------------- | :-------------------------------------------------------------------------------- |
| `path` | `string` | `"./plugins"` | 외부 플러그인 파일들을 찾아서 저장하는 디렉터리입니다. |
| `mode` | `"validate" \| "simple"` | `"validate"` | 플러그인의 이름 공간과 함수의 노출 방식에 관한 내용입니다. |
| `pages` | `readonly string[]` | `["asset://main/**"]` | 플러그인의 이름 공간과 함수들을 페이지에서 참조할 수 있도록 하는 URL 목록입니다. |
| `plugins` | `readonly object[]` | `[]` | 활성화할 플러그인들의 목록입니다. |
| `plugins[].name` | `string` | 없음 | 활성화할 플러그인의 이름입니다. |
| `plugins[].config` | `readonly object` | `{}` | 플러그인이 초기화될 때 전달되는 키-값 형태의 설정값입니다. |
| `plugins[name="internal"].config["fs.readFile.maxBytes"]` | `string` | `"67108864"` | `muon.fs.readFile` 각 읽기 작업에 대한 최대 읽기 수치를 byte 단위로 지정합니다. |
| `plugins[name="internal"].config["fs.readTextFile.maxBytes"]` | `string` | `"67108864"` | `muon.fs.readTextFile` 1회당 읽을 수 있는 원시 바이트의 최대 개수를 지정합니다. |
| `plugins[].allow` | `readonly string[]` | 없음 | `simple` 모드에서 공개될 함수 경로에 대한 허용 목록입니다. |
| `plugins[].imports` | `readonly object[]` | 없음 | `validate` 모드에서 사용되는 import 명령어마다 해당하는 허용 목록입니다. |
| `plugins[].imports[].sources` | `readonly string[]` | 없음 | 프로젝트 경로에서부터의 상대적인 importer 경로 glob입니다. |
| `plugins[].imports[].packages` | `readonly string[]` | 없음 | 수입업자가 속한 NPM 패키지의 이름과 완전히 일치하는 목록입니다. |
| `plugins[].imports[].allow` | `readonly string[]` | 없음 | 그 import 규칙에 의해 허용되는 플러그인 함수의 경로입니다. |

- `path`에 상대 경로를 지정한 경우, `muon.json`에서의 상대 경로로 처리됩니다.
- `mode`에 `"validate"`를 지정하면 Vite 등의 번들러가 생성한 권한이 있는 가상 모듈을 가져와야만 플러그인 함수를 호출할 수 있습니다.
  `"simple"` 그렇다면, 기존과 같이 `window.muon`와 그 아래에 있는 이름 공간 객체들을 페이지에 공개합니다.
- `pages`은, 페이지에 플러그인 API 브리지를 삽입할지 여부만을 제어합니다.
  `"validate"`에서는 capability를 호출하기 위한 비목록형 브리지가 사용됩니다. `"simple"`에서는 `window.muon`계층이 주입 대상입니다.
  데스크톱 버전에서 페이지나 하위 자원을 읽어들일 경우, 별도로 `network.allow`을 통해 허용해야 합니다.
- 데스크톱 버전에서는 `plugins`를 생략하면, 플러그인 함수가 공개되지 않습니다. Android 버전의 `simple` 모드에서는, 생략된 경우 해당 내장 함수가 공개됩니다. 공용 배열을 지정하면, 그 배열에 포함된 함수들도 공개되지 않습니다.
  내장 플러그인을 활성화하려면, `name`에 `"internal"`를 지정해야 합니다.
  외부 플러그인을 활성화하려면, 확장자를 제외한 파일 이름을 `name`에 지정해야 합니다.
  예를 들어, `muon_fs_dialogs_gtk3.so`을 사용할 경우, `name`는 `"muon_fs_dialogs_gtk3"`이 됩니다.
  `"internal"`는 예약된 이름이며, 외부 플러그인 이름으로 사용될 수는 없습니다.
  동일한 `name`을 여러 번 지정할 수는 없습니다.
- `plugins[].config`는 해당 플러그인에 초기화 시 전달되는 설정 테이블입니다.
  만약 “미지정” 또는 `{}`이 지정되지 않았다면, 그 경우는 비어 있는 설정으로 처리됩니다.
  key는 빈 문자열로는 사용될 수 없으며, key와 value 모두 NUL 문자를 포함할 수 없습니다.
  value에 지정할 수 있는 것은 문자열뿐입니다. 빈 문자열이나 줄바꿈이 포함된 문자열도 지정할 수 있습니다. 하지만 object, array, number, boolean, null은 설정 오류가 발생합니다.
  여러 줄에 걸쳐 나타나는 값들이나, glob/정규 표현식의 구분 등, 값의 의미와 해석은 각 플러그인의 책임입니다.
- 내장 플러그인의 `fs.readFile.maxBytes`과 `fs.readTextFile.maxBytes`는 각각 `muon.fs.readFile`과 `muon.fs.readTextFile`로, 1회당 읽을 수 있는 원시 바이트의 최대 개수를 지정합니다.
  값은 ASCII 숫자만 포함한 부호 없는 10진 정수 문자열이어야 하며, 문자열 전체가 나타내는 값이 `uint64_t` 범위에 있어야 합니다. 앞에 0을 붙일 수 있습니다.
  빈 문자열, 기호, 공백, 소수점, 지수 표기법, 단위 접미사, 오버플로우는 모두 부적절한 표현입니다.
  두 경우 모두, 지정되지 않았을 경우에는 64 MiB(`67108864` 바이트)입니다. `"0"`도 유효하며, `readFile()`의 경우에는 빈 범위만 허용되고, `readTextFile()`의 경우에는 빈 소스만 허용됩니다.
  비정상적인 값은 기본값으로 되돌아가지 않으며, 해당 키 이름 뒤에 오는 `must be an unsigned decimal byte count`으로 인해 내부 플러그인의 초기화가 실패하게 됩니다.
  설정은 플러그인이 초기화될 때 결정되며, 실행 중에는 변경되지 않습니다. 변경된 설정은 다시 시작하거나 리셋할 때 반영됩니다.
  두 가지 설정은 각각 별도의 함수에만 적용되며, 여러 작업을 합산하여 얻은 할당량에는 적용되지 않습니다. `readTextFile()`은 최대 허용량까지 소스 코드를 허용하지만, 초과하는 경우에는 처리하지 않고, UTF-8/NUL 검증을 수행하기 전에 그 코드를 거부합니다.
- `plugins[].allow`은, `simple` 모드에서 플러그인이 가진 함수 경로를 `window` 계층에 공개하기 위한 허용 목록입니다.
  `simple` 모드에서는 반드시 필요한 항목입니다. `validate` 모드에서는 지정할 수 없습니다.
  `muon.fs.*`과 같은 패턴을 지정할 수 있습니다.
  `*`는 `.`의 구분선을 넘지 않습니다. 그리고 `**`은 그 이후의 모든 문자와 일치합니다.
  패턴의 대문자와 소문자는 구분됩니다.
  페이지 측에서 함수를 호출할 수 있도록 하려면, `plugin.pages`에서 해당 페이지로 API를 전달하는 것도 허용해야 합니다.
- `plugins[].imports`는 `validate` 모드에서 사용할 수 있는 임포트 허용 기능입니다.
  `validate` 모드에서 플러그인 항목을 지정할 경우, 반드시 필요하며, 비어 있는 배열은 허용되지 않습니다. `simple` 모드에서는 플러그인 항목을 지정할 수 없습니다.
  `sources`은 Vite 프로젝트의 루트에서 상대적으로 지정된 import 파일의 경로를 나타냅니다. `packages`는 import 파일에서 가장 가까운 `package.json`을 찾아서 얻은 `name`와의 정확한 일치입니다.
  프로젝트 경로 자체는 `package.json`으로, `packages`의 판단 대상이 되지 않습니다. 따라서 일반적인 소스 파일로 처리됩니다.
  `sources`과 `packages`는 하나 또는 둘 다를 지정할 수 있습니다. 둘 다 지정된 경우, 둘 중 어느 하나와 일치하면 허용됩니다.
  두 가지 모두 지정하지 않는 경우, 그건 설정 오류입니다.
- `plugins[].imports[].allow`은 `validate` 모드에서 해당 임포트 원본에게 허용되는 함수 경로입니다.
  반드시 필수적이며, 비어 있는 배열도 허용되지 않습니다.
  `plugins[].allow`과 동일한 glob 구문을 사용할 수 있으며, 데스크톱에서는 runtime 측의 권한 확인 과정에서 지정된 glob 문자열이 그대로 전달됩니다.
  반면, `muon:executor`과 같은 가상 모듈의 명명된 엑스포트를 생성할 때는, Vite 측에서 해당 함수 경로로 전환됩니다.
  내장된 플러그인의 함수 목록은 muon-ui가 가지고 있는 카탈로그에서 추출됩니다. 데스크톱에서는, 외부 플러그인의 와일드카드가 Vite dev/build 시에 `muon-plugin-inspector`으로 설정되며, 이때 `muon_init_plugin()`의 메타데이터를 통해 플러그인을 로드하고 관련 정보를 수집합니다.
  inspector는 `plugins[].config`과 `signature`/`salt`을 사용하여 초기화와 서명 검증을 수행합니다. 하지만 공개된 함수의 실제 내용은 호출되지 않습니다.
  만약 와일드카드가 어떤 구체적인 명명된 엑스포트로도 전환되지 않는 경우, Vite 측에서 오류가 발생합니다.
  안드로이드에서는, 외부 플러그인 제공자가 제공하는 JSON 형식의 함수 목록과 ABI별 SHA-256 해시 값을 사용하여, 각 플러그인의 허용된 함수들을 구체적인 함수 경로로 전환합니다. 설정 방법에 대해서는 [안드로이드의 외부 플러그인](./android.md#미리-빌드된-네이티브-플러그인)을 참조하시기 바랍니다.

> 주석: `capabilities`은 빌드 과정에서 생성되는 값입니다. 데스크톱 환경에서는 `signature`와 `salt`도 `muon build` 또는 `muon pack` 시점에 계산 및 삽입됩니다. 안드로이드에서는 이 두 항목을 지정하지 않고, ABI별 SHA-256 알고리즘을 사용합니다.
> 설명은 생략하겠습니다.

## log 키

| 키 | 타입 | 기본값 | 개요 |
| :------------------- | :------- | :--------- | :--------------------------------------------------------------- |
| `level` | `string` | `"info"` | 모든 로그 소스의 기준 로그 레벨입니다. |
| `output.type` | `string` | `"stderr"` | 로그가 출력될 위치입니다. |
| `output.path` | `string` | 없음 | `output.type`이 `"file"`의 경우에 사용되는 출력 파일의 경로입니다. |
| `sources.muon` | `string` | `"info"` | muon의 본체에 대한 로그 레벨입니다. |
| `sources.cef` | `string` | `"warning"` | CEF/Chromium의 내부 로그의 로그 레벨입니다. |
| `sources.console` | `string` | `"debug"` | 이것은 JavaScript 콘솔의 로그 레벨입니다. |
| `sources.plugin` | `string` | `"info"` | 네이티브 플러그인의 로그 레벨입니다. |

- 로그 레벨에는 `"debug"`, `"info"`, `"warning"`/`"warn"`, `"error"`, `"fatal"`, `"off"`을 지정할 수 있습니다.
`off`을 지정한 소스의 로그는 출력되지 않습니다.
- `level`를 지정하면, 모든 로그 소스의 기준 레벨이 그 값으로 설정됩니다.
  게다가, `sources`에 `muon`, `cef`, `console`, `plugin`를 지정하면, 해당 소스만을 개별적으로 덮어쓸 수 있습니다.
  `sources`만을 지정하는 경우에도, 지정되지 않은 소스들은 현재의 `level`에 맞춰진 후에 개별적으로 덮어쓰여집니다.
  따라서, 기본값인 `cef: "warning"`이나 `console: "debug"`를 유지하고 싶다면, 필요에 따라 `sources`에 그 값을 명시해 주세요.
- `output.type`에는 `"stdout"`, `"stderr"`, `"file"`를 지정할 수 있습니다.
  POSIX 환경에서는 `"syslog"`도 사용할 수 있습니다.
  Windows 환경에서는 `"debug"`과 `"eventlog"`도 사용할 수 있습니다.
- `output.type`이 `"file"`인 경우, `output.path`은 반드시 필요합니다.
- 상대 경로는 `muon.json`에서의 상대 경로로 처리됩니다. 필요에 따라 부모 디렉터리도 생성됩니다.
  파일 출력은 추가적인 작업을 통해 이루어집니다.
- `output.type`이 `"file"`이 아닌 경우, `output.path`을 지정하면 설정 오류가 발생합니다.

## cdp 키

다음은 데스크톱 버전의 원격 디버깅 설정입니다. Android 버전의 경우, `cdp.enable`을 생략하거나 `false`를 지정해야 합니다.

| 키 | 타입 | 기본값 | 개요 |
| :------- | :-------- | :----- | :----------------------------------------------- |
| `enable` | `boolean` | `false` | Chrome DevTools Protocol을 활성화합니다. |
| `port` | `number` | `9222` | DevTools Protocol의 수신 대기 포트 번호입니다. |

- `cdp.enable`을 `true`로 변환하면, 외부의 DevTools나 CDP 클라이언트에서도 연결할 수 있게 됩니다.
  이것은 개발 및 디버깅을 위한 설정입니다. 배포용 빌드에서는 필요한 경우에만 이 설정을 활성화해야 합니다.
- `port`은 반드시 `1024`에서 `65535`까지의 정수여야 합니다.

## launcher 키

| 키 | 타입 | 기본값 | 개요 |
| :--------------------- | :------- | :--------- | :---------------------------------------------------------------------------------------------------- |
| `defaultVersionPolicy` | `string` | `"tested"` | `muon-launcher.ini`에 `versionPolicy`가 저장되어 있지 않은 경우에 사용되는 CEF 버전 정책입니다. |

> 주의: 여기에 나열되어 있지 않은 `appId`은, `muon build` 또는 `muon pack`이 발생할 때 자동으로 계산되어 삽입됩니다.
> Node.js 서비스를 정의할 때, muon은 각 서비스의 `engines.node`과 muon의 대응 범위에서 `launcher.nodeRuntime`를 생성합니다. 이 값을 사용자 설정으로 지정하면 빌드 오류가 발생합니다.
