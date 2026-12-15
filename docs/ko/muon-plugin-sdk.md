# 독립 SDK를 사용한 외부 플러그인 개발 및 npm 배포

`muon-plugin-sdk`을 개발용 종속성으로 추가하면, muon-ui 리포지토리를 사용하지 않고도 C/C++ 플러그인을 만들 수 있습니다. CEF의 Linux, Windows, Android는 모두 동일한 C ABI를 사용합니다. 앱에 대한 등록 및 접근 권한은 앱 측의 `muon.json`에서 지정됩니다.

서비스를 구현할 경우, `init --kind service`을 사용하여 전용의 기본 구조를 생성할 수 있습니다. QuickJS용 TS API, 화면과의 통신, 서비스에서의 네이티브 호출에 대해서는 [백그라운드 서비스](services.md)를 참조하시기 바랍니다.

## 첫 플러그인 만들기

앱의 디렉토리 내에서 실행해야 합니다. 표준 설정은 C++20와 cardio이며, Make와 pkg-config도 함께 사용됩니다. SDK는 muon-ui와 동일한 버전을 사용해야 합니다.

```bash
npm install -D muon-plugin-sdk
npx muon-plugin init native/counter --name counter
npx muon-plugin doctor --config native/counter/muon-plugin.build.json --target linux-amd64
npx muon-plugin build native/counter/muon-plugin.build.json --target linux-amd64
```

생성된 `plugin.cpp`은 `muon.counter.increment`를 공개합니다. JavaScript에서는 `Promise<number>`을 반환하며, cardio의 비동기적인 완료와 종료를 처리하는 콜백 함수도 구현되어 있습니다. C99를 선택하는 경우에는 `init`에 `--language c`를 추가해야 합니다. C 버전의 경우는 cardio를 링크하지 않고, 완료 콜백을 사용합니다. 초기화, 타입 메타데이터, 값의 소유권에 대해서는 [플러그인 ABI에 대한 설명](muon-plugin-develop.md)을 참조하십시오.

## 필수 도구 확인 및 설치

개발용 호스트의 표준 운영체제는 Linux입니다. 윈도우용은 MinGW를 사용하며, 안드로이드용은 NDK를 사용하여 빌드됩니다. `doctor`에서는 선택된 언어와 빌드 방식에 필요한 도구들, SDK 내의 관련 링크들, sysroot, pkg-config에 필요한 라이브러리들을 확인합니다. 부족한 항목들은 함께 표시되며, 설치 명령어나 공식 문서에 대한 안내가 제공됩니다. 빌드를 시작할 때도 같은 검사를 수행합니다.

| 필요한 것들 | Debian 및 Ubuntu 설치 예 또는 설정 방법 |
| --- | --- |
| Node.js | SDK의 package.json에 명시된 호환 버전을 사용하십시오. Node.js 24를 사용할 수 있습니다. |
| Make・pkg-config・GCC | `sudo apt install build-essential pkg-config` |
| C++와 cardio의 Linux용 개발 라이브러리 | `sudo apt install libglib2.0-dev`. GIO 2.74 이상이 필요합니다. |
| 독자적인 CMake 빌드 방법 | `sudo apt install cmake`. CMake 3.24 이상을 사용합니다. |
| Windows i686・amd64 | `sudo apt install mingw-w64` |
| Linux armhf・arm64용 크로스 컴파일러 | `sudo apt install g++-arm-linux-gnueabihf g++-aarch64-linux-gnu` |
| Android | Android command-line tools에서 `sdkmanager "ndk;29.0.14206865"`을 실행하고 `ANDROID_HOME`를 설정합니다. |

