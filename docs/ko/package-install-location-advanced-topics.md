# 패키지 설치 경로

deb 패키지의 설치 위치는 `/usr/lib/<packageName>/`과 `/usr/bin/<packageName>`입니다.
런처 표시에 필요한 `/usr/share/applications/<desktopId>.desktop`과 `/usr/share/icons/hicolor/256x256/apps/<desktopId>.png`도 패키지가 소유하는 파일로 설치합니다.
제거할 때, 사용자의 state 디렉터리는 삭제되지 않습니다. 하지만 system desktop entry와 아이콘은 dpkg에 의해 삭제되므로, 런처가 표시되지 않게 됩니다.

AppImage는 사용자가 지정한 위치에 저장됩니다. 실행할 때는 CEF와 필요한 Node.js, 아이콘 등을 `$XDG_STATE_HOME/<appId>/runtime/`에 준비해야 합니다. 만약 지정되지 않았다면 `~/.local/state/<appId>/runtime/`를 사용합니다. 메뉴의 등록 위치는 `$XDG_DATA_HOME/applications/<desktopId>.desktop`이며, 지정되지 않았다면 `~/.local/share/applications/<desktopId>.desktop`입니다. 등록된 후의 실행 위치는 원래의 AppImage입니다. 아이콘은 일반적으로 상태 디렉토리를 참조하여 생성되며, 알림 기능이 활성화된 경우에는 사용자의 아이콘 테마에 등록됩니다.

API를 사용하여 자동 실행 기능을 활성화하면, `$XDG_CONFIG_HOME/autostart/<appId>.desktop`이 생성됩니다. 만약 지정된 값이 없다면 `~/.config/autostart/<appId>.desktop`가 생성됩니다. AppImage를 이동하거나 이름을 변경한 후에는, 반드시 직접 실행하여 등록 정보를 업데이트해 주세요. 자동 실행 기능을 비활성화하거나 다른 앱의 등록 정보를 변경하지는 않습니다.

AppImage 자체를 삭제해도, 메뉴나 자동 실행 기능, 저장된 데이터는 그대로 남아 있습니다. 삭제하려면 먼저 앱의 자동 실행 기능을 비활성화해야 합니다. 또한, 알림 기능이 활성화된 경우에는 나중에 설명할 방법을 사용하여 해당 기능을 비활성화해야 합니다. 그런 다음, 더 이상 필요하지 않은 위의 파일들과 상태 디렉토리를 삭제해야 합니다. 앱이 별도로 지정한 프로파일이나 저장 위치는 해당 설정에 따라 처리됩니다.

nsis의 기본 설치 위치는 `%LOCALAPPDATA%\Programs\<packageName>-<arch>`입니다.
표시 이름, 시작 메뉴 단축키, 삭제 항목에는 `<packageName> (<arch>)`을 사용합니다.
제거할 때는 `%LOCALAPPDATA%\<appId>.<arch>`의 runtime state도 함께 삭제됩니다.
`<arch>`은 `amd64`이거나 `i686`입니다.

## 배포 시 알림 등록

