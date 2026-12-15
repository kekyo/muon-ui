# muon 시작하기

이 절차는 Linux와 Windows용입니다. Android 설정 및 APK 생성 방법은 [Android 앱 빌드 및 배포](./android.md) 문서를 참고하세요.

첫 muon 앱을 만들어 보겠습니다.
새 앱을 개발하는 것은 물론 기존 웹 앱을 muon 앱으로 바꾸기도 쉽습니다.

직접 확인해 볼 수 있도록 일반적인 웹 앱 프로젝트부터 만들어 보겠습니다.
평소처럼 [Vite 템플릿](https://vite.dev/guide/)을 사용해 “my-muon-app” 프로젝트를 만듭니다.

```bash
npm create vite@latest my-muon-app -- --template react-ts
```

여기서는 React와 TypeScript를 선택했지만 다른 조합을 선택해도 됩니다.
TypeScript 사용을 권장합니다. 이유는 뒤에서 설명합니다.

다음 명령으로 필요한 패키지를 설치하고 앱을 실행합니다.

```bash
cd my-muon-app
npm install
npm run dev
```

Vite 개발 서버가 시작되면 표시된 링크를 클릭해 브라우저에서 페이지를 확인할 수 있습니다.
아직 muon을 추가하지 않은 기본 Vite 프로젝트입니다.

두 단계로 이 프로젝트에 muon을 추가합니다.

1. muon 패키지 설치
2. muon Vite 플러그인 설정

이 두 가지가 전부이며 각각 간단하게 처리할 수 있습니다.

## muon 패키지 설치

muon 패키지(공식 명칭: `muon-ui`)는 `devDependencies`에 설치됩니다.

```bash
npm install -D muon-ui
```

muon 패키지에는 다음과 같은 요소들이 포함되어 있습니다

- muon CLI
- muon Vite 플러그인
- muon에 내장된 플러그인들의 TypeScript형 정의
- 플랫폼별로 구분된 muon 비트셋

CEF는 필요할 때 공식 CDN을 통해 얻어집니다. 데스크톱 애플리케이션에 Node.js 서비스를 정의하면, muon도 공식 배포 사이트에서 Node.js 런타임을 얻게 됩니다.

## muon Vite 플러그인 설정

muon 패키지를 설치하는 것만으로도 거의 모든 준비가 완료된 것입니다. 이제 muon의 Vite 플러그인을 활성화시켜, HMR(Hot Module Replacement)을 사용하여 muon 앱을 빌드할 수 있도록 해야 합니다.

HMR를 모르는 사람들에게 간단히 설명하자면, 개발 과정에서 Vite가 마치 서버와 같은 역할을 하여, 브라우저에 페이지를 표시할 수 있게 해줍니다. 또한, 페이지를 편집할 때도 거의 실시간으로 페이지가 업데이트됩니다.
즉, 편집된 결과를 자동으로 미리 볼 수 있는 매우 유용한 기능입니다.

muon의 Vite 플러그인은 HMR 기능을 지원합니다. 이 플러그인을 사용하면, 브라우저 대신 muon을 실행할 수 있으며, muon 앱 내에서 HMR 기능을 활성화할 수 있습니다.
이 기능을 활성화하기 위해, `vite.config.ts`에 다음과 같은 코드를 추가해야 합니다

```ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import muon from 'muon-ui/vite'

export default defineConfig({
  plugins: [
    react(),  // React 플러그인
    muon(),   // muon 플러그인 추가
  ],
})
```

`defineConfig()` 인수인 `plugins` 배열에 `muon()`을 추가해 주세요. 그러면 muon과 Vite 플러그인이 활성화됩니다. 이제 준비가 완료되었습니다.

이제 마침내 muon을 실행합니다.

```bash
npm run dev
```

그렇게 되면, muon의 창과 당신의 페이지가 표시될 것입니다!

![Get started](../../images/get-started.png)

페이지의 소스 코드를 변경한 후, 브라우저에서 표시되는 결과와 동일하게 HMR이 정상적으로 작동하는지 확인해보세요.
예를 들어, `src/App.tsx` 내부의 `<h1>Get started</h1>`에 해당하는 행을 `<h1>Get started with muon!</h1>`으로 변경하여 저장하면, 재부팅할 필요 없이도 muon 창의 내용이 즉시 변경될 것입니다.

페이지 중앙의 “Count is 0” 버튼을 클릭하면 숫자가 증가합니다.
이제, Vite 템플릿에서 React가 올바르게 작동하고 있음을 확인할 수 있습니다.

“Explore Vite” 같은 버튼을 클릭하면 새 창에 조금 실망스러울 수도 있는 다음 페이지가 나타납니다.

![Forbidden](../../images/forbidden.png)

그리고, 이것이 바로 muon의 특징인, 네트워크 액세스와 관련된 화이트리스트 필터가 제대로 작동하고 있음을 보여주는 증거입니다.
이 버튼은 Vite의 공식 웹사이트(`https://vite.dev/`)를 표시하려고 합니다. 하지만 muon의 기본 설정에 따르면, 로컬에 저장된 자산만 접근이 허용되므로, 다른 웹사이트의 콘텐츠에 대한 접근은 차단됩니다.
이 화이트리스트의 지정 방법에 대해서는 별도의 장에서 자세히 설명하겠습니다.

`F12` 키를 누르면 muon DevTools를 열 수 있습니다.

![muon DevTools](../../images/devtools.png)

CDP(Chrome DevTools Protocol)도 활성화되어 있으므로 Playwright로 앱을 조작하거나 VS Code에서 디버깅할 수 있습니다. 자세한 내용은 DevTools 장을 참조하세요.

`Ctrl+F12` 키를 사용하여 muon을 재활용하여 재시동할 수 있습니다. 재활용 재시동은, `muon.json`와 같은 HMR에서 반영될 수 없는 변경 사항들이 있거나, HMR에서 수행된 업데이트가 반영되지 않는 경우에 사용할 수 있습니다.

## 배포용 빌드

muon 앱의 구현이 어느 정도 완성된다면, 이 앱을 어떻게 사용자들에게 배포할 수 있을지에 대한 고민이 생길 것입니다.
muon을 사용한다면, 배포용 파일들을 생성하는 것도 쉽습니다. 하지만 그 전에, 앱의 이름이나 크레딧 등을 추가해야 합니다.

이러한 내용들은 NPM 패키지의 관례에 따라, `package.json`에 명시해두면 그 내용이 반영됩니다.
예를 들어

```json
{
  "name": "my-muon-app",
  "version": "0.1.0",
  "description": "First time muon app.",
  "files": [
    "README.md",
    "LICENSE",
    "dist"
  ],
  // :
  // :
}
```

이와 같이 설명함으로써, muon 앱의 이름, 버전, 설명 등을 반영할 수 있습니다.

`files`에 일반적인 파일을 지정하면, 조건을 충족하는 파일들은 배포 디렉토리 아래에 추가로 복사됩니다.
위의 예시에서는 `README.md`과 `LICENSE`가 포함되어 있습니다.
`dist`과 같이, 자산 원으로 처리된 경로는 추가 복사 대상에서 제외됩니다.

준비가 되었으면 `npm run build`을 실행하면, Vite의 일반적인 빌드와 함께 muon 배포용 디렉터리도 생성됩니다.

```bash
npm run build
```

> 주석: 이는 `package.json`의 `scripts`에 정의된 `vite build`의 다른 이름입니다.

Vite의 `build.outDir`에 출력된 파일들은 `assets.zip`에 모아집니다.
Node.js 서비스를 정의한 경우, 서비스의 코드와 의존하는 패키지들이 배포 디렉토리에 저장됩니다. 배포된 장치에서 처음으로 서비스가 실행될 때, muon launcher가 각 서비스의 버전 요구 사항을 충족하는 Node.js 버전을 준비해 줍니다.
기본적으로, 모든 데스크톱 타겟들을 빌드한 후, 해당 파일들을 `dist-muon/` 디렉터리 아래에 저장합니다.

```text
dist-muon/
├── linux-amd64/
│   ├── assets.zip
│   ├── :
│   └── vite-project
├── linux-arm64/
│   ├── assets.zip
│   ├── :
│   └── vite-project
├── linux-armhf/
│   ├── assets.zip
│   ├── :
│   └── vite-project
├── windows-amd64/
│   ├── assets.zip
│   ├── :
│   └── vite-project.exe
└── windows-i686/
    ├── assets.zip
    ├── :
    └── vite-project.exe
```

만약 빌드할 대상이나 출력 위치를 세부적으로 지정하고 싶다면, Vite 플러그인의 인수 `build`을 사용하여 지정할 수 있습니다.

```ts
import { defineConfig } from 'vite';
import muon from 'muon-ui/vite';

export default defineConfig({
  plugins: [
    muon({
      build: {  // 빌드 옵션의 설정
        targets: ['linux-amd64', 'windows-amd64'],
        iconPath: 'icons/app.png',
        distributionFiles: ['README.md', 'LICENSE'],
        linuxDesktop: {
          name: 'My App (linux)',
        },
        windowsResource: {
          productName: 'My App (windows)',
        }
      },
    }),
  ],
});
```

`build.targets`에 지정할 수 있는 데스크톱 목표는 다음과 같습니다.

- Linux 타겟: `linux-amd64`, `linux-armhf`, `linux-arm64`
- Windows 타겟: `windows-i686`, `windows-amd64`

기본적으로, 애플리케이션의 실행 파일 이름은 `package.json`의 `name`에서 생성됩니다. 스코프가 있는 패키지 이름의 경우, 스코프를 제외한 이름을 사용합니다.
또한, `build.iconPath`에 아이콘으로 사용할 PNG 형식의 이미지를 배치하면, 그 이미지가 muon 앱의 아이콘으로 기능하게 됩니다.
`build.distributionFiles`가 지정된 경우, `package.json`의 `files`보다 우선적으로 처리됩니다. 비어 있는 배열이 지정된 경우에는 추가적인 복사 작업이 수행되지 않습니다.
위의 예시와 같이, Linux 타겟이나 Windows 타겟에 특화된 설정을 추가할 수도 있습니다.

## 패키지 생성

muon을 사용하면, 설치 프로그램이나 아카이브와 같은 배포용 패키지도 쉽게 생성할 수 있습니다.

이전 섹션에서 준비한 배포용 빌드가 준비된 상태라면, `muon pack` 명령어만 실행하면 됩니다.

```bash
npx muon pack
```

> 주의: 위 내용을 기억하기 어렵다면, `package.json`의 `scripts`에 `pack`이라는 항목을 추가해도 됩니다. 저도 그렇게 하고 있습니다 :)

