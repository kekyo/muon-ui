# muon CLI

Android용 `prepare`, `build`, `pack --type apk`에 대해서는 [Android 앱 빌드 및 배포](./android.md)를 참조하시기 바랍니다. 아래는 데스크톱 버전에 대한 설명입니다. `--all`의 적용 대상도 역시 데스크톱 버전에만 해당합니다.

muon은 기본적으로 Vite 플러그인과 함께 사용될 것으로 예상됩니다. 하지만 Vite 플러그인을 사용하지 않고도 개발을 진행할 수도 있습니다.
그런 경우에는, `muon` CLI 명령어를 사용해야 합니다.

## muon run으로 직접 실행

Vite의 개발 서버를 사용하지 않고, 로컬에 생성된 아티팩트 디렉토리를 그대로 muon에서 열고 싶다면, `muon run`을 사용할 수 있습니다.

```bash
npx muon run
```

- `muon run`은 Vite의 개발 서버를 실행하지 않습니다. 따라서, `muon run`에서는 HMR 기능이 작동하지 않습니다.
- Vite의 `server.proxy`에 1개 이상의 정의가 있는 경우, 프록시는 Vite 개발 서버를 통해서만 사용될 수 있습니다. 따라서 실행된 애플리케이션에서는 이 기능을 사용할 수 없습니다. 이 경우, `muon run`는 stderr에 경고 메시지를 출력합니다.
- `--assets`가 명시된 경우, 기존과 같이 지정된 로컬 아티팩트를 직접 실행합니다.
- `--assets`을 생략하고, `vite.config.*`에 muon Vite 플러그인이 단 하나만 포함된 경우, `muon run`은 실행되기 전에 `vite build`를 실행합니다.
  Vite의 `build.outDir`과 `base`를 읽어들인 후, 빌드된 결과물을 `.muon/run/assets/main/` 아래에 배치합니다. 그런 다음, 그 `.muon/run/assets`를 `asset.sourcePath`로 설정하여 muon을 실행합니다.
  예를 들어, `base: "/foo/"`의 경우, 출력 결과는 `.muon/run/assets/main/foo/`에 배치됩니다. 그리고 `muon.json`에는 `browser.startPage`가 없는 경우, `asset://main/foo/index.html`가 열립니다.
- Vite나 muon 플러그인이 없는 경우, `--assets` 옵션, `muon.json`의 `asset.sourcePath`, `assets/`의 순서대로 문제가 해결됩니다.
  `asset://main/index.html`의 경우에는, `assets/main/index.html`를 참조해야 합니다. URL의 호스트 이름 부분은 하위 디렉터리로 처리됩니다.
- 만약 `vite.config.*`에 muon Vite 플러그인이 단 하나만 포함되어 있다면, `muon run`는 `muonPath`, `cefPath`, `stagePath`, `enableDebugger`, `allowInsecureLocalhost`, `build.configPath`을 읽어들입니다.
- CLI 옵션을 통해 동일한 항목을 지정한 경우, CLI 측의 설정이 우선적으로 적용됩니다. 따라서 `open`은 `muon run`에 의해 무시됩니다.
  `build: false`는 `--assets`를 생략한 Vite-backed 시작 방식에서는 오류가 발생합니다. 하지만 `--assets`을 명시적으로 지정하면, 기존과 같은 방식으로 해당 자산을 시작할 수 있습니다.
- `allowInsecureLocalhost`의 우선순위는, `--allow-insecure-localhost`, 명시된 Vite 플러그인 옵션, `muon.json`의 `network.localAccess.allowInsecureLocalhost`, `false`의 순서입니다.
  CLI 플래그를 활성화해도, 음수 방향의 CLI 형식은 존재하지 않습니다.
- muon DevTools에서, 재활용 키 바인딩과 CDP의 개발용 기본 설정을 비활성화하려면 `--no-debugger`을 지정해야 합니다.
- localhost의 개발용 HTTPS 인증서 관련 오류를 무시하려면 `--allow-insecure-localhost`을 지정해야 합니다.
  이 raw 플래그를 muon-launcher에 직접 전달하는 경우, 여전히 부팅 전에 거부됩니다.
  배포용 빌드에서 이 기능이 필요한 경우, `muon.json`의 `network.localAccess.allowInsecureLocalhost` 값을 설정해 주세요.
