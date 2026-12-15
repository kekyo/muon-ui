# 제약 사항

## Windows의 긴 경로

Windows 버전의 `muon.fs`은, 기존의 `MAX_PATH`(종료 문자를 포함하여 총 260자)보다 긴 로컬 경로도 일반적인 방식으로 처리할 수 있습니다. 긴 경로의 경우, 관리자 권한이나 `LongPathsEnabled`의 변경, 재부팅 등의 요구 사항이 발생하지 않습니다. builder를 통해 데이터를 가져오거나, 배포하거나, 복사할 때도 동일한 방식을 적용합니다. 길이는 UTF-16 코드 단위로 계산됩니다. 예를 들어, 일본어 문자들은 1로 계산되고, 이모티콘들은 2로 계산됩니다.

이러한 대응에는, 다음과 같은 배치상의 제약이 남아 있습니다.

| 대상 | 사용 조건 |
| --- | --- |
| CEF를 실행하는 런타임, 프로파일, 임시 디렉터리 | 짧은 표준 파일 경로를 사용해 주세요. 내부 파일 이름을 추가할 공간도 필요합니다. 긴 데이터 경로에 접근할 수 있다고 해도, CEF가 같은 위치에서 실행될 수 있다는 보장은 없습니다. |
| `browser.profilePath` | 해결된 경로가 260 이상이거나, `\\?\`으로 시작하는 경우에는 실행을 거부합니다. 저장 위치를 다른 곳으로 자동으로 변경하지 않습니다. |
| 라운처의 runtime, `muon.executor`의 `cwd`, Node.js 서비스 프로젝트 | Windows의 작업 디렉터리로 사용되는 경로는 260 UTF-16 코드 단위 이하로 지정됩니다. 서비스에서 깊은 계층의 모듈을 사용하는 경우, 짧은 프로젝트 루트에서 상대 경로로 해당 모듈을 불러옵니다. |
| NSIS와 단축키 | 설치 위치는, 함께 제공되는 파일의 이름을 포함한 길이로 제한됩니다. [설치 위치에 대한 설명입니다](./package-install-location-advanced-topics.md)을 참조하시기 바랍니다. |
| 자동 시작 | 인용 부호가 포함된 Run 키의 등록 명령어 전체의 길이는 260자 이하여야 합니다. |

CEF의 배치 조건은, 참조 Chromium에 남아 있는 [실행 위치에 대한 고정된 길이 처리](https://github.com/chromium/chromium/blob/147.0.7727.138/base/base_paths_win.cc)과 [일시적인 디렉터리 등의 처리](https://github.com/chromium/chromium/blob/147.0.7727.138/base/files/file_util_win.cc)에 의해 결정됩니다. 작업 디렉터리와 프로세스의 시작 관계는 [Windows의 사양](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-setcurrentdirectory)을 참조하시기 바랍니다. 자동 시작의 최대 수는 [Run 레지스트리 키 사양](https://learn.microsoft.com/en-us/windows/win32/setupapi/run-and-runonce-registry-keys)를 참조하시기 바랍니다.

파일 시스템에는, 각 경로 요소의 길이나 전체 경로의 최대 길이도 정해져 있습니다. muon은 이름을 줄여서 처리를 계속하지 않습니다. `\\?\`으로 시작하는 확장된 길이 표기법은 분석 규칙도 다르기 때문에, 파일 I/O를 위한 표기법을 CEF 설정, 셸, URI, 외부 프로세스의 인수에 일률적으로 적용하지 마세요. [Windows의 경로 길이와 분석 규칙](https://learn.microsoft.com/en-us/windows/win32/fileio/maximum-file-path-limitation)

## Wayland와 Vulkan

현재의 CEF(`147.0.14+g76d2442`)는, Linux+Wayland 환경에서 Vulkan과 함께 사용될 때, 그 기능을 완전히 지원하지 않습니다. 대부분의 경우, 이러한 조합은 문제를 일으킬 수 있습니다. 따라서 muon에서는 Linux의 표시 엔드포인트가 Wayland으로 판단될 경우, CEF의 Vulkan 관련 기능을 자동으로 비활성화합니다.
예를 들어, `XDG_SESSION_TYPE=wayland`이나 `WAYLAND_DISPLAY`, 혹은 `--ozone-platform=wayland`이 검출된 경우가 해당됩니다.
반면에, `--ozone-platform=x11`과 같이 X11 백엔드가 명시되어 있는 경우에는, 이러한 무효화 처리를 수행하지 않습니다.

또한, GL/ANGLE 백엔드가 명시적으로 지정되어 있지 않은 Wayland 환경에서는, Vulkan을 통해 ANGLE을 사용하는 것을 피하기 위해, CEF가 ANGLE의 OpenGL 백엔드를 사용하도록 조정됩니다.

## 가상 모듈 가져오기 필터

muon 플러그인의 가상 모듈을 임포트할 때의 필터 기능은, 공급망 공격을 완전히 방지할 수 있는 것은 아니라는 점에 유의해야 합니다.
이는, 실행 시 muon 코드에 요청을 발생시킬 경우, Vite가 생성한 임의의 capability ID를 사용하여 함수 호출을 필터링하는 방식입니다.
이 ID는 추측하기 어려운 값입니다. 하지만, 로드된 번들 파일의 동적 분석을 통해, 또는 같은 페이지에서 실행되는 악의적인 코드에 의해 ID가 식별된 경우, 필터를 우회할 수 있는 가능성이 있습니다.

한편, 페이지 URL의 필터링 기능은,`validate` 모드에서는 자동으로 설정되며,`simple` 모드에서는 수동으로 설정됩니다. 이 기능은 muon 객체 자체를 JavaScript로부터 참조할 수 없게 만들기 때문에, 매우 효과적인 기능입니다.
따라서, 불필요한 플러그인 함수들을 노출시키지 않도록 항상 주의해야 합니다.

## Android WebView 백엔드

공개된 CLI를 사용하여 APK를 생성하고 검증하는 방법에 대해서는 [Android 앱 빌드 및 배포](./android.md)을 참조하십시오. Android 앱에는 [QuickJS 서비스](services.md)를 포함시킬 수 있습니다. FCM은 지원되지 않습니다.

Android의 WebView 백엔드는, WebView의 일반적인 네트워크 통신을 muon을 통해 전체적으로 가로챕니다. CEF 버전의 `network.allow`, `network.authorizedOrigin`, `network.localAccess`은 공통된 `muon.json`로 남겨질 수 있습니다. 하지만 Android에서는 이러한 설정들이 WebView의 통신을 허용하거나 거부하는 조건으로 적용되지 않으며, 명시적으로 설정해야만 경고가 발생합니다.

안드로이드에서는, Manifest의 `INTERNET`에 따라, 장치와 API 레벨에 맞게 로컬 네트워크 권한이 결정됩니다. 또한, Network Security Config도 muon보다 더 높은 수준의 제한으로 작동합니다. CORS나 CSP와 같은 웹 플랫폼의 제한들도 일반적으로 적용됩니다. `INTERNET`이 부여된 환경에서는, muon의 수신자 허용 목록이 없더라도 WebView을 통해 외부와 통신할 수 있다고 가정하시기 바랍니다.

muon 플러그인 RPC는, 신뢰할 수 있는 HTTPS 자산을 가진 원본 메인프레임에서만 허용됩니다. 외부 원본 메인프레임, 외부 iframe, 동일한 원본을 가진 iframe에서의 직접적인 RPC 요청은 거부됩니다. 다만, 동일한 원본을 가진 iframe에서 부모 페이지의 객체에 접근하는 경로까지는 안전하다고 보장할 수는 없습니다. 동일한 페이지 내의 JavaScript 코드를 각각의 소스 파일별로 인증하는 것도 불가능합니다. simple 모드에서는 공개된 API를 사용할 수 있으며, validate 모드에서는 획득된 유효한 capability 범위 내에서만 함수를 호출할 수 있습니다. CSP와 의존 관계 관리 기능을 함께 활용해 주세요. [WebMessageListener가 제공하는 출처 정보](https://developer.android.com/reference/androidx/webkit/WebViewCompat.WebMessageListener)

validate 모드에서의 `sources`・`packages`는 Vite를 통해 직접 import된 내용을 검사하는 과정입니다. 네이티브 코드에서는 capability ID와 허용된 함수들을 검사합니다. `plugin.pages`은 생략될 수 있으며, 비어 있는 배열, `asset://main/**`, `https://main.asset.muon.invalid/**`와 같은 경우도 처리됩니다. 그 외의 조건들은 빌드 시에 거부됩니다. 비어 있는 배열의 경우, 브리지 기능이 중단됩니다. origin 규칙은 완전한 URL을 필터링하는 것이 아니므로, CEF의 페이지 URL glob와 완전히 호환되지는 않습니다. [WebViewCompat의 주입 규칙들](https://developer.android.com/reference/androidx/webkit/WebViewCompat)

