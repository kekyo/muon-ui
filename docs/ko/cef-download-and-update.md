# CEF 다운로드 및 업데이트

CEF의 바이너리 세트 파일은 그 크기가 매우 큰 것으로 유명합니다.
또한, CEF에 취약점이 발견된 경우, CEF 바이너리는 업데이트됩니다. 그렇게 되면, muon 앱을 그대로 배포하는 경우, CEF 바이너리가 업데이트되면서 muon 앱 전체가 업데이트될 수 있습니다.

따라서 데스크톱 버전의 muon은, muon 앱의 파일 크기를 줄이고, CEF 바이너리의 업데이트 과정을 간소화하기 위해, muon 앱이 실행될 때 필요한 CEF 바이너리를 자동으로 다운로드하여 작동을 완료합니다.
데스크톱 애플리케이션에 [Node.js 서비스](services.md)을 정의하면, 각 서비스의 `package.json`에 있는 `engines.node`을 충족하는 Node.js 런타임도 함께 준비됩니다.
`muon build`과 `muon pack`는, 서비스의 코드와 실행 시 필요한 종속 패키지들, 그리고 필요한 Node.js 버전에 대한 정보를 포함합니다. 실행 파일은 런처가 생성합니다.

`npm run dev` 그 작업을 수행할 때, `muon-core`를 빌드할 때, 혹은 빌드된 결과물을 배포하여 최종 사용자가 muon 앱을 실행할 때, 필요한 CEF 바이너리가 로컬에 존재하지 않는 경우, CEF의 공식 배포 사이트에서 자동으로 다운로드됩니다.
이 과정에는 약간의 시간이 필요합니다. 다운로드된 CEF tarball은 로컬에 캐시되어 저장됩니다. 따라서 이후에는 그 캐시를 사용할 수 있습니다.
Node.js 런타임이 필요한 경우에도, 개발 중이나 배포 후에 런처를 실행할 때, Node.js의 공식 배포 사이트에서 해당 파일을 다운로드하여, 같은 muon 캐시를 재사용할 수 있습니다.
CEF와 Node.js가 모두 필요한 경우, 두 가지 모두 병렬로 준비됩니다. 진행 상황에 대한 알림은 순차적으로 전달되므로, 동시에 다운로드가 진행되는 동안에도 하나의 진행 상황을 안전하게 업데이트할 수 있습니다.

- 로컬 캐시는, Linux의 경우 `~/.cache/muon/` 디렉터리 내에, Windows의 경우 `$HOME\.cache\muon\` 디렉터리 내에 저장됩니다.
- `MUON_CACHE_DIR` 환경 변수를 지정하면, 캐시 디렉터리를 덮어쓸 수 있습니다.

캐시 디렉터리에는 카탈로그, 검증 정보, 다운로드된 아카이브들이 저장됩니다.

```text
~/.cache/muon/
├── cef-catalog.json
├── node-catalog.json
├── node-checksums
│   └── <version>
│       └── SHASUMS256.txt
└── artifacts
    ├── cef
    │   └── cef_binary_<version>_<target>_minimal.tar.bz2
    └── node
        └── <version>
            └── node-<version>-<target>.<archive-extension>
```

Node.js의 릴리스 정보에서는 공식적인 `https://nodejs.org/dist/index.json`을 사용합니다. 선택된 아카이브는 동일한 릴리스의 `SHASUMS256.txt`에 기재된 SHA-256 해시 값으로 확인됩니다.
Node.js 서비스를 사용할 경우, 해당 플랫폼에 맞는 공식 릴리스 버전을 선택해야 합니다. 그리고 각 서비스의 `engines.node`과 muon의 지원 범위를 모두 충족하는 제품을 선택해야 합니다.
어떤 서비스든, `engines.node`을 지정하지 않으면, 그 조건에 맞는 최신 LTS 버전을 사용하게 됩니다. 해당 LTS 버전이 없다면, 준비는 실패하게 됩니다.
어떤 서비스든 `engines.node`을 지정하고 있다면, 그 조건에 맞는 가장 최신 버전의 LTS를 우선적으로 선택합니다. 해당하는 LTS 버전이 없다면, 모든 버전 중에서 조건을 만족하는 가장 최신 버전을 선택합니다.

