# 소스에서 muon-ui 빌드하기

필요한 패키지를 설치합니다.

```bash
apt-get update
apt-get install -y \
  build-essential ca-certificates cmake curl dbus file g++-mingw-w64 \
  git libasound2-dev libdrm-dev libgbm-dev libgtk-3-dev \
  libnss3-dev libxss-dev ninja-build wine xvfb
apt-get install -y \
  nodejs npm
```

- Node.js는 24버전에서도 테스트가 되었습니다. [nvm](https://github.com/nvm-sh/nvm)에서도 사용할 수 있습니다.

Android 부품을 포함한 muon 본체의 빌드와 전체 테스트를 위해서는 JDK 17~25 및 Android SDK도 필요합니다. 현재는 JDK 25.0.3을 사용하여 테스트를 진행하고 있습니다. [안드로이드 앱의 준비](./android.md#필수-환경) 작업을 수행한 후, 본체의 네이티브 부품을 만들기 위한 NDK와 CMake를 추가해야 합니다. 일반적인 muon 앱 사용자에게는 이러한 추가 작업은 필요하지 않습니다.

```bash
android --sdk="$ANDROID_HOME" sdk install ndk/29.0.14206865 cmake/4.1.2
```

## 소스 배치

실행 시의 기능들은 `core/`에 위치합니다. CLI와 Vite와의 연동 기능, 그리고 앱의 빌드 및 배포 기능들은 `ui/`에 위치합니다. 각각의 `common/`은 공통적인 처리 과정이며, `cef/`와 `android/`는 각각의 백엔드에 특화된 처리 과정입니다. 테스트 기능들은 실제 구현과 동일한 계층인 `common-test/`, `cef-test/`, `android-test/`에 위치합니다.

`builder/`에는 네이티브 빌드 도구가 있으며, `node/`에는 Node.js 서비스를 실행하는 데 필요한 코드가 있습니다. 사용자용 npm 패키지인 `muon-ui`의 소스 코드는 `ui/` 디렉토리에 있습니다.

## 빌드 및 테스트

```bash
npm install
npm run build
npm run test
```

muon을 디버깅 페이지에서 실행합니다.

```bash
npm run dev
```

## Android 기기 테스트

전체 테스트에서는 APK 빌드와 정적 검증까지 진행됩니다. 단말기에서의 검증은 ADB 연결 후 다음 명령어를 사용하여 수행하세요. 에뮬레이터는 API 37・x86_64・16 KiB 페이지를, Pixel 6는 API 37・arm64-v8a・4 KiB 페이지를 검증 대상으로 합니다.

```bash
ANDROID_SERIAL=emulator-5556 npm run test:android --workspace muon-android-tester
ANDROID_SERIAL=your-pixel6-serial npm run test:android:pixel6 --workspace muon-android-tester
```

npm 배포 파일만 사용하는 독립 앱에서는 공개 CLI와 Vite, 서명, 저장, 재시작, 업데이트 후의 데이터 보존을 확인합니다. 검증을 위해 기기의 전용 테스트 앱 `dev.muon.e2e.publicconsumer`을 다시 만듭니다.

```bash
npm run build --workspace muon-ui
mkdir -p .run/android-e2e
npm pack --workspace muon-ui --pack-destination .run/android-e2e
ANDROID_SERIAL=your-device-serial node ui/android-test/test-packaged-application.mjs .run/android-e2e/muon-ui-0.0.1.tgz
```

tgz 파일의 이름은 실제 버전에 맞게 지정해 주세요. `--plugins`을 붙일 경우, 먼저 `npm test --workspace muon-android-tester`를 사용하여 테스트 플러그인을 생성해 주세요. 생성된 결과물은 `core/android-test/.build/plugins/<abi>/`에 저장됩니다. `--validate`를 함께 사용하면 validate 모드에서 권한 검사도 함께 수행됩니다. CI 환경에서도 동일한 독립형 애플리케이션을 16 KiB 에뮬레이터에서 테스트할 수 있습니다.

## Windows 바이너리의 종단 간 테스트

Windows 바이너리 형태의 e2e 테스트를 수행하기 위해서는, [agent-rover](https://github.com/kekyo/agent-rover/)이라는 원격 에이전트가 실행되는 Windows 11(amd64) 시스템이 필요합니다. 가상 머신도 사용할 수 있습니다. 연결할 때는 Node.js도 필요합니다. 현재는 Node.js 24를 사용하여 테스트를 진행하고 있습니다. 설치가 완료된 후에는 agent-rover를 재시작하여 새로운 PATH 설정을 반영해야 합니다.

연결에는 agent-rover 0.11.0의 표준 설정을 사용합니다. [공식 사용자 안내서의 연결 설정](https://github.com/kekyo/agent-rover/blob/0.11.0/README_ja.md#接続設定ファイル)에 따라, 테스트를 실행하는 사용자의 홈 디렉터리에 있는 `~/.agent-rover`에 연결 정보를 등록해 주세요. 이미 등록된 경우, 호스트나 토큰을 환경 변수로 저장할 필요는 없습니다.

Windows 측의 에이전트도 0.11.0 버전을 사용하도록 해주세요. 0.10.0 버전에서의 업데이트 시에는 Windows에서 에이전트를 종료시킨 후, 배포된 파일을 교체하고 다시 부팅해야 합니다. [공식 업데이트 절차](https://github.com/kekyo/agent-rover/blob/0.11.0/README_ja.md#windows-エージェントの更新)을 참조하시기 바랍니다.

설정 파일의 예시입니다.

```ini
[win11]
test-agent.example.com=<access-token>
```

일반적인 `npm test`을 사용하면, Windows i686・amd64용 화면 테스트와 설치 프로그램의 실제 시스템 테스트도 함께 수행됩니다. 실제 시스템 테스트만을 수행하도록 하는 명령어는 다음과 같습니다.

```bash
npm run test:windows-e2e --workspace muon-core-tester
npm run test:windows-nsis-e2e --workspace muon-ui
```

기본적으로는 `win11` 섹션을 사용합니다. 다른 섹션을 사용하고자 하는 경우, 명령어에 `MUON_E2E_AGENT_SECTION=vm`와 같은 값을 지정해 주세요. 연결 대상의 선택 및 재시도는 SDK가 처리합니다. SDK는 실행 시 작업이 이루어지는 디렉토리에 있는 `.agent-rover`을 우선시하므로, npm 작업 공간 내에 동일한 이름의 파일을 저장할 경우, 설정의 우선순위에 주의해야 합니다.

설정 파일이 없는 경우나, SDK가 연결을 성공적으로 설정하지 못한 경우에만, 그 이유를 표시하고 실제 장비에서 테스트를 건너뛰게 됩니다. 연결이 성공된 후에 발생하는 빌드, 전송, 검증 관련 오류는 테스트가 실패한 것으로 간주됩니다. 로컬 빌드 중이나 각 스위트가 종료될 때는, 실제 장비와의 연결을 해제합니다.

실제 시스템상에서 작업 디렉터리는 `MUON_E2E_REMOTE_WORK_DIR`으로 변경할 수 있습니다. 실제 시스템의 PATH에 Node.js가 없는 경우, 테스트를 위해 사용할 실행 파일을 `MUON_E2E_REMOTE_NODE_PATH`로 지정할 수 있습니다. 화면 테스트는 CDP와 HTTP용 IPv4 통신 경로를 자동으로 확인합니다. HTTP 서버로의 리턴 주소를 별도로 지정해야 하는 네트워크 환경에서는 `MUON_E2E_REMOTE_HTTP_HOST`을 사용할 수 있습니다.

## 패키지 생성

```bash
# Prerequisities
sudo apt-get install -y podman
sudo podman run --rm --privileged docker.io/multiarch/qemu-user-static --reset -p yes

# Verify QEMU is working:
podman run --rm --platform linux/arm64 docker.io/library/debian:trixie-slim uname -m
# Should output: aarch64
```

패키지를 생성하기 전에, 빌드에 필요한 컨테이너 이미지를 준비해야 합니다. 이 과정을 통해 네이티브 빌드가 가능해집니다.
플랫폼 검증에 필요한 의존 관계들을 각 타겟용 Podman 이미지에 반영하기 위해, 패키지를 생성할 때마다 해당 의존 관계들을 함께 포함시킵니다.
각 컨테이너 내에서 apt 패키지를 설치하는 시간을 줄일 수 있습니다.

```bash
# Build prerequisite images
./prereq.sh
```

그 후, 다음 명령어를 사용하여 모든 플랫폼용 바이너리를 빌드하고, NPM 패키지를 생성합니다.

```bash
npm run pack
```

패키지 생성의 시작점은 `build_package.sh`입니다. 생성 옵션을 직접 전달하고 싶다면, `build_package.sh`를 실행하세요.

- 지원되는 모든 아키텍처에 대해 네이티브 코드를 빌드하고 테스트하는 데는 상당한 시간이 소요됩니다. 이 과정에는 최대 30분 이상이 걸릴 수 있습니다.

### Linux 기준 빌드 및 의존성 정보

Linux 배포판은 `prereq.sh`이 만든 Debian 12 컨테이너에서 빌드됩니다. GCC 12와, 공유 라이브러리를 정의하는 `scripts/linux-baseline.Containerfile`도 사용됩니다. GTK와 GLib는 컨테이너의 시스템 패키지에 링크되어 있으며, 실행 시에는 배포판의 시스템 라이브러리를 사용합니다. 배포판에는 GTK 관련 공유 라이브러리, 입력 모듈, 이미지 로더, 설정 데이터 등이 추가되지 않습니다.

CEF나 기준 환경을 업데이트한 경우, 이미지를 다시 생성하고 관련 파일들도 다시 만들어야 합니다. amd64만을 확인하려면, 두 명령어 모두에 `--arch amd64`을 추가해야 합니다.

```bash
bash prereq.sh --force
bash build_package.sh --target dist
```

각 대상에 대한 `core/cef/dist-linux-*/linux-dependencies.json`에는, 빌드 과정에서 사용된 CEF, 라이브러리 요구사항, 기준 환경, deb 파일의 종속성 정보가 저장됩니다. 동일한 위치에 있는 `.json.txt` 파일이, 읽을 수 있는 형태로 제공됩니다. 빌드 과정에서 필요한 요구 사항이나 라이브러리를 해결하지 못하면, 보고서를 제출하여 실패로 처리됩니다.

이러한 종속 정보들은 `ui/dist/runtime/<target>/`에 저장됩니다. 앱을 패키징할 때, 이 정보들과 앱 자체의 네이티브 구성 요소들로부터 요구사항을 결합하기 위해 CEF를 다시 가져오는 것은 필요하지 않습니다. 실행 시 CEF를 선택하는 정책을 변경해도, 분석 입력의 CEF는 변하지 않습니다.

NPM이 배포되기 전에 필요한 검사와, 별도의 애플리케이션에서 AppImage・deb・tar.gz 형태로 파일을 생성하는 과정은 다음 명령어를 사용하여 확인할 수 있습니다. 단일 대상에 대한 빌드가 완료된 후에는, 검사 명령어의 끝에 `linux-amd64`을 추가해 주세요.

```bash
npm run verify:package-runtime --workspace muon-ui
mkdir -p .run/linux-package-check
npm pack --workspace muon-ui --ignore-scripts --pack-destination .run/linux-package-check
node ui/cef-test/test-packaged-appimage.mts .run/linux-package-check/muon-ui-0.0.1.tgz linux-amd64 linux-armhf linux-arm64
```

tgz 파일의 이름은 실제 버전에 맞게 지정해야 합니다. 이 검사는 임시 디렉토리에 NPM 패키지를 설치한 후, 공개된 CLI를 통해 3가지 형식으로 파일을 생성합니다. 또한, 파일에 라이선스 정보나 종속성 정보, CEF가 포함되어 있지 않은지 확인합니다. AppImage 생성 도구는 해시를 확인하여 해당 파일을 캐시합니다. CI 환경에서는 amd64 형식의 기준 빌드에서도 동일한 검사를 수행합니다. 일반적인 `npm test`은 개발용 빌드의 검증도 수행하므로, NPM을 만들기 전에 배포용 스테이징 환경을 준비해 두는 것이 좋습니다.