[Node.js의 도입](https://nodejs.org/en/download), [GLib의 빌드 조건](https://docs.gtk.org/glib/building.html), [CMake](https://cmake.org/download/), [MinGW-w64](https://www.mingw-w64.org/getting-started/), [NDK의 도입](https://developer.android.com/studio/projects/install-ndk)에는 자세한 정보가 있습니다. 진단 명령어는 설치나 라이선스에 대한 동의를 수행하지 않습니다.

```bash
npx muon-plugin doctor --target windows-amd64 --language c
npx muon-plugin doctor --target android-arm64-v8a --android-sdk-path "$ANDROID_HOME"
npx muon-plugin doctor --config native/counter/muon-plugin.build.json --target linux-amd64 --json
```

크로스빌드에서는, 호스트용 GLib와 같은 라이브러리를 대상용 라이브러리로 처리하지 않습니다. 대신, 해당 CPU에 맞는 개발용 라이브러리를 사용하며, `--sysroot` 또는 `--pkg-config-directories`를 사용하여 위치를 지정합니다. 필요하다면 `--cc`과 `--cxx`를 사용하여 컴파일러를 지정할 수 있습니다. 컴파일러 매개변수는 이러한 옵션에 포함되지 않습니다.

```bash
npx muon-plugin doctor --target linux-arm64 --sysroot /opt/sysroots/arm64
npx muon-plugin build native/counter/muon-plugin.build.json --target linux-arm64 --sysroot /opt/sysroots/arm64
```

외부 라이브러리도 디버깅에 포함된 경우, 빌드 설정의 `packages`에 pkg-config 방식과 그 사용 방법을 명시해야 합니다. 라이브러리 개발자가 해당 환경에 맞는 사용 방법을 지정해 주어야 합니다. 이는 존재 여부를 확인하는 설정일 뿐이며, 실제 링크 설정은 Make나 CMake와 같은 도구를 사용하여 별도로 설정해야 합니다.

```json
{
  "packages": [
    {
      "name": "libexample >= 1.0",
      "install": "Install libexample-dev for the selected target architecture.",
      "documentation": "https://example.org/libexample/install"
    }
  ]
}
```

빌드된 NPM 플러그인만을 사용하는 앱의 경우, 플러그인용 SDK, 컴파일러, NDK는 필요하지 않습니다. Android APK를 만들기 위해서는, muon-ui에서 지정한 JDK와 Android SDK와 같은 [앱용 환경](android.md)이 별도로 필요합니다.

## 대상 플랫폼 선택

| 대상 | SDK의 타겟 이름 |
| --- | --- |
| CEF / Linux | `linux-amd64`, `linux-armhf`, `linux-arm64` |
| CEF / Windows | `windows-i686`, `windows-amd64` |
| Android | `android-arm64-v8a`, `android-x86_64` |

플러그인의 `targets`에는 제공할 대상들을 설명해야 합니다. 앱을 빌드할 때 요청된 대상이 결과물로 나오지 않으면 오류가 발생합니다. 같은 출력 디렉토리 내에서 각 대상에 대해 `build`를 사용하면, 공통된 `muon-plugin.json`으로 결과물을 모을 수 있습니다. 이름이나 함수 카탈로그가 변경된 경우에는 새로운 출력 위치를 사용해야 합니다.

C++에서는 해당 애플리케이션과 동일한 cardio 헤더, 정의, 공유 라이브러리를 사용합니다. SDK에 포함된 cardio는 링크용으로 사용되며, 애플리케이션에서는 muon 측의 런타임을 사용합니다. 다른 cardio나 C++ 런타임을 플러그인으로 포함시키지 마세요. SDK는 ABI와 cardio 헤더의 식별자를 매칭시킵니다. 하지만, 다양한 컴파일러 간이나 향후 출시될 SDK와의 바이너리 호환성은 보장되지 않습니다.

안드로이드의 기본 최소 API 수준은 API 24입니다. 새로운 NDK API를 사용하는 플러그인이나 네이티브 서비스의 경우, 빌드 설정의 `androidApi`에 필요한 API 수준을 지정해야 합니다. 예를 들어, 33을 지정하면 SDK는 API 33용으로 컴파일되며, 그 값이 배포용 매니페스트에 기록됩니다. 포함된 앱의 경우도 `android.minSdk`에 같은 값 이상을 지정해야 합니다. C++ 런타임은 `c++_shared`을 사용하며, 의존하는 공유 라이브러리들도 16 KiB 페이지 단위로 처리됩니다. [NDK의 안드로이드 플랫폼 설정](https://developer.android.com/ndk/guides/cmake#android_platform) [안드로이드의 C++ 런타임](https://developer.android.com/ndk/guides/cpp-support) [페이지 크기에 대한 지원](https://developer.android.com/guide/practices/page-sizes)

Android에서 빌드된 공유 라이브러리를 포함할 경우, ELF 파일에 저장된 SONAME과 동일한 파일명을 `dependencies`에 지정해야 합니다. 외부에서 제공된 라이브러리에 SONAME가 없는 경우, 그 파일명을 빌드 설정의 `androidDependenciesWithoutSoname`에 각 ABI별로 지정해야 합니다. 예를 들어 `{ "android-arm64-v8a": ["libvendor.so"] }`과 같이 지정합니다. 이러한 지정 방식은 일반적인 종속 라이브러리에도 적용될 수 있습니다. SDK는 원본 바이너리 파일의 SHA-256 해시 값을 배포용 매니페스트에 기록합니다. 반면, APK 빌더는 동일한 ABI를 사용하는데도 이름만 같고 내용이 다른 라이브러리가 있다면 빌드를 중단합니다. [Android Linker를 사용할 때의 SONAME 처리 방법](https://github.com/aosp-mirror/platform_bionic/blob/main/android-changes-for-ndk-developers.md#missing-soname-enforced-for-api-level--23)

## 앱 내부에서만 사용하기

플러그인을 NPM 패키지로 만들 필요는 없습니다. 앱의 `muon.json`에 소스 경로를 상대적으로 지정하면 됩니다. CLI와 Vite는 소스를 빌드한 후에 함수 카탈로그를 읽어들입니다. 생성된 파일들은 앱의 `.muon/plugins/`에 저장됩니다.

```json
{
  "plugin": {
    "mode": "validate",
    "plugins": [
      {
        "name": "counter",
        "native": { "source": "native/counter/muon-plugin.build.json" },
        "imports": [{ "sources": ["src/**"], "allow": ["muon.counter.*"] }]
      }
    ]
  }
}
```

```typescript
import { increment } from 'muon:counter';
const value = await increment(41);
```

`native.source`에는 빌드 설정을, `native.manifest`에는 이미 존재하는 `muon-plugin.json`을, `native.package`에는 NPM 패키지 이름을 입력합니다. 이 세 가지 중 하나를 선택해야 합니다. `name`는 결과물의 등록 이름과 일치하도록 해야 합니다. 등록 이름, NPM 패키지 이름, 라이브러리 파일 이름은 각각 다른 것입니다.

앱에서 소스를 빌드할 경우, `native.sysroot`과 `native.androidSdkPath`도 지정할 수 있습니다. 각 소스마다 복잡한 크로스컴파일 조건이 다를 경우, 개발자가 `build`을 실행하여 앱이 그 `native.manifest`을 참조할 수 있도록 할 수도 있습니다. `signature`과 `salt`은 결과물에서 각 타겟에 맞게 설정해야 하므로, `native`을 지정하는 항목은 생략합니다.

## Make, CMake 및 사용자 지정 빌드

Make는 `muon-plugin.build.json`의 `sources`를 컴파일합니다. `build.args`에서는 `CPPFLAGS`나 `LDLIBS`와 같은 값들을 전달할 수 있습니다. SDK의 최소 버전은 호출할 때마다 다시 컴파일되므로, 헤더나 플래그의 변경 사항도 반영됩니다. 만약 독립적인 객체 단위로 증분적으로 빌드해야 한다면, Makefile이나 CMake를 직접 만들어야 합니다. 표준 Make의 경로에서는 영숫자와 `_ . / + -`을 사용할 수 있습니다. 공백 등이 포함된 경로의 경우에는 CMake나 독립적인 빌드 방법을 사용해야 합니다.

CMake의 기본 구조는 다음과 같습니다. `find_package(MuonPlugin CONFIG REQUIRED COMPONENTS Cardio)`과 `Muon::Cardio`를 사용합니다. C 버전의 경우에는 `find_package(MuonPlugin CONFIG REQUIRED)`과 `Muon::Plugin`를 사용합니다.

```bash
npx muon-plugin init native/counter --name counter --build-system cmake
npx muon-plugin build native/counter/muon-plugin.build.json --target linux-amd64
```

기존 프로젝트에 SDK만 연결하는 경우, 먼저 환경을 설정한 후에 빌드할 수 있습니다. `env --shell`은 POSIX 셸용입니다. JSON을 반환하는 `env`도 사용할 수 있습니다. 생성된 Makefile을 직접 실행할 경우에도, 이 환경을 설정해야 합니다.

```bash
eval "$(npx muon-plugin env --target linux-amd64 --shell)"
pkg-config --cflags --libs muon-plugin-cardio
make -C native/counter
cmake -S native/counter -B .build/counter -DMuonPlugin_DIR="$MUON_SDK/cmake" -DMUON_PLUGIN_TARGET=linux-amd64 -DMUON_PLUGIN_OUTPUT_DIRECTORY="$PWD/.build/plugin" -DMUON_PLUGIN_OUTPUT_NAME=counter
```

어떤 빌드든 `build.system: "custom"`과 `commands`로 지정할 수 있습니다. 각 명령어는 셸을 통하지 않고 직접 실행됩니다. 인수와 종속 파일의 경로에는 funcity의 `{{source}}`, `{{build}}`, `{{output}}`, `{{sdk}}`, `{{target}}`을 사용할 수 있습니다. `build.directory`은 소스 설정에서 가져온 상대 경로입니다. 생성된 결과물은 `{{build}}`에 저장되고, 완성된 플러그인은 `{{output}}`로 출력됩니다. 추가적인 도구들은 `build.tools`에서 진단 대상으로 추가됩니다.

```json
{
  "build": {
    "system": "custom",
    "tools": ["ninja"],
    "commands": [
      { "command": "cmake", "args": ["-S", "{{source}}", "-B", "{{build}}", "-G", "Ninja", "-DMuonPlugin_DIR={{sdk}}/cmake", "-DMUON_PLUGIN_TARGET={{target}}"] },
      { "command": "cmake", "args": ["--build", "{{build}}"] }
    ]
  }
}
```

이 예시에서는, 독자적인 CMakeLists.txt 파일이 환경 변수 `MUON_OUTPUT`을 사용하여 최종 출력 위치를 결정합니다. `commands[].command`와 `tools`의 `./compile`와 같은 상대 경로들은 `build.directory`를 기준으로 해석됩니다. 독자적인 빌드에서도 SDK의 공개 헤더와 컴파일 정의를 사용하며, 마지막으로 동일한 검증 과정을 거칩니다.

## 외부 소스 및 일반 공유 라이브러리

vendor나 submodule의 소스들은 해당 프로젝트의 빌드 방식을 사용할 수 있습니다. muon용 연결 코드와 빌드 설정은 자신의 관리 영역에 저장되어 있으며, 외부 소스나 node_modules에 생성된 파일들을 저장하지 않습니다. [독립 실행 예제](../../sdk/examples/README_ko.md)에서는 다른 디렉터리에 있는 C 라이브러리를 CMake의 `add_subdirectory`를 통해 불러와서 사용합니다.

외부 소스나 node_modules 내의 빌드 설정을 CLI를 통해 직접 지정할 경우, `--out`에 자신이 관리하는 출력 위치를 지정해야 합니다. 생략된 경우, 설정 파일 옆에 있는 `.muon-plugin/`로 출력됩니다. 앱의 `native.source`에서는 앱 측에서 출력 위치를 지정합니다.

공유 라이브러리를 유지하려면, `dependencies`에 해당 파일들의 경로를 명시해야 합니다. 일반적인 종속 라이브러리의 경우, `muon_init_plugin`는 필요하지 않습니다. Windows의 임포트 라이브러리와 같은, 개발 시에만 필요한 파일들은 `linkLibraries`으로 분류합니다.

```json
{
  "dependencies": {
    "linux-amd64": ["{{build}}/libexample.so"],
    "windows-amd64": ["{{build}}/example.dll"],
    "android-arm64-v8a": ["{{build}}/libexample.so"]
  },
  "linkLibraries": { "windows-amd64": ["{{build}}/libexample.dll.a"] }
}
```

결과물의 검사에서는 ELF 파일의 DT_NEEDED와 PE 파일의 임포트 정보를 확인합니다. 또한, 모든 종속성들이 제대로 설정되어 있는지도 확인합니다. 동일한 이름이지만 내용이 다른 라이브러리나, 예약된 런타임을 가진 라이브러리의 교체는 허용되지 않습니다. Linux에서는, 인접한 종속성에 참조되는 라이브러리에 대해 `$ORIGIN`의 RPATH나 RUNPATH를 지정합니다. SDK의 Make와 CMake의 기본 설정도 이미 준비되어 있습니다. [동적 링커의 사양](https://man7.org/linux/man-pages/man8/ld.so.8.html)와 [Windows용 DLL 파일 검색하기](https://learn.microsoft.com/en-us/windows/win32/api/libloaderapi/nf-libloaderapi-loadlibraryexw)에 따라 라이브러리들이 배치됩니다.

## npm 패키지로 배포하기

소스의 빌드 설정에 `headers`, `types`, `licenses`을 명시하면, 그 결과물들은 `include/`, `types/`, `licenses/`에 저장됩니다. 각 파일의 이름은 그대로 유지된 채로 해당 디렉토리 아래에 복사됩니다. 중복된 파일 이름은 피해야 하며, 공개 헤더 내의 include도 이 방식에 맞게 구성해야 합니다. 타입 선언과 함수 카탈로그는 작가가 관리합니다.

```bash
npx muon-plugin build native/counter/muon-plugin.build.json --target linux-amd64 --out packages/counter
npx muon-plugin build native/counter/muon-plugin.build.json --target windows-amd64 --out packages/counter
npx muon-plugin verify packages/counter/muon-plugin.json --target linux-amd64
```

완성된 디렉토리에 다음의 package.json 파일을 넣은 후, `npm pack`을 확인합니다. `native` 아래에는 빌드된.so/.dll 파일들과 종속 파일들이 포함됩니다. `postinstall`에서의 컴파일은 필요하지 않습니다.

```json
{
  "name": "my-muon-counter",
  "version": "1.0.0",
  "types": "./types/index.d.ts",
  "exports": {
    ".": { "types": "./types/index.d.ts" },
    "./muon-plugin.json": "./muon-plugin.json"
  },
  "files": ["muon-plugin.json", "native", "include", "types", "licenses"]
}
```

```bash
cd packages/counter
npm pack
```

만약 자신의 빌드가 이미.so/.dll 파일을 생성하고 있다면, Node.js API의 `packagePlugin` 또는 `muon-plugin package <config.json>`를 사용할 수 있습니다. 설정값은 `PackagePluginOptions` 타입과 동일하며, `outputDirectory`, `name`, `functions`, `targets`와 같은 임의의 공개 파일을 지정할 수 있습니다. 바이너리의 스트립이나 서명은 포장하기 전에 처리해야 합니다. 포장 시 SHA-256 해시를 생성하므로, 그 이후의 처리에서는 검증에 실패할 수 있습니다.

## npm 패키지 사용하기

```bash
npm install my-muon-counter
```

방금 설정한 앱의 `native`을 `{ "package": "my-muon-counter" }`로 변경합니다. 앱은 빌드 대상인 결과물을 선택하고, 함수 카탈로그에서 Vite의 가상 모듈을 생성합니다. 빌드 과정에서 Windows DLL과 같은 파일들을 실행할 필요는 없습니다. 실행 시에도 실제 등록된 결과와 카탈로그를 비교합니다.

형식 선언은, 개발자가 가상 모듈용 선언을 제공하는 경우, 또는 앱 내에서 다음과 같이 연결됩니다. SDK의 기본 형식은 `counterPlugin` 인터페이스를 생성합니다.

```typescript
// src/plugins.d.ts
// Keep this file free of top-level imports so this declares an ambient module.
declare module 'muon:counter' {
  export const increment: import('my-muon-counter').counterPlugin['increment'];
}
```

`native`를 사용하여 배포된 내용을 참조해도, JavaScript의 접근 권한은 증가하지 않습니다. `mode`, `imports`, `allow` 등, 플러그인에 고유한 `config` 설정들은 앱이 직접 지정합니다. [플러그인을 사용하는 방법](muon-plugins.md)를 참조하시기 바랍니다.
