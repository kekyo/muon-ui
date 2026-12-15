# CEF 바이너리 업데이트 세부 사항

이 정보는 CEF와 Node.js 런타임 관련 처리 과정에 대한 자세한 내용입니다. 하지만 문제가 발생했을 경우 분석을 위해 이 정보가 제공됩니다.
`muon-launcher.ini`는 수동으로 구성될 수 있다는 점에 주의해야 합니다.

## CEF 버전 정책

`muon-launcher.ini`의 `[cef]` 섹션에 있는 `versionPolicy`에는 다음과 같은 값이 지정됩니다

| 값 | 동작 |
| :------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------- |
| `tested` | muon-core를 빌드할 때 확인된 내포된 CEF 아티팩트를 사용합니다. 이는 기본값입니다. |
| `same-major-latest` | `cefReference.version`과 동일한 CEF major 버전의 stable/minimal 버전 중에서, CEF API 해시가 일치하는 최신 아티팩트를 사용합니다. 만약 그러한 아티팩트를 찾을 수 없다면 `tested`를 사용합니다. |
| `compat-latest` | stable/minimal 범위 내에서, CEF API 해시가 일치하는 가장 최신 버전의 아티팩트를 사용합니다. 만약 그러한 아티팩트가 발견되지 않으면 `tested`이 됩니다. |
| `exact` | `exactVersion`에 지정된 CEF 버전을 사용합니다. `tested`와 다른 버전의 경우, CEF API 해시가 일치해야 합니다. |

이러한 정책들과 `exactVersion`은 CEF 전용으로 작동하며, Node.js의 버전 선택에는 영향을 미치지 않습니다.

`muon.json`을 `muon embed-config`로 실행 파일에 포함시키려면, `launcher.defaultVersionPolicy`을 `muon-launcher`가 실행될 때에도 활성화시키려면, `muon-core`뿐만 아니라 최종적으로 실행될 `muon-launcher` 실행 파일도 함께 지정해 주세요.

```bash
muon embed-config \
  --runtime-path ./dist/runtime/linux-amd64 \
  --launcher-path ./myapp \
  --config ./muon.json
```

## 카탈로그, 버전 선택 및 캐시

CEF 카탈로그는 `cef-catalog.json`으로 저장되며, Node.js의 공식 릴리스 인덱스는 `node-catalog.json`로 저장됩니다. 이 두 값은 모두 muon 캐시 아래에 저장됩니다.
`[runtime]`의 `catalogRefreshIntervalSeconds`는, 각 시작 시에 적용될 카탈로그가 자동으로 업데이트되는 주기입니다.
기본값은 7일(`604800`)입니다. `0`을 지정하면, 간격에 따라 자동으로 값이 업데이트되지 않습니다.
업데이트가 실패하더라도, 기존의 카탈로그가 여전히 사용 가능하다면, 그 카탈로그를 대체용으로 사용할 수 있습니다.

