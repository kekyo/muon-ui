# muon

웹 기술로 네이티브 애플리케이션을 개발할 수 있는 크로스 플랫폼 프레임워크

![muon](./images/muon-120.png)

[![Project Status: WIP – Initial development is in progress, but there has not yet been a stable, usable release suitable for the public.](https://www.repostatus.org/badges/latest/wip.svg)](https://www.repostatus.org/#wip)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![npm version](https://img.shields.io/npm/v/muon-ui.svg)](https://www.npmjs.com/package/muon-ui)

---

[English](./README.md) · [العربية](./README_ar.md) · [Español](./README_es.md) · [Français](./README_fr.md) · [हिन्दी](./README_hi.md) · [日本語](./README_ja.md) · 한국어 · [Português](./README_pt.md) · [Русский](./README_ru.md) · [简体中文](./README_zh-CN.md)

> [일본어 원문](./README_ja.md)을 기계 번역한 문서로, 일부 내용이 부정확할 수 있습니다. 오류를 발견하면 풀 리퀘스트로 알려 주세요.

## muon이란?

오래된 네이티브 GUI 애플리케이션을 현대적인 모습으로 바꾸고 싶었던 적이 있나요?
애플리케이션을 통째로 교체하는 일은 워낙 복잡해서 늘 고민거리였습니다.

원인이 다양해 한 가지 방법으로 모든 문제를 쉽게 해결할 수는 없습니다.
그래도 누구나 적은 비용으로 애플리케이션을 새롭게 만들고 싶을 것입니다.

muon(/ˈmjuːɒn/)은 Linux와 Windows에서는 CEF(Chromium Embedded Framework)를, Android에서는 WebView를 사용하는 크로스 플랫폼 GUI 애플리케이션 프레임워크입니다.
[Electron](https://www.electronjs.org/) 같은 유사한 프로젝트를 들어 보셨을 겁니다.

크게 보면 muon도 같은 종류의 프레임워크입니다.
로컬에서 실행되는 GUI 애플리케이션을 웹 애플리케이션처럼 구현할 수 있습니다.

muon을 사용하면 React나 Vue처럼 오랫동안 발전해 왔고 널리 쓰이는 웹 UI 프레임워크로 네이티브 애플리케이션을 만들 수 있습니다.

![vscode](./images/vscode.png)

그렇다면 muon은 기존 프레임워크와 무엇이 다를까요?

muon은 로컬 GUI 애플리케이션 개발에 특화되어 있습니다.
데스크톱 버전에서는 허용 목록으로 외부 웹 리소스에 대한 접근을 제한합니다.

CEF를 사용하면서도 전 세계 웹 사이트에 마음대로 접근할 수 없다니 아쉽게 느껴질 수 있습니다.
하지만 저희는 이러한 자유로운 접근이 기존 솔루션을 복잡하고 다루기 어렵게 만든 가장 큰 원인이라고 봅니다.

> Android에서 WebView의 외부 통신은 Android 권한과 앱의 네트워크 보안 설정을 따릅니다. [Android 버전의 제약 사항](./docs/ko/limitation.md#android-webview-백엔드)

네이티브 라이브러리와 연동할 수 있는 완전 비동기식 플러그인 시스템도 제공합니다.
사전에 설정한 기능만 사용할 수 있으므로 사용하지 않는 기능이 노출되지 않습니다.

WebGL, WebGPU, WebAssembly, Web Workers, 로컬 스토리지 등은 CEF와 WebView에서처럼 사용할 수 있습니다.
데스크톱 버전에서는 DevTools를 열 수 있습니다. CDP(Chrome DevTools Protocol)도 지원하므로 VS Code에서 디버깅하거나 Playwright를 연결해 앱을 조작할 수 있습니다.
Chromium이나 Chrome에서 `chrome://inspect/`을 열어 원격으로 DevTools를 사용할 수도 있습니다.

이 방식은 GTK, Qt, Windows 등의 네이티브 앱을 웹 앱으로 옮길 때 겪는 주요 문제 하나를 해소해 줍니다. 웹 기술 생태계를 활용해 현대적인 로컬 GUI 앱을 개발할 수 있습니다.

첫 muon 앱을 쉽게 만들 수 있도록 개발 단계도 최소화했습니다.
데스크톱 버전의 최소 구성이라면 npm 패키지를 설치하고 설정 파일에 한 줄만 추가하면 첫 muon 앱을 실행할 수 있습니다.

Linux, Windows, Android에 배포할 수 있습니다.

![android](./images/get-started-android.png)

> Android 빌드는 아직 실험 단계이며 완성을 위해 작업 중입니다.

Linux용으로는 deb 패키지, AppImage 또는 tar 아카이브를, Windows용으로는 NSIS(Nullsoft Scriptable Install System) 설치 프로그램 또는 ZIP 파일을 생성할 수 있습니다.

### 주요 기능

- 데스크톱 버전에서는 허용 목록으로 외부 웹 리소스에 대한 접근을 제한할 수 있습니다.
- npm 패키지로 제공되므로 복잡한 설정이나 변경 없이 웹 앱 프로젝트를 네이티브 GUI 앱으로 전환할 수 있습니다.
- Linux와 Windows에서는 CEF로, Android에서는 WebView로 렌더링합니다.
- Vite 플러그인을 제공합니다. 데스크톱 버전에서는 Vite의 HMR(핫 모듈 교체) 기능으로 개발 중인 앱의 미리 보기를 실시간으로 갱신할 수 있습니다.
- Linux(deb, AppImage)와 Windows(NSIS) 패키지 생성 및 포터블 실행을 지원합니다.
- Android 앱도 빌드할 수 있습니다(실험적 기능).
- 데스크톱 버전에서는 DevTools를 열거나 CDP로 원격 디버깅할 수 있습니다.
- 플러그인 시스템을 제공하며 허용 목록으로 사용 가능한 플러그인 기능을 제한할 수 있습니다.
- 독립 SDK로 C/C++ 플러그인을 개발하고 미리 빌드한 npm 패키지로 배포하거나 사용할 수 있습니다.
- 내장 플러그인으로 로컬 파일에 접근할 수 있습니다. 데스크톱 버전에서는 파일 선택 대화 상자를 열고 자식 프로세스를 실행하거나 창의 위치와 크기를 변경할 수도 있습니다.

### 요구 사항

- 지원 아키텍처
  - Linux: amd64, armhf, arm64
  - Windows: i686, amd64
  - Android: arm64-v8a, x86_64
- 빌드 환경
  - Node.js 20 이상
  - Vite 5 이상

---

## muon 빠른 시작

이 절은 Linux와 Windows를 기준으로 설명합니다.
Android용 SDK와 JDK 준비, Vite 설정, APK 생성 및 서명 방법은 [Android 앱 빌드 및 배포](./docs/ko/android.md)를 참조하세요.

첫 muon 앱을 만들어 보겠습니다.
평소처럼 [Vite 템플릿](https://vite.dev/guide/)을 사용해 “my-muon-app” 프로젝트를 만듭니다.

```bash
npm create vite@latest my-muon-app -- --template react-ts
```

이 예제에서는 React와 TypeScript를 선택했습니다. 다른 템플릿을 선택해도 되지만 TypeScript는 활성화하세요.
다음 명령으로 의존성을 설치하고 개발 서버를 시작합니다.

```bash
cd my-muon-app
npm install
npm run dev
```

Vite 개발 서버가 시작되면 표시된 링크를 클릭해 브라우저에서 페이지를 확인할 수 있습니다.

프로젝트에 muon을 설치합니다.

```bash
npm install -D muon-ui
```

npm 패키지에는 CEF 바이너리가 들어 있지 않습니다. 필요할 때 공식 CDN에서 내려받습니다.

Vite에서 muon 앱을 빌드할 수 있도록 `vite.config.ts`에 muon 플러그인을 추가합니다.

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

준비가 끝났습니다. 이제 muon을 실행합니다.

```bash
npm run dev
```

muon 창이 열리고 Vite 템플릿 프로젝트의 페이지가 표시됩니다.

![Get started](./images/get-started.png)

“Explore Vite” 같은 버튼을 클릭하면 새 창에 조금 실망스러울 수도 있는 다음 페이지가 나타납니다.

![Forbidden](./images/forbidden.png)

이 화면은 muon의 네트워크 접근 필터가 작동한다는 증거입니다. 허용 목록에 없는 다른 사이트의 콘텐츠에 대한 접근이 차단된 것입니다.

`F12` 키를 누르면 muon DevTools를 열 수 있습니다.

![muon DevTools](./images/devtools.png)

CDP(Chrome DevTools Protocol)도 활성화되어 있으므로 Playwright로 앱을 조작하거나 VS Code에서 디버깅할 수 있습니다. 자세한 내용은 DevTools 장을 참조하세요.

muon 앱을 패키징하려면 다음 명령을 실행합니다.

```bash
npx muon pack
```

Linux와 Windows용 배포 파일이 `artifacts/`에 생성됩니다. Linux용 AppImage는 CPU 아키텍처별로 파일 하나만 배포하면 됩니다. 생성 방법과 실행 환경은 [muon CLI](./docs/ko/muon-cli-advanced-topics.md#appimage-생성-및-실행)를 참조하세요.

---

## 문서

다음 문서에서 muon을 더 자세히 알아볼 수 있습니다.

### 사용자 가이드

- [muon 시작하기](./docs/ko/getting-started.md)
- [Android 앱 빌드 및 배포](./docs/ko/android.md)
- [CEF 다운로드 및 업데이트](./docs/ko/cef-download-and-update.md)
- [muon DevTools](./docs/ko/muon-devtools.md)
- [로컬 에셋 구성](./docs/ko/local-assets.md)
- [muon 플러그인 사용하기](./docs/ko/muon-plugins.md)
- [백그라운드 서비스](./docs/ko/services.md)
- [QuickJS로 메모 서비스 만들기](./docs/ko/quickjs-service-tutorial.md)
- [로컬 HTTP 및 WebSocket 서버](./docs/ko/local-server.md)
- [외부 네트워크 접근](./docs/ko/external-network.md)

### 고급 주제

- [muon CLI](./docs/ko/muon-cli-advanced-topics.md)
- [패키지 설치 경로](./docs/ko/package-install-location-advanced-topics.md)
- [CEF 버전과 CEF API 버전](./docs/ko/cef-version-and-cef-api-version-advanced-topics.md)
- [CEF 바이너리 업데이트 세부 사항](./docs/ko/cef-binary-update-details-advanced-topics.md)
- [창 간 통신의 제약 사항](./docs/ko/window-communication-limitations-advanced-topics.md)
- [로컬 에셋 권한](./docs/ko/local-asset-permissions-advanced-topics.md)
- [로컬 에셋 패키징](./docs/ko/local-asset-packing-advanced-topics.md)
- [출처별 접근 권한](./docs/ko/origin-based-permissions-advanced-topics.md)

### 레퍼런스

- [muon.json 레퍼런스](./docs/ko/muon-json-reference.md)
- [muon Vite 플러그인 레퍼런스](./docs/ko/muon-vite-plugin-reference.md)
- [muon 내장 플러그인 레퍼런스](./docs/ko/muon-built-in-plugin-reference.md)

### muon 플러그인 구현

- [muon 플러그인 개발](./docs/ko/muon-plugin-develop.md)
- [독립 SDK를 사용한 외부 플러그인 개발 및 npm 배포](./docs/ko/muon-plugin-sdk.md)

### 기타

- [소스에서 muon-ui 빌드하기](./docs/ko/muon-ui-self-build-advanced-topic.md)
- [제약 사항](./docs/ko/limitation.md)

---

## 라이선스

MIT 라이선스로 배포합니다.