공통 알림 API는 `notifications.enabled: true`에서 빌드된 앱에서 사용할 수 있습니다. 알림의 표시, 실행 중인 작업, 종료된 앱의 재개 등은 각각 다른 조건을 충족해야 합니다. `getCapabilities()`에서 `interaction`, `launch`, `persistence`에 대해 각각 확인해보세요. [알림 API](./muon-built-in-plugin-reference.md#공통-알림-api)

### Windows

NSIS를 사용하여 이 기능을 도입하면, 현재 사용자에게 알림을 보내는 데 필요한 앱의 식별자, 이름, 아이콘, 실행 위치 등을 등록합니다. 32비트 버전과 64비트 버전은 각각 다른 식별자를 사용합니다. 일반적인 실행에서는 알림 기능과 실행 중인 작업을 활용할 수 있지만, 알림을 통해 새로운 프로그램을 실행하는 데 필요한 등록 작업은 수행되지 않습니다. 등록이 불완전한 경우는 `launch.state: "unsupported"`과 같은 이유로 확인할 수 있습니다.

알림을 그대로 유지한 상태에서 업데이트를 진행할 경우, 동일한 앱 ID와 아키텍처를 사용해야 합니다. 업데이트 전의 알림들과 저장된 미수신 이벤트들은 그대로 유지됩니다. NSIS를 사용하여 실행 위치를 변경한 경우, 등록된 정보도 새로운 실행 위치로 업데이트됩니다. 이전에 설정된 애플리케이션을 삭제해도, 새로운 실행 위치가 소유한 알림들은 삭제되지 않습니다.

NSIS 업데이트를 통해 알림을 무효화할 경우, 기존의 알림 기록과 등록 정보는 삭제된 후에 새로운 정보로 대체됩니다. 수신되지 않은 이벤트나 프로필 정보는 그대로 유지됩니다. 일반적인 삭제 작업에서는, 해당 알림 정보가 삭제되고 등록도 해제됩니다. 하지만 알림 기록을 삭제하는 데 실패할 경우, 오래된 앱은 그대로 남아 있고 오류가 발생합니다.

### Linux

종료된 앱을 알림을 통해 다시 실행하려면, 호스트 앱의 등록 API를 가진 버전 `xdg-desktop-portal 1.20` 이상이 필요합니다. KDE에서는 추가로 `xdg-desktop-portal-kde 6.2.5` 이상이 필요합니다. 이전의 Portal에서는 알림 표시와 실행 중인 작업들을 처리했습니다. 이전의 KDE에서는 종료된 앱을 다시 실행할 수 있는 보장이 없었습니다. [포털의 호스트 등록 API](https://flatpak.github.io/xdg-desktop-portal/docs/doc-org.freedesktop.host.portal.Registry.html) [KDE의 수정 사항들](https://github.com/KDE/xdg-desktop-portal-kde/commit/ddb05b229991e13a8b086bf4c006a2cd2ba55ab0)

`getCapabilities()`은 등록 여부와 Portal API를 사용할 수 있는지 여부를 확인합니다. 하지만 KDE 측의 수정 내역까지는 확인할 수 없습니다. KDE에서는 위에서 언급된 버전 조건도 반드시 확인해야 합니다. OS에 저장된 알림과 muon에 저장된 미수신 이벤트는 별개입니다. 따라서 알림 서비스가 다시 실행된 후에도 OS 측의 알림이 남아 있을 것이라고 보장할 수 없습니다. [포털 알림 기능의 사양](https://flatpak.github.io/xdg-desktop-portal/docs/doc-org.freedesktop.portal.Notification.html)

| 배포 형식 | 등록할 시기와 실행할 위치 |
| --- | --- |
| tar.gz 파일을 실행합니다. | 랜처가 처음으로 실행될 때, 사용자별로 등록됩니다. 실행되는 위치는 확장된 랜처의 위치입니다. |
| AppImage | AppImage를 처음 실행할 때, 사용자별로 등록됩니다. 실행할 위치는 원본 AppImage가 있는 위치입니다. |
| deb | 패키지를 도입할 때, 시스템에 등록해야 합니다. 실행할 위치는 `/usr/lib/<packageName>/<target>/<launcher>`입니다. |

사용자 단위로 등록할 수 있는 위치는 `$XDG_DATA_HOME`번 항목에 나와 있는 `applications/<desktopId>.desktop`, `dbus-1/services/<desktopId>.service`, `icons/hicolor/256x256/apps/<desktopId>.png`입니다. `XDG_DATA_HOME`를 생략하면 `~/.local/share`이 됩니다. deb 파일은 해당 파일들을 `/usr/share`번 항목에 위치시켜 dpkg가 관리합니다. AppImage를 수동으로 배포한 경우, 원래의 AppImage로의 알림 및 등록 정보는 생성되지 않습니다.

동일한 앱 ID를 유지하면서 업데이트를 진행해 주세요. 배포 위치나 AppImage 파일의 위치가 변경되거나 이름이 바뀌었다면, 새로운 위치에서 앱을 직접 실행해야만 등록 정보가 업데이트됩니다. 실행하기 전에는 여전히 이전의 등록 정보가 유지되므로, 알림을 통해 앱을 실행할 위치도 자동으로 변경되지 않습니다.

### Linux에서 업데이트 및 제거

앱을 종료한 후, 현재 설정된 라이브러리를 사용하여 다음 명령어를 실행할 수 있습니다. 여기서 `./my-app`은 실제 라이브러리의 이름이나 AppImage 파일의 경로로 대체해야 합니다.

```bash
# Remove this application's OS notifications.
./my-app --muon-notification-clear-history

# Remove OS notifications and this launcher's user registration.
./my-app --muon-notification-unregister
```

두 경우 모두, 저장된 상태이지만 아직 수신되지 않은 이벤트와 프로필은 삭제되지 않습니다. 등록된 항목의 소유자를 앱 ID와 시작 경로로 확인한 후, 다른 위치에 등록된 항목은 해제되지 않습니다. 알림을 삭제하는 데 실패할 경우, 등록된 항목은 그대로 남아 있으며, 오류가 발생합니다.

압축을 푼 배포 파일이나 AppImage를 삭제하려면 먼저 `--muon-notification-unregister`을 실행하세요. 알림을 비활성화한 버전으로 업데이트할 때도 이전 버전에서 등록을 해제한 다음 교체합니다. 알림을 활성화한 상태로 업데이트할 때는 기존 알림에서 앱을 실행할 수 있도록 등록을 유지합니다.

deb 시스템에 대한 등록은 dpkg를 사용하여 삭제됩니다. 패키지를 삭제하거나 알림 기능을 비활성화하기 전에, 알림을 게시한 데스크톱 사용자로서 `--muon-notification-clear-history`을 실행해 주세요. 패키지 삭제 과정에서 각 사용자의 데스크톱 세션에 있는 알림들이 모두 삭제되지는 않습니다.

## Windows에서 긴 경로 사용하기

Windows의 `user-state` 방식에서는, 배포 위치와 실행 위치를 분리합니다. 라우너는 배포된 파일들을 읽어들여, CEF와 같은 실행에 필요한 파일들을 `%LOCALAPPDATA%\<appId>.<arch>\runtime\`로 준비합니다. 배포 위치에 긴 경로를 사용하는 경우에도, 런타임 파일, 프로파일, 임시 디렉터리에는 짧고 일반적인 경로를 사용해야 합니다. `LOCALAPPDATA` 자체가 길다면, 이 방식만으로는 문제를 해결할 수 없습니다. `in-place` 방식은 배포 위치에서 실행되므로, 그 위치에 실행 시의 제한이 적용됩니다. [CEF와 같은 배치 제약들](./limitation.md#windows의-긴-경로)

`browser.profilePath`에서는 짧은 프로파일을 저장할 위치를 명확하게 지정할 수 있습니다. 이 설정으로 인해 runtime의 위치는 변경되지 않습니다. 길이는 Windows의 문자 표현 방식인 UTF-16 코드 단위로 계산되며, 종료 문자를 포함하지 않습니다. runtime의 작업 디렉터리가 260개 이상이 되면, 라우너는 준비를 시작하기 전에 오류를 반환합니다. muon이 처리하는 데이터, 설정 파일, 자산, 플러그인들의 긴 경로에 대해서는, 운영 체제의 정책을 변경할 필요가 없습니다.

NSIS 설치 프로그램은, 운영체제의 긴 경로 제한에 의존하지 않고도 설치를 수행할 수 있도록 제한되어 있습니다. 설치 위치의 최대 크기는, 함께 제공되는 파일의 이름과 계층 구조에 따라 달라집니다. 파일의 절대 경로는 260바이트 이하로, 생성될 디렉터리의 크기는 248바이트 이하가 되도록 검사됩니다. 바로가기 아이콘을 저장할 위치와, 사용자의 상태 디렉터리 내에 설치될 런타임 파일의 위치도 검사됩니다. 어느 한쪽의 크기가 최대값을 초과하는 경우, 설치가 중단됩니다. 일반적인 시작 방식에서는 오류가 표시되며, `/S`을 사용하여 비동기적으로 실행할 경우에는 종료 코드 `206`가 반환됩니다. 짧은 설치 위치나 애플리케이션 이름을 선택해 주세요.

NSIS에는 `longPathAware`이라는 기능이 추가되어 있습니다. 이 기능은 Windows에게 긴 파일을 처리할 수 있다는 것을 알려주는 역할을 합니다. 하지만, 단축키나 파일 삭제와 관련된 제한은 여전히 존재합니다. NSIS를 사용하여 앱이 나중에 상태 디렉토리에 생성한 임의의 길이의 파일들을 삭제할 수 있다는 보장은 없습니다. 긴 데이터를 저장하는 앱의 경우, 해당 데이터를 `muon.fs` 기능을 사용하여 삭제한 후에야 앱을 제거할 수 있습니다. [NSIS의 긴 경로와 관련된 주의사항들](https://nsis.sourceforge.io/Docs/Chapter4.html#longpathaware) [NSIS의 삭제 처리](https://github.com/kichik/nsis/blob/v309/Source/exehead/util.c#L176)