CEF에서는 정책에 따라 공식적인 CEF 카탈로그에서 아티팩트를 선택합니다.
Node.js 서비스를 사용할 경우, 해당 플랫폼에 맞는 공식 릴리스 버전을 선택해야 합니다. 그리고 각 서비스의 `engines.node`과 muon의 지원 범위를 모두 충족하는 제품을 선택해야 합니다. [Node.js의 공식 릴리스 목록](https://nodejs.org/dist/index.json)
어떤 서비스든, `engines.node`을 지정하지 않으면, 그 조건에 맞는 최신 LTS 버전을 사용하게 됩니다. 해당 LTS 버전이 없다면, 준비는 실패하게 됩니다.
어떤 서비스든 `engines.node`을 지정하고 있다면, 그 조건에 맞는 가장 최신 버전의 LTS를 우선적으로 선택합니다. 해당하는 LTS 버전이 없다면, 모든 버전 중에서 조건을 만족하는 가장 최신 버전을 선택합니다.

현재 캐시 내의 자산 분포는 다음과 같습니다

```text
<cache>/
├── cef-catalog.json
├── node-catalog.json
├── node-checksums
│   └── <version>
│       └── SHASUMS256.txt
└── artifacts
    ├── cef
    │   └── <CEF archive>
    └── node
        └── <version>
            └── <Node.js archive>
```

CEF 아카이브는 외부의 CEF 카탈로그에서 제공하는 SHA1 해시 값과 파일 크기로 검증을 수행합니다.
Node.js 아카이브는 각 릴리스마다 공식적인 `SHASUMS256.txt`에서 해당 파일명에 해당하는 값을 하나만 선택하여, SHA-256 알고리즘으로 검증합니다.
플러그인이나 muon이 생성하는 자산 아카이브, 런처의 준비 상태를 확인하는 과정에서도 SHA-256 알고리즘이 사용됩니다.

CEF와 Node.js가 모두 필요한 경우, 각각에 해당하는 카탈로그와 아카이브 파일들을 병행하여 준비합니다.
병렬 처리에서 진행 표시 콜백을 호출하는 부분은 순차적으로 처리됩니다.
직렬화를 사용할 수 없는 경우에는 병렬 처리를 하지 않고, 순서대로 준비해야 합니다.

테스트나 미러 운용 시, `MUON_CEF_CATALOG_URL` 환경 변수를 사용하여 카탈로그 파일의 URL을 덮어쓸 수 있습니다. artifact의 URL은 카탈로그 URL과 동일한 디렉토리를 기준으로 해석됩니다.
Node.js에서는 `MUON_NODE_DIST_URL`을 사용하여 기본값인 `https://nodejs.org/dist`를 덮어쓸 수 있습니다. `index.json`, 각 버전의 `SHASUMS256.txt`에 대해서는, 아카이브는 이 URL을 기준으로 처리됩니다.

## 런처 상태 및 업데이트 요청

`muon-launcher.ini`는 다음의 4개 섹션으로 나뉩니다

```ini
[runtime]
catalogRefreshIntervalSeconds=604800

[cef]
versionPolicy=tested
lastCatalogUpdateUnix=0

[node]
lastCatalogUpdateUnix=0

[update]
requested=false
requestedAtUnix=0
```

`[cef]`과 `[node]`의 `lastCatalogUpdateUnix`은, 각각의 카탈로그가 실제로 교체된 경우에만 업데이트됩니다.
라운처 플러그인의 `triggerUpdate()`을 호출하면, 공유된 `[update]`에 `requested=true`이 저장됩니다. 그리고 다음 `muon-launcher`이 시작될 때, 해당 카탈로그가 업데이트됩니다.
Node.js 런타임이 필요하지 않는 애플리케이션의 경우, Node.js 카탈로그는 적용되지 않습니다.
업데이트 요구사항은, 적용 대상이 되는 모든 카탈로그가 해당 시작 시점에서 업데이트된 경우에만 `requested=false`으로 돌아갑니다.
기존 카탈로그로의 복귀는 성공적인 업데이트로 간주되지 않으므로, 그 경우에는 여전히 요청이 남아 있습니다.

## 런타임 게시 트랜잭션

실행 시에는, 배포용 파일인 dist와 CEF를 runtime 디렉토리에 배치해야 합니다. Node.js가 필요한 경우, 공식 아카이브에서 `runtimes/node/LICENSE`과 `runtimes/node/bin/node`만을 배포하면 됩니다 (Windows에서는 `node.exe`도 필요합니다).
npm, Corepack, 그리고 다른 Node.js 아카이브 내의 파일들은 설치하지 않습니다.
`muon-core`의 빌드 과정에서는 동일한 CEF preparer를 사용하여 `core/cef/.cef/`에 빌드에 필요한 CEF 트리를 배치합니다.

준비된 런타임에는 `.muon-runtime-ready.json`이 있으며, 배포자인 muon, CEF, Node.js 아카이브와 관련된 SHA-256 피어스캔 값을 저장하고 있습니다.
Node.js가 필요하지 않은 경우, Node.js의 fingerprint와 같은, 적용되지 않는 구성 요소들에는 64자리 길이의 `0`으로 구성된 sentinel을 사용합니다. 퍼블릭 배포물의 설치 준비 과정에서도, 배포하는 muon의 fingerprint에도 동일한 sentinel을 사용합니다.
지문이 일치하는 런타임은 재사용될 수 있습니다.

일반적인 스테이징 과정에서 runtime 내용을 업데이트할 경우, muon 파일, CEF, Node.js, `muon-launcher.ini`, 그리고 ready 마커를 모두 임시 디렉토리에 저장해야 합니다. 그 후, 해당 후보가 완성되면 runtime 디렉토리로 공개됩니다. fingerprint가 일치하는 경우, 기존의 runtime을 그대로 사용하고, 단지 런처 상태만을 atomic하게 교체합니다.
휴대용 배포물을 준비할 때는, 변경하기 전에 기존의 ‘ready marker’를 비활성화해야 합니다. 또한, CEF와 Node.js의 설정이 모두 성공적으로 저장된 후에야 새로운 ‘marker’를 공개할 수 있습니다.
따라서, 준비 중인 런타임이나 상태만이 먼저 나타나는 경우, 그런 경우는 “ready”로 처리되지 않습니다.
