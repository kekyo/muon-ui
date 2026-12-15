# CEF 버전과 CEF API 버전

CEF에는 네이티브 API의 버전 체계가 존재합니다. 일반적으로, 이러한 버전 체계는 “버전 창”을 통해 유지되며, CEF의 여러 버전들 간의 호환성도 보장됩니다.

아래는 개념도입니다. 데스크톱 버전의 muon은, 출시될 때마다 고정된 CEF API 버전을 사용합니다.
그리고, 해당 CEF API 버전을 지원하는 여러 개의 CEF 바이너리들이 존재합니다. 이러한 바이너리들의 목록이 바로 버전 창에 표시됩니다.

```mermaid
flowchart LR
  subgraph muon_versions["muon 패키지"]
    muon_a["muon A<br/>CEF API 13301"]
    muon_b["muon B<br/>CEF API 13301"]
    muon_c["muon C<br/>CEF API 13600"]
  end

  subgraph cef_versions["CEF 바이너리"]
    cef_133["CEF 133.x<br/>supports API 13301"]
    cef_134["CEF 134.x<br/>supports API 13301"]
    cef_135["CEF 135.x<br/>supports API 13301"]
    cef_136["CEF 136.x<br/>supports API 13600"]
    cef_137["CEF 137.x<br/>supports API 13600"]
  end

  muon_a --> cef_133
  muon_a --> cef_134
  muon_a --> cef_135
  muon_b --> cef_133
  muon_b --> cef_134
  muon_b --> cef_135
  muon_c --> cef_136
  muon_c --> cef_137
```

muon-core와 시작 도구에는, muon-core의 빌드 정보와, muon 바이너리가 참조하는 CEF 버전 정보가 포함되어 있습니다.
`tested`을 제외한 다른 정책의 경우, 이 `cefReference`와 카탈로그 파일, 그리고 후보 아카이브 내의 `include/cef_api_versions.h`에 포함된 API 해시를 통해, 사용 가능한 CEF 버전을 결정합니다.
실행 중에 로드된 CEF의 정보는 `muon.environments.getRuntimeInfo()`의 `cefRuntime`에서 확인할 수 있습니다.

- 참고: CEF API의 버전은 ABI 호환성을 목표로 설계되었지만, CEF 기능의 동작 호환성은 반드시 유지되지 않을 수도 있습니다.
  즉, API 해시가 일치한다고 하더라도, CEF의 브라우저 기능 측면에서는 차이가 발생할 수도 있습니다.
  CEF API의 버전 관련 세부 정보는, CEF 공식 문서의 [API Versioning](https://chromiumembedded.github.io/cef/api_versioning.html)을 참조해 주세요.

`compat-latest`과 `same-major-latest`는 ABI 호환성을 확인합니다. 하지만 Chromium/CEF의 브라우저 기능에 있어서는 그런 차이가 발생하지 않도록 보장하지 않습니다. 따라서 애플리케이션 측에서 해당 CEF 버전을 검증한 후에야 배포해야 합니다.