- `muon run`은 실행하기 전에 CEF를 준비해야 합니다. Node.js 서비스를 정의했다면, Node.js도 함께 준비해야 합니다. 또한, 스테이지 내의 `runtimes/node/bin/node`를 사용해야 합니다(Windows에서는 `node.exe`을 사용합니다).

Vite 플러그인을 사용하는 경우와 달리, 아티팩트의 호스트 이름을 기준으로 페이지를 자연스럽게 분할할 수 있습니다.
예를 들어, `asset://main/index.html`과 `asset://sub/index.html`는 CEF가 다른 원본으로 처리됩니다.
높은 수준의 보안 분리가 필요한 경우나, muon을 위한 화이트리스트 기법을 활용한 필터링에도 적용할 수 있습니다.
자세한 내용은 ‘로컬 아트토의 권한’ 관련 섹션을 참조해 주세요.

> Vite 플러그인을 사용하더라도, 자산 호스트 이름의 분리 기능은 여전히 작동합니다. 하지만 기본적으로 Vite가 생성한 콘텐츠 파일들은 모두 `main/` 아래에 저장됩니다. 따라서, 다른 자산 호스트 이름을 사용해야 하는 경우에는 Vite의 빌드 프로세스를 수동으로 조정하거나, 적절한 설정을 해야 합니다.

## 배포용 빌드

배포용 빌드를 생성하는 작업은, `muon` CLI를 통해서도 실행할 수 있습니다.

```bash
npx muon build
```

만약 `vite.config.*`에 muon Vite 플러그인이 포함되어 있다면, `muon build`는 `muon({ ... })`의 인자를 읽어들여, `vite build`와 동일한 빌드 설정을 사용합니다.
하지만, CLI 옵션을 지정한 경우, 해당 파라미터는 오버라이드됩니다.

muon Vite 플러그인이 구성되어 있지 않다면, `muon build`는 콘텐츠 빌드를 위한 npm 스크립트나 `vite build`를 자동으로 실행하지 않습니다. 대신, 이미 존재하는 아티팩트들을 하나의 디렉토리에 모아둡니다.
이 경우, 자산의 원인은 `--assets`, `muon.json`의 `asset.sourcePath`, `assets/`의 순서로 해결됩니다(`muon run`도 마찬가지입니다).

`asset.sourcePath`는 설정 파일이 저장된 디렉터리로부터의 상대 경로로 처리되거나, 절대 경로로도 취급됩니다.
자산의 원본이 디렉터리인 경우, 그 자산은 `assets.zip`에 패키징됩니다. ZIP 파일인 경우는 배포할 위치인 `assets.zip`에 그대로 복사하여 서명합니다.
또한, `package.json`의 `files`에 `README.md`이나 `LICENSE`와 같은 일반적인 파일들을 지정하면, 해당 조건을 충족하는 파일들은 배포할 디렉터리 아래로 복사됩니다.
만약 muon Vite 플러그인의 `build.distributionFiles`이 지정된 경우, `package.json`의 `files` 대신 해당 목록을 사용합니다.

데스크톱 애플리케이션에 Node.js 서비스를 정의하면, `muon build`과 `muon pack`는 해당 서비스의 코드와 실행 시 필요한 종속 파일들을 포함합니다. 배포용 라이브러리는, 각 서비스의 버전 조건을 충족하는 Node.js가 준비된 상태로 실행됩니다. 업데이트는 다음 번 실행 때에 반영됩니다.

대상을 지정하려면 `--target linux-amd64`과 같은 형식으로 명시해야 합니다. 모든 대상을 생성하려면 `--all`를 사용해야 합니다.
만약 muon Vite 플러그인이 없다면, `muon build`에 지정된 대상은 실행 중인 호스트의 대상입니다.

빌드 과정에서 생성되는 muon 애플리케이션 바이너리에 적용할 수 있는 이름이나 아이콘 등의 옵션 설정 예시를 보여줍니다.

```bash
npx muon build --icon icons/app.png --windows-version 1.2.3
npx muon build --icon icons/app.png --linux-name "My App"
```

- `--icon`은 muon 앱의 고정된 아이콘을 지정하는 것입니다. Windows PE/NSIS, Linux 데스크톱, 그리고 시작 시 표시되는 타이틀바 아이콘의 공통된 소스가 됩니다.
- Windows 타겟 환경에서는, `--windows-icon`, `--windows-product-name`, `--windows-file-description`, `--windows-company-name`, `--windows-version`, `--windows-copyright` 위치에서 라우너와 NSIS 설치 프로그램용 Windows 리소스 메타데이터를 덮어쓸 수 있습니다.
  `--windows-icon`는 Windows 타겟용으로만 사용되는 아이콘 오버라이드입니다.
  동일한 값은 `muon.json`의 `windows.resource`로도 지정할 수 있습니다.