`muon build`의 출력 결과나 일반적인 설치용 runtime 환경에서는, 배포된 `dist-muon/<target>` 디렉터리는 읽기 전용의 원본 데이터로 처리됩니다.
엔드유저가 애플리케이션을 실행하면, `muon-launcher`은 실행 전에 전체 디스크 이미지를 사용자 상태 디렉터리 내의 `runtime/`에 스테이징합니다. 그곳에 CEF 바이너리와, 필요한 경우 Node.js 런타임도 함께 배포된 후에야 `muon-core`을 실행할 수 있습니다.
Node.js 런타임은 애플리케이션의 루트 디렉터리와는 별도로 `runtimes/node/`에 위치합니다. 그리고 그 내부에는 `LICENSE`와 `bin/node`만 존재합니다 (Windows에서는 `bin/node.exe`도 포함됩니다).
공식 아카이브에 포함된 npm이나 Corepack과 같은 파일들은 runtime에 배치되지 않습니다.
CEF 프로파일은 동일한 애플리케이션 상태 경로의 `profile/`에 위치합니다.

- Linux: `$XDG_STATE_HOME/<appId>/runtime/`과 `$XDG_STATE_HOME/<appId>/profile/`, 또는 `$HOME/.local/state/<appId>/runtime/`과 `$HOME/.local/state/<appId>/profile/`
- Windows: `%LOCALAPPDATA%\<appId>.<arch>\runtime\`과 `%LOCALAPPDATA%\<appId>.<arch>\profile\`. `<arch>`은 `amd64` 또는 `i686`입니다.

시작 시의 준비 과정에서는, 사용자 상태 디렉터리의 `muon-launcher.ini`에 따라 CEF 버전과 카탈로그를 업데이트할지 여부를 결정합니다.
이 파일의 CEF 버전 정책은 CEF 전용입니다. Node.js 버전은 포함된 런타임 요구사항에 따라 결정됩니다.
이에 대한 자세한 내용은 다른 장을 참조해 주세요.

`muon pack --type zip`과 `muon pack --type tgz`/`tar.gz`의 퍼블리싱된 파일들은 예외입니다.
`<packageName>/<target>`이 열렸을 때, 해당 디렉터리 아래에 있는 앱 라이언처를 실행하면, `muon-launcher`는 동일한 디렉터리에 CEF와 필요한 Node.js 런타임을 올바르게 설치합니다. 또한, `muon-core`도 그 디렉터리를 현재 디렉터리로 설정하여 실행됩니다.
휴대용 배포물의 경우, 빌드 과정에서 `browser.profilePath`이 `profile`에 고정됩니다. 따라서 CEF 프로파일은 배포될 위치 바로 아래의 `profile/`에 생성됩니다.
런타임과 프로파일링을 위해, 사용자 상태 디렉터리는 사용되지 않습니다.
하지만, 다운로드된 CEF 및 Node.js 아카이브의 캐시는 여전히 `MUON_CACHE_DIR` 또는 기본값인 `~/.cache/muon/` 디렉터리에 저장됩니다.

일반적인 Linux deb 패키지도, 위에서 언급된 일반적인 설치 프로그램과 마찬가지로, 동일한 사용자 상태 디렉터리인 ‘runtime’를 사용합니다.
`muon pack --type deb --linux-sandbox=setuid`에서 생성된 deb 패키지는 예외입니다. root 계정이 가지고 있는 권한을 가진 도구가 system runtime 환경에 CEF와 필요한 Node.js 런타임 환경을 준비해 줍니다.
system runtime의 설정에는 관리자 권한이 필요합니다. 하지만 그 대신, Linux에서 필요한 `cef-sandbox`가 완전히 활성화됩니다.

Muon 0.10.0부터 0.41.0까지의 버전으로 만든 setuid 방식의 deb 패키지를 배포했다면 수정된 `muon-runtime-helper`가 포함된 Muon으로 패키지를 다시 만들고 사용자에게 설치된 패키지를 업데이트하도록 안내하세요. CEF를 자동으로 업데이트해도 deb에 포함된 `muon-runtime-helper`는 업데이트되지 않습니다. 패키지를 업데이트한 뒤 처음 실행할 때는 Muon이 시스템 런타임을 다시 구성하므로 평소보다 시간이 더 걸릴 수 있습니다.
