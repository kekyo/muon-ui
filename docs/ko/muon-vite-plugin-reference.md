# muon Vite 플러그인 레퍼런스

안드로이드에서는 `build.targets: ['android']`을 지정합니다. simple 모드에서는 `pluginAccess: false`를 사용하고, validate 모드에서는 허용할 임포트 요소와 함수를 설정해야 합니다. `build.android`과 가상 모듈의 적용 범위에 대해서는 [Android 앱 빌드 및 배포](./android.md)를 참조하십시오. 아래의 개발 서버와 CEF에 대한 설명은 데스크톱 버전을 대상으로 합니다.

muon Vite 플러그인의 `options` 인수는 선택 사항입니다. 생략하면 개발용 실행과 배포용 빌드에 모두 기본 동작이 적용됩니다.

```ts
import { defineConfig } from 'vite';
import muon from 'muon-ui/vite';

export default defineConfig({
  plugins: [
    muon({  // muon Vite 플러그인의 옵션들
      build: {
        targets: ['linux-amd64', 'windows-amd64'],
        outputRoot: 'release',
        appName: 'my-app',
      },
    }),
  ],
});
```

## root 키

| 키 | 타입 | 기본값 | 개요 |
| :--------------- | :-------------------- | :-------------------------- | :------------------------------------------------------------------- |
| `muonPath` | `string` | 동봉된 muon 런타임 | 개발을 시작할 때 사용되는 muon-core 런타임 디렉터리입니다. |
| `cefPath` | `string` | muon-builder의 자동 가져오기 | 개발 과정에서 사용되는 CEF 디렉터리, 혹은 CEF 아카이브의 루트입니다. |
| `stagePath` | `string` | `".muon/<public-target>"` | 개발을 시작하기 위해 muon 런타임이 설치되는 디렉터리입니다. |
| `enableDebugger` | `boolean` | `true` | 개발이 시작될 때, CDP와 `F12`의 muon 및 DevTools 키 매핑이 활성화됩니다. 또한, `Ctrl+F12`의 재활용 키 매핑도 활성화됩니다. |
| `allowInsecureLocalhost` | `boolean` | `muon.json`, 그다음 `false` | 개발 모드 시작 시, localhost에서 발생하는 유효하지 않은 HTTPS 인증서 관련 오류를 무시하도록 설정합니다. |
| `exitWithServer` | `boolean` | `true` | muon-core가 종료되거나 실행에 실패할 경우, Vite 개발 서버도 함께 종료되는지 여부입니다. |
| `dev` | `object` | `{}` | 이 설정은 Vite 개발이 시작될 때만, muon 프로세스에 적용됩니다. 즉, 다른 프로세스에는 적용되지 않습니다. |
| `pluginAccess` | `false \| object` | `muon.json`의 `plugin` 설정 | 플러그인 API의 노출 방식과, 가상 모듈 임포트 설정의 덮어쓰기 방식에 관한 내용입니다. |
| `build` | `boolean \| object` | `true` | `vite build` 나중에 배포용 디렉터리를 생성할지 여부, 혹은 생성 시의 옵션들입니다. |

- `muonPath`, `cefPath`, `stagePath`, `open`, `enableDebugger`, `allowInsecureLocalhost`, `exitWithServer`는 `vite dev`에 영향을 미칩니다.
  `muon run`은 `muonPath`, `cefPath`, `stagePath`, `enableDebugger`, `allowInsecureLocalhost`, `build.configPath`을 읽어들입니다. 그리고 `open`과 `exitWithServer`은 무시합니다.
  `vite build` 그렇다면, 이러한 개발 시작용 옵션들은 무시됩니다.
- `build: false`은 `--assets`를 생략한 `muon run`의 Vite-backed 시작 방식에서는 오류가 발생합니다.
  `--assets`가 명시된 경우, Vite-backed 시작 방식을 사용하지 않으므로, 지정된 자산은 기존과 같은 방식으로 실행됩니다.