- Windows 코드 사이닝을 수행할 경우, `--windows-sign-command`, 반복적으로 지정될 수 있는 `--windows-sign-arg`, `--windows-sign-target`을 각각 지정해야 합니다.
  `--windows-sign-arg`에는, 서명 대상 파일에 대체될 `{path}`가 필요합니다. 또한, `{target}`과 `{kind}`도 사용될 수 있습니다.
  `--no-windows-code-signing`을 지정하면, `muon.json`의 `windows.codeSigning`이 무효화됩니다.
- Linux 타겟에서는, `--linux-desktop-id`, `--linux-name`, `--linux-comment`, `--linux-icon`, `--linux-categories`, `--linux-startup-notify`을 사용하여 데스크톱 엔트리의 메타데이터를 덮어쓸 수 있습니다.
  `--linux-icon`는 Linux 타겟용으로만 사용되는 아이콘 오버라이드입니다.
  동일한 값은 `muon.json`의 `linux.desktop`로도 지정할 수 있습니다.

> Vite 플러그인 없이 이미 생성한 에셋을 muon CLI로 직접 패키징하는 경우 CLI 자체는 가상 모듈을 해석하지 않습니다(`import`를 통한 muon 플러그인 참조).
## AppImage 생성 및 실행

AppImage는 설치 프로그램을 사용하지 않고도 실행할 수 있는 Linux용의 단일 파일입니다. 각 CPU에 대해 다음 명령어를 사용하여 생성할 수 있습니다.

```bash
npx muon pack --type appimage --target linux-amd64
npx muon pack --type appimage --target linux-armhf
npx muon pack --type appimage --target linux-arm64
```

생성될 파일의 이름은 `artifacts/<packageName>-<version>-<target>.AppImage`입니다. `--type`를 생략하더라도, Linux용 생성 형식에는 AppImage가 포함됩니다. Windows와 Android용으로는 선택할 수 없습니다.

