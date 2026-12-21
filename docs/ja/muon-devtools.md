# muon DevTools

## Android

[ViteでAndroidアプリを開発](android.md#実機やエミュレーターで開発する)しているときは、PCのターミナルで次のキーを押し、Enterで実行します。

| キー | 操作 |
| --- | --- |
| `d` | PCでWebViewのDevToolsを開く |
| `f` | PCで[アプリのファイルを参照・転送する](android.md#アプリのファイルを転送する) |
| `a` | インストール済みのアプリを再起動する |
| `l` | 対象アプリの詳細なlogcat出力を切り替える |
| `i` | 開発用APKを作り直して再インストールする |
| `r` | Viteを再起動する |
| `h` | キー操作の一覧を表示する |
| `q` | 開発を終了する |

通常表示でもアプリのコンソール出力や読み込みエラーを確認できます。複数の端末を選択しているときは、各端末に同じ操作を実行します。

「Android Files」の「Stop」で停止した端末では、`i` で作り直したAPKのインストールを「Start」または `a` で再開するまで保留します。
Viteの終了後もファイルを操作するには、別のターミナルで `npx muon files --target android` を実行してください。

### DevToolsを開く

`d` を実行すると、既定ではCEF（Chromium Embedded Framework）内蔵のDevToolsが開きます。ChromeやChromiumを別途インストールする必要はありません。
初回はCEFの準備に時間がかかることがあります。

左側はエミュレーターのWebViewです。画面の「Verified emulator」に対応する `<p>` 要素を右上の「Elements」で確認できます。
右下の「Console」には、アプリが出力した `Android Inspector ready` というログが表示されています。

![CEF内蔵のDevToolsでAndroidのWebViewとElements、Consoleを並べた画面](../../images/android-devtools-cef.png)

複数の端末を選んだ場合は、端末ごとにウィンドウが開きます。アプリを再起動するとウィンドウが閉じるので、もう一度 `d` を実行してください。

### 外部ブラウザーを使う

CEFとWebViewのバージョンの違いで一部の機能が使えないときは、`vite.config.ts` で `dev.android.devtools` を `"external"` に設定してください。
次に `d` を実行すると、WebViewが指定したバージョンのDevToolsが外部ブラウザーで開きます。

```ts
muon({
  dev: {
    target: "android",
    android: { devtools: "external" },
  },
})
```

起動するブラウザーは環境変数 `BROWSER` で指定します。既定の実行ファイルは `google-chrome` です。
Chromeで[このPCへのアクセス許可](https://developer.chrome.com/release-notes/147?hl=ja)を求められたら、要求元が `chrome-devtools-frontend.appspot.com` であることを確認して「許可する」を選びます。

外部ブラウザーのDevToolsで同じWebViewに接続した例です。右側の「Elements」で要素を選ぶと、その下の「Styles」で適用されているスタイルを確認できます。

![外部ブラウザーのDevToolsでAndroidのWebViewと選択した要素のスタイルを表示した画面](../../images/android-devtools-external.png)

内蔵のDevToolsに戻すには、`dev.android.devtools` を `"cef"` に設定するか、この設定を削除します。起動に失敗しても自動では切り替わりません。

### ほかのツールから接続する

Chromeの `chrome://inspect/#devices` から対象のWebViewを選ぶこともできます。[WebViewのリモートデバッグ](https://developer.chrome.com/docs/devtools/remote-debugging/webviews)
Chrome DevTools Protocol（CDP）に対応したツールからは、ターミナルの `muon CDP` に表示されたURLで接続できます。アプリを再起動したときは新しいURLを使ってください。
`enableDebugger: false` にすると、muonはCDPのポートを転送せず、`d` も無効になります。

## デスクトップ

デスクトップ版では、以下の手順でmuon DevToolsを開き、ChromiumやChromeと同様にデバッグやパフォーマンス測定ができます。

`vite dev` でViteから起動した場合は、`F12` のmuon DevToolsキーバインドと `Ctrl+F12` のリサイクルキーバインドが自動的に有効化されますが、
配布ビルド後のmuonアプリは、既定ではmuon DevToolsを開くことは出来ません。

`muon.json` に明示的に以下の定義を加えることで、ビルド後のmuonアプリでもmuon DevToolsを表示させることが出来ます:

```json
{
  "browser": {
    "keybind": {
      "devtools": "f12"
    },
  }
}
```

これは、`F12` キーをDevTools表示に割り当てた例です。他のキーを指定することや、`shift+f12` のように組み合わせることも出来ます。

DevToolsは他の方法でも表示出来ます。
CDP (Chrome DevTools Protocol)というリモートデバック機能を使用すれば、ChromiumやChromeを使用して、リモートでDevToolsを表示出来ます。

但し、この機能も既定では無効化されています。同じく`muon.json`に以下の定義を加えます:

```json
{
  "cdp": {
    "enable": true
  },
}
```

この構成でmuonアプリを起動した後、ChromiumまたはChromeで、 `chrome://inspect/` ページを表示させます。

![chrome://inspect/](../../images/inspect.png)

ここで、"Remote Target" に表示されたmuonのインスタンスの `inspect` リンクをクリックすれば、そのmuonとCDPで接続してリモートDevToolsを表示出来ます。

muonは自力でDevToolsを表示できるので、わざわざCDPを使ってリモートDevToolsを表示させる必要性は薄いのですが、
CDPが使用できると他のデバッガも使用できるようになります。

例えば、vscodeの構成ファイルである `.vscode/launch.json` に以下の定義を加えることで、vscodeでデバッグセッションを開始出来ます:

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

`port` には、`muon.json` の `cdp.port` と同じ値を指定します。既定値は `9222` です。