- `muonPath`, `cefPath`, `stagePath`에 상대 경로를 지정한 경우, 해당 경로는 Vite 프로젝트의 루트에서 상대적으로 해석됩니다.
- `muonPath`을 생략하는 경우, 설치된 muon 패키지에 포함된 `runtime/<public-target>`를 사용하게 됩니다.
- `cefPath`을 생략하는 경우, muon-builder는 `muonPath`의 런타임 정보를 기반으로, 테스트된 CEF 아티팩트를 다운로드하여 캐시합니다.
- 데스크톱 애플리케이션에 Node.js 서비스를 정의하면, `vite dev`은 CEF와 함께, 해당 서비스에 필요한 Node.js 런타임을 준비해줍니다.
- `stagePath`을 생략하는 경우, Vite 프로젝트의 루트 아래에 있는 `.muon/<public-target>`가 사용됩니다.
- `enableDebugger`을 활성화하면 개발용 설정에서 CDP가 활성화됩니다. `F12`로 muon DevTools를 열고 `Ctrl+F12`으로 muon을 다시 시작할 수 있습니다.
  배포 빌드에서 muon DevTools를 활성화하려면 Vite 플러그인 인수 대신 `muon.json`의 `cdp` 또는 `browser.keybind`을 설정합니다.
- `allowInsecureLocalhost`을 지정한 경우, 그 값을 프로젝트의 `muon.json` 이후에 읽어들여지는 개발용 구성 파일의 `network.localAccess.allowInsecureLocalhost`에 저장합니다.
  `vite dev`에서의 우선순위는, 명시된 Vite 플러그인 옵션들, `muon.json`, `false`의 순서입니다.
  `muon run` 그렇다면, `--allow-insecure-localhost`는 Vite 플러그인 옵션보다 우선적으로 처리됩니다.
  `vite build`은 Vite 플러그인 옵션을 무시하고, 배포용 빌드에서는 `muon.json`에서 포함된 값을 사용합니다.
- `exitWithServer`을 생략하거나 `true`로 변경하면, muon-core가 일반적으로 종료됩니다. 그러면 Vite 개발 서버도 함께 종료됩니다.
  muon의 재활용 재시작 과정에서 Vite 개발 서버는 종료되지 않습니다.
- muon-core의 실행이 실패할 경우, 또는 종료 코드 88 이외의 다른 값으로 종료되거나, 신호에 의해 종료될 경우, Vite의 로그에 그 종료 이유가 기록됩니다. 실행 파일이 정상적으로 실행된 경우에는, 그 경로와 표준 출력/표준 오류의 내용도 함께 표시됩니다. 저장할 수 있는 디버그 출력의 크기는 총 64 KiB입니다.
  기본적으로 Vite도 종료되며, CLI의 종료 코드는 1이 됩니다. 만약 이미 0이 아닌 종료 코드가 설정되어 있다면, 그 값을 그대로 유지합니다.
- `exitWithServer: false`의 경우도 비정상 종료로 진단됩니다. 하지만 Vite는 계속 실행되며, CLI의 종료 코드는 변경되지 않습니다.
  Vite 측에서 중단된 경우, muon도 함께 중단되며, 이는 일반적인 중단 처리로 간주됩니다.

## dev 키

`dev.config`은, `vite dev`에서 실행되는 muon 프로세스에만 애플리케이션 `config`의 값을 전달합니다.
이러한 값들은, 프로젝트의 `muon.json` 이후에 로드되는 개발용 생성 설정에 저장됩니다.
따라서, 같은 키는 프로젝트 설정을 덮어쓰게 되고, 다른 키들은 추가됩니다.

```ts
import { defineConfig } from "vite";
import muon from "muon-ui/vite";

export default defineConfig({
  server: {
    proxy: {
      "/api": {
        target: "http://127.0.0.1:5000",
      },
    },
  },
  plugins: [
    muon({
      dev: {
        config: {
          apiBaseUrl: "/api",
        },
      },
    }),
  ],
});
```

```json
{
  "config": {
    "apiBaseUrl": "https://api.example.com"
  }
}
```

애플리케이션 코드는 `muon.environments.getConfigValues()`에서 선택된 값을 가져옵니다.
`dev.config`은 `vite build`, `muon run`, 배포물, 설치된 패키지에서는 무시됩니다. 이러한 시작 형식에서는 일반적인 `muon.json`의 값이 사용됩니다.
`dev.config`에 포함된 모든 값들은 문자열 형태입니다. 또한, renderer 코드를 통해 접근할 수 있으므로, 비밀스러운 정보는 포함하지 않도록 주의하세요.

## Vite 서버만 실행하기

muon을 실행하지 않고, 단순히 일반적인 Vite 개발 서버만을 실행하려면, Vite의 인수 끝을 나타내는 `--` 다음에 `--no-muon`를 지정해야 합니다.