제작을 위해 필요한 환경은 Linux, Node.js, `binutils`의 `readelf`, `file`, 그리고 일반적인 셸 및 coreutils입니다. Debian/Ubuntu에서는 `apt-get install binutils file`를 사용하여 부족한 부분을 보완할 수 있습니다. amd64 호스트에서 ARM용으로도 파일을 생성할 수 있습니다. 고정된 버전의 appimagetool과 해당 CPU용 부팅 프로그램은 처음에 패키지로 받아서 SHA-256 해시를 확인합니다. 그 이후에는 `$XDG_CACHE_HOME/muon/appimage`를 사용하며, 지정되지 않은 경우에는 `~/.cache/muon/appimage`을 재사용합니다. `MUON_APPIMAGE_TOOLS_DIR`에서는 다른 저장 위치를 지정할 수 있습니다. [appimagetool](https://github.com/AppImage/appimagetool/tree/1.9.1) [실행 프로그램](https://github.com/AppImage/type2-runtime/tree/20251108)

실행할 CPU에 맞는 파일을 제공하고, 실행 권한을 부여한 후에 실행하세요.

```bash
chmod +x ./my-app-1.0.0-linux-amd64.AppImage
./my-app-1.0.0-linux-amd64.AppImage
```

CEF는 함께 포함되지 않습니다. 처음으로 프로그램을 실행할 때, 기존의 런처가 CEF를 가져오고, Node.js 서비스를 사용하는 애플리케이션의 경우 필요한 Node.js도 함께 가져옵니다. CEF를 선택하는 방식은 deb와 동일하며, `tested` 이외의 옵션들도 그대로 사용할 수 있습니다. 준비된 런타임이나 유효한 캐시 정보는 재사용됩니다. 하지만, 필요한 버전이 없거나 필요한 카탈로그가 없는 경우에는 통신이 필요합니다. 처음부터 오프라인 상태에서도 프로그램이 실행될 수 있도록 보장하는 형태는 아닙니다.

획득된 아카이브는 `$XDG_CACHE_HOME/muon/`에 저장됩니다. 지정되지 않았다면 `~/.cache/muon/`에 저장됩니다. `MUON_CACHE_DIR`을 사용하여 다른 저장 위치를 지정할 수 있습니다.

AppImage의 내용은 읽기 전용입니다. CEF, Node.js 등의 설정은 `$XDG_STATE_HOME/<appId>/runtime/`으로 준비해야 하며, 지정되지 않은 경우에는 `~/.local/state/<appId>/runtime/`를 사용합니다. 프로파일은 앱의 `browser.profilePath` 설정에 따라 결정됩니다. AppImage를 새로운 위치로 이동시킨 후에는, 메뉴와 자동 실행 설정을 다시 업데이트해야 합니다. 자동 실행 기능을 다시 활성화하는 것은 불가능합니다. [저장 위치와 등록 정보의 삭제](./package-install-location-advanced-topics.md)

일반적인 부팅을 위해서는 커널의 FUSE 기능과 관련된 권한이 필요합니다. muon이 사용하는 부팅 프로그램은 FUSE의 사용자 공간 라이브러리를 정적으로 포함하고 있기 때문에, 별도로 `libfuse2`을 추가로 설치할 필요는 없습니다. FUSE를 사용할 수 없는 환경에서는 배포 실행을 사용해야 합니다. [type2-runtime의 구성](https://github.com/AppImage/type2-runtime/blob/20251108/README.md) [실행 전개](https://docs.appimage.org/user-guide/troubleshooting/fuse.html)

```bash
./my-app-1.0.0-linux-amd64.AppImage --appimage-extract-and-run
```

메뉴나 자동 실행에 대해서는 원본 AppImage 파일의 경로를 등록합니다. 이 매개변수는 저장되지 않습니다. FUSE가 사용되지 않는 세션에서 등록된 파일을 실행하려면, 해당 세션의 환경 변수`APPIMAGE_EXTRACT_AND_RUN=1`을 설정해야 합니다. CEF 샌드박스의 setuid 방식은 deb 파일에만 적용됩니다. AppImage에 `--linux-sandbox=setuid`를 지정하면 패키징 과정에서 오류가 발생합니다. [샌드박스의 제약들](./limitation.md#linux에서-cef-샌드박스-활성화-시-제약-사항)

### Linux 실행 환경

배포되는 바이너리 파일의 빌드 기준은 Debian 12입니다. 실행을 위해서는 GTK 3, GLib 2.74 이상이 필요하며, 또한 해당하는 입력 메서드, 이미지 로더, 설정 데이터도 필요합니다. 이들 것은 OS 패키지로 설치해 주세요. GLib의 하한값은, muon이 사용하는 [비동기 심볼릭 링크 생성 API](https://docs.gtk.org/gio/method.File.make_symbolic_link_async.html)에 의해 결정됩니다.

GTK와 GLib 및 그 관련 모듈들은 시스템에서 제공하는 것들을 사용합니다. 입력 메서드나 테마도 실행 대상의 설정에 따라 동작합니다. amd64, arm64, armhf 버전의 배포용 바이너리에는 glibc 2.34 이상이 필요합니다. C++ 런타임, NSS, ALSA, X11・Wayland, GPU 드라이버, GBM, CA 인증서, `curl` 등도 필요합니다. 예를 들어, 최소 구성의 컨테이너에서는, AppImage만을 넣어도 실행에 필요한 라이브러리는 모두 충분하지 않습니다.

최소 요구 사항은, muon을 빌드할 때 생성된 CEF와 완성된 모든 네이티브 파일들을 기반으로 결정됩니다. 자세한 내용은 NPM 배포물의 `dist/runtime/<target>/linux-dependencies.json.txt`과 같은 위치에 있는 `linux-dependencies.json`를 참조하십시오. deb 파일에는 이러한 정보와 앱의 네이티브 파일들로부터 얻은 종속성 정보가 포함되어 있습니다. GTK나 GLib의 버전만 충족한다고 해도, 반드시 모든 배포판에서 작동할 수는 없습니다.

실행 시에 미래의 CEF를 선택한 경우에도, 빌드 시에 사용된 참조 CEF에 기반하여 계산된 요구사항을 그대로 사용합니다. 해당 CEF에 특정된 추가적인 요구사항들은 다시 확인되지 않습니다. 만약 네이티브 플러그인이 더 새로운 라이브러리를 필요로 한다면, 해당 환경에 맞게 플러그인도 다시 빌드해야 합니다. [CEF의 Linux 실행 환경](https://chromiumembedded.github.io/cef/branches_and_building.html)