`muon pack`은 `muon build`와 동일한 빌드 순서로 배포용 디렉터리를 생성한 후, 지정된 형식으로 패키지화합니다.

- 만약 muon Vite 플러그인이 있다면, `vite build`을 실행하여 muon 앱을 생성합니다.
- 만약 muon Vite 플러그인이 없다면, `vite build`을 실행하지 않고, 이미 존재하는 애셋을 사용합니다.

그 후, 지정된 형식에 따라 `artifacts/`으로 최종 배포물을 출력합니다.
`deb`의 패키지 트리나 `nsis`의 `.nsi` 스크립트와 같은, 패키지 생성 과정에서 생성되는 파일들은 `.muon/pack/` 아래에 생성됩니다.

기본 설정으로 `muon pack`을 실행하면, 모든 데스크톱 목표 대상에 맞는 패키지를 생성합니다.
아래에는 옵션을 지정하는 예시가 나와 있습니다

```bash
npx muon pack --target windows
npx muon pack --target amd64
npx muon pack --type tgz
npx muon pack --type nsis
npx muon pack --type appimage --target linux-amd64
npx muon pack --target linux-amd64 --type tgz,deb
npx muon pack --target windows-amd64 --type nsis
```

- 타겟은 `--target` 또는 `--all`로 지정할 수 있습니다. 지정되지 않은 경우에는 Vite 플러그인의 `build` 설정을 사용합니다.
  muon Vite 플러그인이 없는 경우나, 타겟이 지정되지 않은 경우에는, 모든 데스크톱 타겟을 패키지 후보로 포함합니다.
  완전한 타겟 이름 외에도, 플랫폼 이름인 `linux`, `windows`, 아키텍처 이름인 `amd64`, `arm64`, `armhf`, `i686`도 함께 지정할 수 있습니다.