```console
vite dev -- --no-muon
```

포트와 같은 옵션들은 `--` 이전에 지정되어야 합니다. `--` 이후의 인수들은 Vite 옵션으로 해석되지 않습니다.

```console
vite dev --port 3000 -- --no-muon
```

`--no-muon`은 `vite dev`의 개발용 런타임 준비와 muon의 실행을만 비활성화합니다. 따라서 `muon({ open: true })`보다 우선적으로 처리됩니다. 가상 모듈, 워치 설정, muon 설정 등 muon Vite 플러그인의 다른 기능들은 여전히 활성 상태로 유지됩니다. 또한 `.gitignore`의 muon 출력 항목도 업데이트됩니다. `vite build`의 작동에는 아무런 영향을 미치지 않습니다.

만약 `package.json`의 스크립트가 `"dev": "vite dev"`의 경우, npm은 Vite에게 인수의 끝부분도 전달해야 합니다. 따라서 다음과 같은 방식으로 실행됩니다.

```console
npm run dev -- -- --no-muon
```

만약 Vite 서버만을 실행하도록 설정된 스크립트를 작성할 경우, 인수의 끝부분을 script 측에 포함시킬 수 있습니다.

```json
{
  "scripts": {
    "dev:vite": "vite dev --"
  }
}
```

```console
npm run dev:vite -- --no-muon
```

## pluginAccess 키

