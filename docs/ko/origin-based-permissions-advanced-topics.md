# 출처별 접근 권한

데스크톱 버전에서 클라우드 서비스에 접속할 수 있도록 하려면, `network.allow`에 여러 개의 URL 패턴을 지정해야 할 수도 있습니다.

예를 들어, `https://auth.example.com/**`이 특정 인증 제공자의 로그인 페이지를 나타내는 경우, 이를 `network.allow`와 함께 허용하려고 한다면, 인증 제공자의 로그인 페이지가 이 URL과는 다른 원본 요소를 참조하고 있다면, 그 URL들도 반드시 목록에 추가해야 합니다. 그렇지 않으면 접속이 실패하게 됩니다. 하지만, 외부의 콘텐츠에서 이러한 정보를 식별하는 것은 쉽지 않습니다.

이 문제를 해결하기 위해, 지정된 원본 서버가 신뢰할 수 있는지 여부를 나타내는 `network.authorizedOrigin` 목록을 사용할 수 있습니다.
여기에 지정된 서버가 원본 서버로 처리된 경우에만, `network.allow`에 지정된 URL이 아닌 URL도 접속이 가능합니다.

아래에 예시를 제시합니다

```json
{
  "network": {
    "allow": [
      "asset://main/**",
      "https://img.example.com/images/**"
    ],
    // 이 서버를 원본 서버로 설정할 경우, 외부 사이트에 대한 접근도 허용됩니다
    "authorizedOrigin": [
      { "scheme": "https", "domain": "accounts.google.com" },
      { "scheme": "https", "domain": "login.live.com" },
    ]
  }
}
```

- 이는 일종의 권한 이양입니다. 이 목록에 추가된 서버들을 무조건 신뢰해야 한다는 점에 주의해야 합니다.
  예를 들어, `authorizedOrigin`으로 지정된 외부 서버가 참조하는 다른 서버의 자산이 악의적인 제3자에 의해 해킹된다면, 그로 인해 문제가 발생할 수 있습니다.
- 또한, `plugin.pages`과 `plugin.mode`에 의한 필터링이 올바르게 설정되어 있는 것도 중요합니다.
  만약 여기에 허용된 원본 페이지라 할지라도, 그 페이지에 대한 네트워크 접근은 허용될 뿐입니다.
  만약 `plugin.pages`에서 필터링된다면, muon이라는 플러그인 브리지에 접근할 수 없게 됩니다.
  또한 `plugin.mode`의 기본값이 `"validate"`이므로 허용된 페이지에서도 번들러가 생성한 capability import 없이는 플러그인 함수를 호출할 수 없습니다.
  기본적으로, `plugin.pages`은 로컬 아티팩트만을 참조합니다(`asset://main/**`). 따라서 muon 플러그인 브리지는 외부 서버가 제공하는 페이지에는 노출되지 않습니다.