- `--type`은 `zip`, `tgz`, `tar.gz`, `deb`, `appimage`, `nsis`를 쉼표로 구분하거나 여러 개를 함께 지정할 수 있습니다.
  생략된 경우에는 `zip`, `tgz`, `deb`, `appimage`, `nsis` 이 모든 값을 대상으로 합니다.
- `zip`는 Windows용으로만 사용할 수 있으며, 각 `<packageName>/<target>` 디렉터리를 포함하는 이동식 ZIP 파일입니다.
- `tgz` 또는 `tar.gz`는 Linux 타겟에서만 사용될 수 있습니다. 또한, 각각의 `<packageName>/<target>` 디렉터리를 포함하는 이동식 gzip 압축된 tar 형식의 파일입니다.
  `tgz`은 `tar.gz`의 다른 이름이며, 출력 파일의 이름은 항상 `*.tar.gz`입니다.
  휴대용 배포물에는 CEF 바이너리와 Node.js 런타임이 포함되어 있지 않습니다. 처음 실행될 때, CEF는 `<packageName>/<target>` 디렉터리 아래에, 그리고 필요한 경우에는 `runtimes/node/` 디렉터리 아래에 Node.js 런타임이 준비됩니다.
  프로파일도 마찬가지로, 같은 디렉터리 하위의 `profile/`을 사용합니다.
