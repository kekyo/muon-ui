# muon-plugin-sdk

[English](./README.md) · [العربية](./README_ar.md) · [Español](./README_es.md) · [Français](./README_fr.md) · [हिन्दी](./README_hi.md) · [日本語](./README_ja.md) · 한국어 · [Português](./README_pt.md) · [Русский](./README_ru.md) · [简体中文](./README_zh-CN.md)

Linux와 Windows의 CEF 환경 및 Android에서 muon-ui용 C/C++ 네이티브 플러그인과 서비스를 개발할 수 있는 SDK입니다. QuickJS 서비스용 TypeScript API도 제공합니다. muon-ui 본체의 소스 코드나 빌드 환경을 내려받지 않아도 공개 헤더와 대상별 링크 라이브러리를 사용할 수 있습니다.

서비스 템플릿은 `npx muon-plugin init native/worker --kind service --name worker`로 생성합니다. TypeScript 서비스는 `muon-plugin-sdk/services`의 `defineService()`으로 정의합니다. 참조 획득 및 해제, 자동 시작, 화면과의 통신, QuickJS에서 네이티브 코드 호출에 대해서는 [서비스 가이드](https://github.com/kekyo/muon-ui/blob/main/docs/ko/services.md)를 참조하세요.

```bash
npm install -D muon-plugin-sdk
npx muon-plugin init native/counter --name counter
npx muon-plugin doctor --config native/counter/muon-plugin.build.json --target linux-amd64
npx muon-plugin build native/counter/muon-plugin.build.json --target linux-amd64
```

기본 구성은 C++20과 cardio, Make, pkg-config입니다. C99는 `--language c`로, 사용자 정의 CMake 템플릿은 `--build-system cmake`로 선택합니다. 기존 빌드 시스템에서도 SDK의 환경과 출력 형식을 사용할 수 있습니다.

`doctor`는 필요한 도구, NDK, 대상별 라이브러리와 SDK 파일을 확인하고 누락된 항목과 설치 방법을 함께 표시합니다. 미리 빌드된 플러그인을 사용하는 앱에는 플러그인 개발용 SDK나 네이티브 컴파일러가 필요하지 않습니다.

[개발, 설치 및 npm 배포 가이드](https://github.com/kekyo/muon-ui/blob/main/docs/ko/muon-plugin-sdk.md)와 [독립 실행 예제](examples/README_ko.md)를 참조하세요. SDK와 muon-ui는 같은 릴리스의 버전을 사용합니다. 지원 대상은 Linux(amd64, armhf, arm64), Windows(i686, amd64), Android(arm64-v8a, x86_64)입니다.
