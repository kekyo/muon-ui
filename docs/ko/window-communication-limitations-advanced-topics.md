# 창 간 통신의 제약 사항

아래는 데스크톱 버전의 설정 내용입니다. Android 버전의 경우, `browser.allowUnsafeJavaScriptParentAccess`을 생략하거나 빈 배열을 지정해야 합니다.

`browser.allowUnsafeJavaScriptParentAccess`은, 한 페이지에서 다른 페이지를(다른 창에서) 열 때, 자식 페이지에서 부모 페이지의 오브젝트에 접근할 수 있는지 여부를 필터링합니다.
기본적으로 이 리스트는 비어 있는 상태이며, 모든 페이지에서 부모 페이지의 객체에 접근하는 것이 허용되지 않습니다.

이 필터는, 열리는 자손 페이지의 URL에 적용됩니다.
예를 들어, 하위 페이지는 `asset://sub/` 이하에 위치시켜 `main`와 분리된 상태로 유지할 수 있습니다. 하위 페이지를 다음과 같이 허용할 수 있습니다

```json
{
  "browser": {
    "allowUnsafeJavaScriptParentAccess": [
      "asset://sub/**"  // 자식 페이지에서 부모 페이지를 참조할 수 있도록 허용합니다
    ]
  }
}
```

상위 페이지 (`asset://main/index.html`)

```javascript
// 자식 페이지에서 사용할 정보를 window에 저장하는 예
window.foobarText = "ABC";

// 자식 페이지(`asset://sub/index.html`) 열기
window.open("asset://sub/index.html", "sub-window");
```

자식 페이지(`asset://sub/index.html`)

```javascript
// 자식 페이지에서 부모 페이지의 정보에 접근할 수 있음
const parentFoobarText = window.opener.foobarText;
```

이 방법을 사용하면, 서로 다른 출처에서 온 정보도 간단하게 모체 페이지에서 자식 페이지로 전달될 수 있습니다.
이 설정은 `window.opener`에 의한 상위 페이지로의 링크가 허용되는지 여부만을 제어합니다. 상위 창의 조작 가능성이나 상하위 창의 라이프사이클은 변경되지 않습니다.
페이지 측면에서 `noopener` 또는 `noreferrer`를 지정한 경우, 이 허용 목록과 일치하더라도 `window.opener`은 잘려나갑니다.

그런데, 이 기능이 화이트리스트 형식으로 작동하는 이유는, 바로 그 위험성 때문입니다.
홈페이지의 오브젝트를 통해 muon 플러그인의 함수에 쉽게 접근할 수 있는 위험이 있습니다.

```javascript
// 상위 페이지에 muon 플러그인이 표시되어 있다면…
// 자식 페이지에서 부모 페이지를 통해 직접 호출할 수 있어요 (!!)
await window.opener.muon.fs.writeTextFile(
  ".BABEL", "BABELBABELBABEL", "utf8");
```

따라서, 이 기능을 사용할 때는 반드시 주의를 기울여야 합니다. 기본적으로는 이 기능을 사용하는 것을 권장하지 않습니다.

- 일반적인 웹 애플리케이션 개발에서는, `window.opener`을 이용한 참조 방식 대신, [로컬 저장소](https://developer.mozilla.org/en/docs/Web/API/Window/localStorage)을 사용하거나, 프레임워크의 [페이지 루팅 기능](https://reactrouter.com/)을 활용하여 정보를 전달하는 방식을 권장합니다.
- 또한, 소위 “모달 다이어그램식 윈도우 관리” 방식도 적절하지 않으며, 설계 시의 자유도도 낮습니다.
  데이터 처리의 복잡성뿐만 아니라, URL 기록의 관리나 비정상적인 페이지 이동을 방지하는 데에도 많은 노력이 필요합니다. 겉보기에는 간단한 해결 방법처럼 보이지만, 실제로는 여러 가지 다른 문제들을 야기합니다.
- 모달 화면 전환이 필요한 경우, 예를 들어 React MUI의 [모달 컴포넌트](https://mui.com/material-ui/react-modal/)을 사용하여, 애플리케이션 전체에서 [SPA](https://dev.to/seyedahmaddv/how-to-build-a-single-page-application-spa-with-react-285)를 사용하여 구현할 수 있습니다.
