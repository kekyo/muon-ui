# 로컬 에셋 구성

muon의 특징적인 기능 중 하나는 바로 로컬 아티팩트입니다.
데스크톱 버전에서는 `asset://`을 통해 로컬 아티팩트를 참조합니다. 안드로이드 버전에서는 APK에 포함된 아티팩트를 `https://main.asset.muon.invalid/`에서 불러옵니다. [안드로이드의 자산 설정](./android.md#설정과-muon-api)

muon Vite 플러그인을 사용하고 있다면, 별도로 신경 쓸 필요는 없습니다. 하지만 muon 앱이 페이지를 어떻게 표시하는지 알아두는 것이 좋습니다.
데스크톱 버전에서는, 실행 방법에 따라 자산을 참조할 위치가 달라집니다.

1. `npm run dev` 실행 시, muon은 Vite의 개발 서버에서 `http://localhost:5173/index.html`를 읽어들입니다.
2. muon 앱을 `npx muon run`에서 실행할 경우, muon은 `dist/`에 저장된 내용을 직접 `asset://main/`으로 참조할 수 있습니다. 그 결과, `asset://main/index.html`가 참조됩니다.
3. `npm run build`에서 생성된 muon 앱(`dist-muon/linux-amd64/` 등)을 실행할 경우, 자산 파일들을 직접 `asset://main/`으로 참조할 수 있습니다. 그 결과로 `asset://main/index.html`가 참조됩니다. 이때, 자산 파일들은 `dist/`이 아니라, 이들을 패키징한 `assets.zip`에서 참조됩니다.

첫 번째 방식은 Vite HMR을 통한 디버깅을 편리하게 합니다. Vite에서 개발용으로 실행할 때만 URL 출처가 Vite 서버(`http://localhost:5173/`)입니다. 두 번째와 세 번째 방식은 배포된 앱과 비슷하며 URL 출처는 `asset://main/`입니다.

따라서, URL의 원본이 변경될 수 있으므로, muon 앱을 구현할 때는 이 점에 주의해야 합니다.
예를 들어, 현재의 URL을 고정된 `http://localhost:5173/`으로 처리하는 코드를 작성하면, muon 앱이 빌드되는 순간 오작동이 발생합니다.
Vite를 자주 사용하는 개발자라면, 배포 후에 URL이 변경된다는 사실은 일반적으로 예상할 수 있는 일입니다. 따라서 그다지 불편함을 느끼지 않을 것입니다.