공개용 APK의 자산들은 `https://main.asset.muon.invalid`에 고정되어 있습니다. 이 호스트는 muon이 로컬에서 처리하며, 존재하지 않는 자산들은 외부 네트워크로 전송되지 않습니다. 여러 자산 호스트나 고유한 호스트로의 변경은 공개 빌드에서는 지원되지 않습니다. 과거의 구성 방안과 검증 과정에 대한 자세한 내용은 [네트워크 필터 검증 기록](../../filter-limitation.md)를 참조하시기 바랍니다.

현재의 안드로이드 버전의 `muon.fs`는, 안드로이드 OS가 허용하는 실제 파일 시스템 경로만을 처리할 수 있습니다. `content://` URI의 직접 지정과 `muon.fs.dialogs`는 지원되지 않습니다. `muon.launcher`와 `muon.executor`도 공개하지 않습니다. 외부 네이티브 플러그인은 APK에 함께 포함된 형태로, simple 모드와 validate 모드 모두에서 사용할 수 있습니다. 하지만 설치된 후에는 APK 외부에서 추가하는 기능은 없습니다. [외부 플러그인 설정](./android.md#미리-빌드된-네이티브-플러그인)

## Linux에서 CEF 샌드박스 활성화 시 제약 사항

일반적인 muon 배포물에서는 CEF 샌드박스를 비활성화해두고 있습니다. setuid 방식을 사용하는 경우, `muon pack --type deb --linux-sandbox=setuid`에서 생성된 deb 파일을 APT를 통해 설치해야 합니다. 이 방식을 사용하려면 시스템 영역에 샌드박스를 설치해야 하며, 또한 root가 소유하는 샌드박스 관련 프로그램도 필요합니다. [CEF sandbox의 Linux 설정](https://chromiumembedded.github.io/cef/sandbox_setup.html#linux)

AppImage와 tar.gz는 setuid 방식을 지원하지 않으므로, 패킹 과정에서 위와 같은 설정을 거부합니다. AppImage를 실행할 때는 관리자 권한을 얻거나, 호스트의 sandbox 설정을 변경할 수 있는 기능도 없습니다.
