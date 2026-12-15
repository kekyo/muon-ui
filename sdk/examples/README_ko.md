# 독립 실행형 플러그인 및 앱 예제

[English](./README.md) · [العربية](./README_ar.md) · [Español](./README_es.md) · [Français](./README_fr.md) · [हिन्दी](./README_hi.md) · [日本語](./README_ja.md) · 한국어 · [Português](./README_pt.md) · [Русский](./README_ru.md) · [简体中文](./README_zh-CN.md)

이 디렉터리를 muon-ui 저장소 외부로 복사해 사용할 수 있습니다. `application`에서 `npm install`을 실행하고 `npx muon-plugin doctor --target linux-amd64`로 필요한 환경을 확인하세요. 출시 전 SDK와 muon-ui를 시험하려면 `npm install -D /path/to/muon-plugin-sdk.tgz /path/to/muon-ui.tgz`로 두 패키지의 tgz 파일을 지정합니다.

| 디렉터리        | 예제 설명                                                                                                                             |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `local`         | 표준 Make와 pkg-config를 사용하는 앱 전용 C++20 및 cardio 플러그인입니다.                                                             |
| `vendor-plugin` | 다른 디렉터리의 라이브러리를 CMake로 가져오는 C99 플러그인입니다.                                                                     |
| `vendor-source` | 외부 라이브러리 대신 사용하는 작은 독립형 C 라이브러리 예제입니다. muon이나 SDK에 의존하지 않습니다.                                  |
| `application`   | 위의 두 플러그인을 로컬 소스로 참조하고 버튼을 누르면 둘 다 호출하는 Vite 앱입니다.                                                   |
| `npm-package`   | `local`의 빌드 결과물을 npm으로 배포하기 위한 package.json 파일입니다.                                                                |
| `services`      | C99 에코 서비스, QuickJS 에코·이벤트 및 네이티브 플러그인 호출 서비스, Node.js 파일 읽기 및 쓰기 서비스와 TypeScript 타입 선언입니다. |

서비스 예제는 [서비스 가이드](https://github.com/kekyo/muon-ui/blob/main/docs/ko/services.md)와 함께 사용하세요. `init --kind service --language c`로 생성한 `service.c`에 `native-echo.c`의 내용을 복사하고 서비스의 `entry`에 TypeScript 파일을 지정합니다. `quickjs-native.ts`을 사용하려면 일반적인 `init --name counter` 명령으로 만든 플러그인의 빌드 결과물과 `muon.counter.increment` 호출 권한이 필요합니다.

`node-files.ts`는 CEF용 Node.js 서비스입니다. `package.json`이 있는 서비스 프로젝트에 `node-greeting.txt`와 함께 복사하고 `runtime: "node"`, `project`, `entry`를 지정하세요. `greet` 응답에는 에셋 내용을 사용하며 비동기 종료 처리 중에 마지막 이름을 서비스 전용 데이터 영역에 저장합니다.

`application`에서 `npm run dev`를 실행하면 개발용 앱이 시작됩니다. Linux용 빌드에는 `npm run build`, Windows용에는 `npx muon build --target windows-amd64`, Android용에는 `npx muon build --target android`를 사용합니다. 각 플랫폼의 앱 개발 환경도 준비하세요.

실제 외부 라이브러리나 서브모듈을 사용하려면 `vendor-plugin/muon-plugin.build.json`의 `VENDOR_SOURCE_DIR`과 CMake에서 링크할 대상을 외부 프로젝트에 맞게 조정하세요. 외부 소스는 그대로 두고 연동 코드를 `vendor-plugin`에 넣습니다. 빌드 결과물은 SDK가 지정한 디렉터리에 생성합니다.

npm 배포를 시험하려면 `application`에서 다음 명령을 실행하세요. 필요한 대상마다 빌드를 반복한 뒤 패키지를 만드세요.

```bash
npx muon-plugin build ../local/muon-plugin.build.json --target linux-amd64 --out ../npm-package
npx muon-plugin verify ../npm-package/muon-plugin.json --target linux-amd64
cd ../npm-package
npm pack
```

앱에 `npm install`로 이 tgz 파일을 설치하고 counter의 참조를 `"native": { "package": "muon-example-counter" }`로 바꾸면 미리 빌드된 npm 패키지를 사용하는 예제가 됩니다. `vendor_counter`도 같은 방식으로 패키징할 수 있습니다. 모든 플러그인을 미리 빌드된 패키지에서 가져오는 앱은 개발 의존성에서 SDK를 제거할 수 있습니다.

.so/.dll 의존 라이브러리와 공개 타입 배포, 접근 권한, 사용자 정의 빌드 설정은 [가이드](https://github.com/kekyo/muon-ui/blob/main/docs/ko/muon-plugin-sdk.md)를 참조하세요.