`pluginAccess`은 `muon.json`의 `plugin` 설정과 동일한 형태를 가지고 있으며, Vite 측에서 일부 내용을 덮어쓰기 위한 설정입니다.
생략된 경우에는 `muon.json`의 `plugin` 설정을 그대로 사용하며, `plugin.mode`이 생략된 경우에는 `"validate"`로 처리합니다.
`validate` 모드에서는 `window.muon`를 공개하지 않고, 허용된 가상 모듈만을 임포트하여 함수를 호출합니다. 임포트 과정은 빌드 시에 수행되며, 네이티브 측에서는 기능과 허용된 함수들을 확인합니다. 같은 페이지 내에서 다른 코드로부터 기능을 가져오는 경우는 방지됩니다.
안드로이드에서도 validate 모드를 사용할 수 있습니다. 외부 플러그인의 경우, ABI에 맞는 라이브러리와 메타데이터가 필요합니다. 페이지 조건과 관련된 함수들에는 안드로이드 고유의 제약사항들이 있습니다. [안드로이드 설정](./android.md#validate-모드에서-가져오기)

```ts
muon({
  pluginAccess: {
    mode: "validate",
    pages: ["asset://main/**"],
    plugins: [
      {
        name: "internal",
        imports: [
          {
            sources: ["src/native/**"],
            allow: ["muon.executor.spawn"],
          },
          {
            packages: ["@example/trusted-muon-helper"],
            allow: ["muon.executor.spawn"],
          },
        ],
      },
    ],
  },
});
```

| 키 | 타입 | 기본값 | 개요 |
| :--------------------------- | :---------------------------- | :--------------------- | :-------------------------------------------------------------------------------- |
| `mode` | `"validate" \| "simple"` | `plugin.mode` | 플러그인의 이름 공간과 함수의 노출 방식에 관한 내용입니다. |
| `pages` | `readonly string[]` | `plugin.pages` | 플러그인의 이름 공간과 함수들을 페이지에서 참조할 수 있도록 하는 URL 목록입니다. |
| `plugins` | `readonly object[]` | `plugin.plugins` | 활성화할 플러그인들과, 임포트가 허용되는 항목들의 목록입니다. |
| `plugins[].name` | `string` | 없음 | 활성화할 플러그인의 이름입니다. |
| `plugins[].allow` | `readonly string[]` | 없음 | `simple` 모드에서 공개될 함수 경로에 대한 허용 목록입니다. |
| `plugins[].imports` | `readonly object[]` | 없음 | `validate` 모드에서 사용하는 모듈별 capability import 허용 목록입니다. |
| `plugins[].imports[].sources` | `readonly string[]` | 없음 | Vite 프로젝트의 루트에서 상대적으로 지정된 import 파일의 경로입니다. |
| `plugins[].imports[].packages` | `readonly string[]` | 없음 | 수입업자가 속한 NPM 패키지의 이름과 완전히 일치하는 목록입니다. |
| `plugins[].imports[].allow` | `readonly string[]` | 없음 | 그 importer가 허용하는 플러그인 함수의 경로입니다. |

- 각 항목은 `muon.json`의 `plugin`와 동일합니다. 정의되지 않은 기본값은 `muon.json`의 각 항목에 할당됩니다.

## build 키

`build`에 `false`를 지정하면, Vite의 일반적인 빌드만 실행되며, muon 배포용 디렉터리의 생성은 무효화됩니다.
이 상태에서는 `muon build`과 `muon pack`도 오류가 발생하게 되며, 배포용 빌드는 이루어지지 않습니다.
`build`에 객체를 지정하면, `vite build` 이후에 나오는 muon 배포용 빌드에 추가 옵션을 전달할 수 있습니다.
`build`에 `true`를 지정하거나 해당 설정을 생략하면 `{}`와 동일하게 처리됩니다.

Node.js 서비스를 정의할 때, `muon build`과 `muon pack`는 해당 서비스의 코드와 실행 시 필요한 종속 패키지를 포함합니다. 배포용 런처는 시작 시, 각 서비스의 버전 조건을 충족하는 Node.js 버전을 준비합니다. [서비스 설정](./services.md)

| 키 | 타입 | 기본값 | 개요 |
| :----------------- | :------------------ | :----------------------------- | :------------------------------------------------------------------------------ |
| `targets` | `readonly string[]` | 모든 데스크톱용 타겟 | 빌드 대상이 되는 공개 타겟 ID들의 목록입니다. |
| `allTargets` | `boolean` | `targets` 생략된 경우는 `true`와 동일합니다. | 설치된 패키지들이 해당되는 모든 데스크톱 타겟을 구축할 수 있는지 여부입니다. |
| `appName` | `string` | `package.json`의 `name` | 이것은 애플리케이션 실행 파일의 이름입니다. |
| `appId` | `string` | `package.json`의 `name` | 런타임 애플리케이션 식별자의 base ID입니다. Windows 타겟 환경에서는 `<appId>.<arch>`이 포함됩니다. |
| `outputRoot` | `string` | `"."` | 이것은, `dist-muon/linux-amd64/`과 같은 각 타겟에 맞는 출력 디렉토리를 생성하는 부모 디렉토리입니다. |
| `configPath` | `string` | 자동 탐색 | 런타임과 런처에 포함된 muon 설정 파일입니다. |
| `iconPath` | `string` | `muon.json` 또는 muon의 기본 아이콘 | 정적 애플리케이션 아이콘으로 사용될 PNG 파일입니다. |
| `distributionFiles` | `readonly string[]` | `package.json`의 `files` | 배포된 디렉터리 하위에 추가로 복사해야 하는 파일들의 목록입니다. |
| `windowsResource` | `object` | `windows.resource` | Windows 실행 프로그램과 NSIS 설치/제거 프로그램에 포함되는 리소스 메타데이터입니다. |
| `windowsCodeSigning` | `object \| false` | `windows.codeSigning` | 이것은 Windows 실행 파일에 대한 외부 코드 생성 명령입니다. |
| `linuxDesktop` | `object` | `linux.desktop` | Linux 데스크톱 엔트리와 아이콘용 메타데이터입니다. |
| `packageDirectory` | `string` | 설치된 muon 패키지 | `runtime/`과 `native/`을 포함하는 muon 패키지 디렉터리입니다. |

- `targets`과 `allTargets`를 모두 생략하는 경우, 설치된 muon 패키지가 해당하는 모든 데스크톱 타겟을 생성합니다.
  `allTargets`이 `true`이면 `targets`보다 우선합니다.
  `targets`에는 `linux-amd64`, `linux-armhf`, `linux-arm64`, `windows-i686`, `windows-amd64`, `android` 중 어느 하나를 선택할 수 있습니다.
- `appName`을 생략하는 경우, `package.json`에 있는 `name`에서 값을 생성합니다.
  만약 `name`이 존재하지 않는 경우에는 `muon-app`를 사용합니다.
  스코프가 포함된 패키지의 이름에서는 스코프를 제외한 이름을 사용합니다. 또한, 라이너명으로 사용할 수 없는 문자들은 `-`으로 정규화됩니다.
  Windows 타겟에서는 `.exe`이 자동으로 부여됩니다.
- `appId`을 생략하는 경우에도, `package.json`에 있는 `name`에서 base ID를 생성합니다.
  `@scope/name`은 `scope.name`로 변환되며, 그 외에 사용할 수 없는 문자들은 `-`으로 정규화됩니다.
  Linux 타겟에서는 생성된 값을 그대로 `launcher.appId`으로 처리한 후, 그 값을 `muon-core`와 런처에 포함시킵니다.
  Windows 타겟에서는 `windows-amd64`에 `<appId>.amd64`를, `windows-i686`에 `<appId>.i686`를 삽입합니다.
- `outputRoot`과 `configPath`에 상대 경로를 지정한 경우, 해당 경로는 Vite 프로젝트의 루트에서의 상대 경로로 처리됩니다.
  `configPath`을 생략하는 경우, Vite 프로젝트의 루트에서 `muon.json5`, `muon.jsonc`, `muon.json` 순으로 검색합니다.
  설정 파일이 존재하지 않는 경우, `{}`과 동일한 값으로 처리됩니다.
- `iconPath`는 Vite 프로젝트의 루트 디렉터리에서 상대 경로로 해석됩니다.
  `windowsResource.iconPath`과 `linuxDesktop.iconPath`는 각각 해당 대상에만 적용되는 오버라이드입니다.
- `distributionFiles`을 생략하는 경우, `package.json`에 있는 `files`을 후보 목록으로 사용합니다.
  지정된 경우, `package.json`의 `files`보다 우선적으로 처리됩니다. 비어 있는 배열은 추가된 파일 없이 처리됩니다.
  후보 경로는 상대 경로만을 허용하며, 절대 경로는 사용할 수 없습니다.
  일반적으로 복사되는 것은 파일만이며, 복사된 파일은 목표로 하는 배포 디렉토리 하위의 `basename`에 저장됩니다.
  디렉터리, glob, npm의 암묵적인 include/exclude 설정들은 전개되지 않습니다.
  `asset.sourcePath`으로 해결된 경로 아래의 파일들, `node_modules`, `.git`, 그리고 출력 위치가 있는 디렉터리 아래의 파일들은 제외됩니다.
  동일한 `basename`으로 복사될 수 있는 후보가 여러 개인 경우, 오류가 발생합니다.
- 데스크톱 버전을 Vite 플러그인을 사용하여 빌드할 경우, Vite의 `build.outDir`이 자산의 원본으로 사용됩니다. 그리고 ZIP 파일 내의 자산에는 `main/` 프리픽스가 붙게 됩니다.
  따라서, 빌드된 후의 자산들은 `asset://main/`에서 참조할 수 있습니다.
- `windowsResource`는 `muon.json`의 `windows.resource`과 동일한 키를 받아들입니다. 그리고 CLI의 `--windows-*` 옵션과 동일한 우선순위로 처리됩니다.
- `windowsCodeSigning`은 `muon.json`의 `windows.codeSigning`과 동일한 키를 받습니다. `false`을 지정하면 `muon.json`의 서명 설정을 무효화합니다.
- `linuxDesktop`는 `muon.json`의 `linux.desktop`과 동일한 키를 받아들입니다. 그리고 CLI의 `--linux-*` 옵션과 동일한 우선순위로 처리됩니다.

> 주석: `packageDirectory`에 관해서는, 테스트나 패키지 검증을 위한 인수입니다.
> 설명은 생략하겠습니다.

## AppImage 생성

`vite build`에서는 배포용 디렉터리를 생성합니다. Linux용 단일 실행 파일인 AppImage를 생성할 경우, 프로젝트의 루트 디렉터리에서 다음 명령어를 실행하세요.

```bash
npx muon pack --type appimage --target linux-amd64
```

`muon pack`은 `vite.config.*`의 muon 설정을 읽어들여, Vite 빌드를 통해 AppImage를 생성합니다. 미리 준비된 `vite build`은 필요하지 않습니다. 배포 형식은 CLI의 `--type`을 통해 지정됩니다. Vite 플러그인에는 배포 형식을 지정하는 `type`나 `pack` 옵션이 없습니다.

npm 스크립트에 등록할 경우, `package.json`의 `scripts`에 다음 항목들을 추가해 주세요.

```json
{
  "scripts": {
    "pack:appimage": "muon pack --type appimage --target linux-amd64"
  }
}
```

`npm run pack:appimage`에서 실행할 수 있습니다. 출력 위치나 ARM용 설정, 필요한 도구에 대해서는 [AppImage 생성 및 실행](./muon-cli-advanced-topics.md#appimage-생성-및-실행)를 참조하시기 바랍니다.