- `appimage`은 Linux용 단일 실행 파일입니다. `artifacts/<packageName>-<version>-<target>.AppImage`로 출력됩니다.
  CEF는 처음으로 프로그램을 실행할 때 자동으로 가져오게 됩니다. 생성 환경과 실행 방법에 대해서는 [AppImage 생성 및 실행](./muon-cli-advanced-topics.md#appimage-생성-및-실행)을 참조하시기 바랍니다.
- `deb`는 Linux 타겟 환경에서만 사용할 수 있습니다. 실행 환경의 PATH에 `dpkg-deb`가 포함되어 있어야 합니다.
  Debian/Ubuntu에서는 `sudo apt install dpkg-deb`을 사용하여 설치할 수 있습니다.
- `nsis`는 Windows 타겟 환경에서만 사용할 수 있습니다. 실행 환경의 PATH에 `makensis`가 있어야 합니다.
  Debian/Ubuntu에서는 `sudo apt install nsis`을 사용하여 설치할 수 있습니다.
  Windows 환경에서는 [Nullsoft Scriptable Install System](https://nsis.sourceforge.io/Main_Page)에서 다운로드할 수 있습니다.
- 지정된 형식과 대상에 맞지 않는 조합들은 건너뛰어지며, 유효한 조합만이 생성됩니다.
  예를 들어, `muon pack --type nsis`이라는 옵션을 선택하면, Windows 타겟용 NSIS만을 생성하게 되고, Linux 타겟용으로는 아무것도 생성되지 않습니다.
- CLI 옵션은 `muon build`에서 지정할 수 있는 `--icon`, `--windows-icon`, `--linux-desktop-id` 등과 마찬가지로 지정될 수 있습니다.
  `packageName`, `version`, `description`, `author`는 `package.json`를 기본값으로 사용할 수 있으며, CLI 옵션을 통해 이 값을 변경할 수도 있습니다.
- `muon pack`에서는 `--package-version`에 지정된 값이 Windows 리소스 버전의 `package.json.version` fallback으로도 사용됩니다.
  예를 들어, [screw-up](https://github.com/kekyo/screw-up/) 이후에서 Git에서 생성된 버전을 적용하려면, `npx muon pack --package-version "$(screw-up format -e '{version}')"`와 같은 방식으로 지정할 수 있습니다.

---

## muon 아키텍처 보충 설명

지금까지의 설명을 통해, muon 앱을 구현하는 기본적인 방법이 이해되었을 것입니다.
이 글을 읽고 있는 독자들 중에는 Electron을 사용해본 경험이 있는 사람들도 있을 것입니다. 그래서 여기서 두 프로그래밍 언어의 내부 구조의 차이점을 간단히 설명해 드리겠습니다.

결정적인 차이점은, 개발자가 작성하는 애플리케이션 코드의 시작점과, UI의 라이프사이클을 관리하는 계층입니다.

- Electron은 [크로미움의 다중 프로세스 모델](https://www.electronjs.org/docs/latest/tutorial/process-model)을 상속받고 있습니다.
  개발자가 준비한 엔트리포인트는 Node.js 환경의 main process에서 실행됩니다. 그곳에서 `BrowserWindow`이 생성되고, 이를 통해 페이지가 Chromium의 renderer process로 전송됩니다.
  페이지 내의 JavaScript는, 일반적으로 preload script를 통해 공개된 IPC API를 통해 main process와 연동됩니다.
- 데스크톱 버전의 muon에서는, muon-core 프로세스가 CEF를 초기화합니다.
  CEF의 브라우저 프로세스는 애플리케이션의 라이프사이클, 창, 그리고 muon 플러그인의 런타임을 관리합니다. 개발자가 작성한 애플리케이션의 주된 출발점은, CEF의 렌더러 프로세스에 로드되는 페이지입니다.
  muon 플러그인의 함수들은, CEF IPC를 통해 동기화되지 않는 방식으로 페이지에 공개됩니다.
- 데스크톱에서는 [Node.js 서비스](./services.md)을 별도의 프로세스로 실행할 수 있습니다. 페이지에서는 서비스가 제공하는 메서드를 호출합니다.

Electron:

```mermaid
flowchart LR
  Main["Main process<br/>Node.js + Electron APIs"]
  Renderer["Chromium renderer process(es)<br/>Page JavaScript"]
  Main -->|"Create BrowserWindow<br/>and load pages"| Renderer
  Main <-->|"IPC, usually exposed through preload"| Renderer
```

muon（Linux・Windows）

```mermaid
flowchart LR
  subgraph Browser["CEF browser process"]
    Core["muon core<br/>C++ / CEF"]
    Runtime["muon plugin runtime"]
    Core --- Runtime
  end
  subgraph Renderers["CEF renderer process(es)"]
    Page["Application page<br/>JavaScript"]
  end
  Core -->|"Create window and load page"| Page
  Page <-->|"CEF IPC / asynchronous facades"| Runtime
```

개발자에게 있어서, muon 앱의 주된 출발점은 읽혀진 페이지입니다. 따라서 일반적인 Vite나 React를 사용하는 웹 애플리케이션과 동일한 개발 방법을 사용할 수 있습니다.
내부적으로는, 설정, 화이트리스트, 플러그인 런타임 등의 초기화 작업이 창을 생성하는 작업보다 먼저 이루어집니다. 하지만 개발자는 이러한 작업들을 메인 프로세스용 JavaScript로 구현할 필요는 없습니다.
이 페이지의 모델을 통해, 웹 앱 개발에 대한 지식이 있다면 muon 앱 개발을 시작할 수 있습니다.

이는, 모든 처리 작업을 페이지 내의 JavaScript 코드로 구현해야 한다는 의미는 아닙니다.
예를 들어, 데이터의 수집 및 저장은 원격 웹 API, [서비스](./services.md), 외부 프로그램, [muon 플러그인](./muon-plugin-develop.md)에 맡길 수 있습니다.

- 클라우드 서비스나 호스팅된 가상 머신상에서 웹 API로 구현해야 하는지 여부를 고려해 주세요.
- 데스크톱용 Node.js 서비스에서는, Node.js의 표준 모듈이나 npm 패키지를 사용할 수 있습니다.
- [`muon.executor` 플러그인](./muon-built-in-plugin-reference.md)을 사용하면, 외부 프로그램을 호출하여 처리할 수 있습니다.
- 또한, OS 내장 기능들을 더욱 효과적으로 결합하고 싶다면, muon 플러그인을 구현하는 방법도 있습니다.
