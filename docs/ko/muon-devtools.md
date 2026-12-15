# muon DevTools

데스크톱에서는 다음 절차에 따라 muon DevTools를 열고 Chromium이나 Chrome에서처럼 디버깅과 성능 측정을 할 수 있습니다.
Android의 디버깅용 WebView를 검사하려면 ADB로 기기를 연결하고 Chrome에서 `chrome://inspect/`을 엽니다. [WebView 원격 디버깅](https://developer.chrome.com/docs/devtools/remote-debugging/webviews)

`vite dev` 명령어를 사용하여 Vite에서 프로그램을 실행할 경우, `F12` 키의 muon 버튼과 `Ctrl+F12` 키의 리사이클 버튼이 자동으로 활성화됩니다. 하지만 배포된 빌드 이후의 muon 앱은 기본적으로 muon DevTools를 열 수 없습니다.

`muon.json`에 다음과 같은 정의를 명시적으로 추가함으로써, 빌드된 muon 앱에서도 muon DevTools를 표시할 수 있습니다.

```json
{
  "browser": {
    "keybind": {
      "devtools": "f12"
    },
  }
}
```

이는 `F12` 키를 DevTools에서 표시하도록 지정한 예시입니다. 다른 키를 지정하거나, `shift+f12`와 같은 방식으로 여러 키를 조합하여 사용할 수도 있습니다.

DevTools는 다른 방법을 사용해도 표시될 수 있습니다.
CDP(Chrome DevTools Protocol)라는 원격 디버깅 기능을 사용하면, Chromium이나 Chrome을 이용하여 원격으로 DevTools를 실행할 수 있습니다.

하지만, 이 기능도 기본적으로는 비활성화되어 있습니다. 마찬가지로, `muon.json`에 다음과 같은 정의를 추가합니다

```json
{
  "cdp": {
    "enable": true
  },
}
```

이 구성으로 muon 앱을 실행한 후, Chromium이나 Chrome을 사용하여 `chrome://inspect/` 페이지를 표시합니다.

![chrome://inspect/](../../images/inspect.png)

여기서, “Remote Target”에 표시된 muon 인스턴스의 `inspect` 링크를 클릭하면, 그 muon과 CDP를 연결하여 원격으로 DevTools를 실행할 수 있습니다.

muon은 스스로 DevTools를 실행할 수 있기 때문에, 굳이 CDP를 사용해서 원격으로 DevTools를 실행할 필요는 거의 없습니다. 하지만 CDP를 사용할 수 있다면, 다른 디버거들도 사용할 수 있게 됩니다.

예를 들어, VS Code의 구성 파일인 `.vscode/launch.json`에 다음과 같은 정의를 추가하면, VS Code에서 디버깅 세션을 시작할 수 있습니다.

```json
{
  "version": "0.2.0",
  "configurations": [
    {
      "type": "chrome",
      "request": "attach",
      "name": "Attach to muon",
      "port": 9222,
      "webRoot": "${workspaceFolder}"
    }
  ]
}
```

`port`에는 `muon.json`의 `cdp.port`과 동일한 값을 지정합니다. 기본값은 `9222`입니다.
