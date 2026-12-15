# 외부 네트워크 접근

데스크톱 버전의 경우 (Linux・Windows)에는 웹 페이지의 통신 대상을 다음과 같은 화이트리스트를 통해 제한합니다.
안드로이드 버전에서는, WebView의 통신 과정에서 안드로이드의 권한과 네트워크 보안 설정이 적용됩니다. [Android 버전의 제약 사항](./limitation.md#android-webview-백엔드)

`muon.json`에 아래와 같은 허용 목록을 추가하면, 외부 네트워크에 접속할 수 있게 됩니다.

```json
{
  "network": {
    "allow": [
      "asset://main/**"
    ]
  },
}
```

`network.allow`에 URL 목록을 추가하면, 해당 URL에 접속할 수 있게 됩니다.
생략된 경우의 기본값은 `["asset://**", "data:image/**"]`입니다. 이 값을 사용하면 모든 로컬 아티팩트와 인라인 이미지 데이터에 접근할 수 있습니다.
`network.allow`가 지정된 경우, 기본 리스트에 추가하는 것이 아니라 대신 그 내용을 교체하는 것입니다.

예를 들어, 의도적으로 빈 리스트(`network.allow: []`)로 설정하면, 로컬 아티팩트를 포함하는 모든 네트워크 액세스가 무효화되어, 아무것도 표시되지 않게 됩니다.
하지만 실제로 공간을 만들어보면, `npm run dev`에서 Vite 서버와 muon을 실행해도 정상적으로 표시될 것입니다.
이는, `npm run dev`을 수행할 때, 이 `network.allow` 목록에 Vite 서버의 URL이 일시적으로 추가된다는 것을 의미합니다.
빈 리스트 상태에서 빌드를 실행하면, 유효하지 않은 muon 앱이 생성될 수 있습니다. 따라서 이 점에 주의하시기 바랍니다.

- 참고: `data:...`과 같은 인라인 데이터의 URL도 `network.allow`의 대상에 해당합니다.
  기본값으로 허용되는 것은 `data:image/**`에 해당하는 이미지 데이터뿐입니다. `network.allow`를 명시적으로 설정한 후에도 여전히 인라인 이미지가 필요한 경우, 이 패턴을 설정 목록에 포함해 주세요.

만약 당신이 구현한 페이지에서 외부 서버를 참조하는 경우, 예를 들어 `<img>` 태그로 표시된 이미지 데이터만이 외부의 `https://img.example.com/images/...`를 참조하는 경우에는

```json
{
  "network": {
    "allow": [
      "asset://main/**",
      "https://img.example.com/images/**"
    ]
  },
}
```

이와 같이, 유효한 URL을 추가해두면 됩니다. 이렇게 하면 로컬 아티팩트와 외부 서버만을 참조할 수 있습니다.

- 이미지뿐만 아니라, 모든 네트워크 접근 방식(예: CSS 파일에 대한 접근, `iframe` 태그나 `fetch` API를 사용한 접근, WebSocket 등)도 포함되므로, 필요한 모든 URL을 추가해야 합니다.
- 이 URL에서는 가상의 glob 형식을 사용할 수 있습니다. `*`은 `:`, `/`, `?`, `#`와 같은 구분자들을 넘어가지 않습니다. 하지만 `**`은 그 이후의 모든 문자와 일치합니다.

## 로컬 네트워크 접근

Chromium은 loopback 또는 로컬 네트워크로의 요청에 대해 Local Network Access 권한을 요청합니다.
`network.allow`에 목적지 URL을 추가한 후, 요청의 원본 주소를 `network.localAccess`로 지정해 주세요.

```json
{
  "network": {
    "allow": [
      "asset://main/**",
      "http://localhost:5171/**"
    ],
    "localAccess": {
      "loopbackOrigins": [
        { "scheme": "asset", "domain": "main" }
      ],
      "localNetworkOrigins": []
    }
  }
}
```

`loopbackOrigins`은 localhost나 loopback 주소를 대상으로 합니다. `localNetworkOrigins`는 LAN상의 호스트들을 대상으로 합니다.
둘 다, 페이지의 원본 내용을 완전히 일치시켜야 하며, 와일드카드를 사용할 수는 없습니다.
지정되지 않은 권한 요청은 명시적으로 거부됩니다.

`network.localAccess.allowInsecureLocalhost`은, 이러한 권한들이나 `network.allow`과는 별개의 설정입니다.
localhost에서 유효하지 않은 HTTPS 인증서에 대해서만 처리 방법을 변경합니다.
