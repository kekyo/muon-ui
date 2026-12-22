# Android 実機での開発起動、HMR、DevTools の利用計画

現状の実装を調べたところ、Android版でもCEF版にかなり近い開発体験を実現できると思います。特に、既存のAndroidランタイムにHTTPSページの読み込み機能があることと、実機テストで既にADB（Android Debug Bridge）経由のデバッグ接続を実現していることは、大きな利点です。

一方で、単純にViteのURLをAndroidで開くだけでは解決しない、Muon固有の課題もあります。

## 1. 目指す開発体験

デスクトップ版はCEF（Chromium Embedded Framework）を使い、Android版はWebViewを使います。Android版では、次のコマンドで開発用アプリのパッケージ（APK）を実機にインストールし、アプリを起動できるようにします。

```bash
npm run dev
```

`~/Projects/foobar` の開発用APKをPixel 6にインストール済みの場合、次のような表示を想定しています。

```text
  VITE v8.x  ready

  ➜  Local:   https://localhost:5173/

  muon
  ➜  Target:    Android
  ➜  Device:    Pixel 6 (Android 17, API 37)
  ➜  Package:   dev.muon.foobar.dev
  ➜  Deploy:    Already installed
  ➜  WebView:   Connected
  ➜  HMR:       Connected

  ➜  press d + enter to open DevTools
  ➜  press a + enter to restart the application
  ➜  press h + enter to show help
```

PCでソースコードを編集すると、ViteのHMR（Hot Module Replacement）が変更したモジュールを差し替え、Pixel上の画面が更新されます。PC側ではCDP（Chrome DevTools Protocol）を通じてWebViewに接続し、DevToolsを操作できます。

| 操作 | 現在のCEF版 | 提案するAndroid版 |
|---|---|---|
| `npm run dev` | CEFを起動 | APKを準備、インストール、起動 |
| React/TS/CSSの編集 | HMR | HMR |
| DevTools | F12 | PCのターミナルから起動 |
| アプリの再起動 | Ctrl+F12 | PCのターミナルから再起動 |
| ネイティブ設定変更 | リサイクル再起動 | 必要に応じてAPK再構築 |
| デバッガー接続 | CDP | ADB経由のCDP |
| 開発終了 | ウィンドウを閉じる | Ctrl+Cなど |

特に重視したいのは、2回目以降の開発起動で、毎回Gradleビルドを実行する必要がないことです。

## 2. CEFとAndroidの起動対象をどう選択するか

現在の [ui/common/vite.ts](../../../ui/common/vite.ts) には、以下の二つの処理があります。

- [`refreshPluginAccess()`](../../../ui/common/vite.ts#L509) が `build.targets` からバックエンドを決定する。
- [`configureServer()`](../../../ui/common/vite.ts#L728) がAndroid指定時に開発起動を中止する。

また、Androidとデスクトップのターゲットを混在させると、以下のエラーになります。

```text
Build Android and desktop Vite bundles separately.
```

ここは設計を見直す必要があります。

### 開発ターゲットを独立して指定できるようにする

既存の `dev` オプションを拡張するのが自然だと思います。

```ts
muon({
  dev: {
    target: 'android',
  },
  build: {
    targets: ['linux-amd64', 'windows-amd64', 'android'],
  },
})
```

以下は提案する選択規則です。

| 設定 | `npm run dev` の起動対象 |
|---|---|
| 指定なし | ホスト環境のCEF |
| `build.targets: ['android']` | Android |
| デスクトップのみ指定 | ホスト環境のCEF |
| デスクトップとAndroidを指定 | ホスト環境のCEF |
| `dev.target: 'android'` | Android |
| `dev.target: 'cef'` | ホスト環境のCEF |
| `open: false` または `--no-muon` | Viteのみ |

foobarは `build.targets: ['android']` を指定しているので、この案なら設定を変えずにAndroidで起動できます。

さらに、一時的な切り替えも可能にしたいです。既存の `--no-muon` と同じ引数処理を利用すれば、例えば以下のnpmスクリプトを定義できます。

```json
{
  "scripts": {
    "dev": "vite",
    "dev:android": "vite -- --muon-target=android",
    "dev:cef": "vite -- --muon-target=cef"
  }
}
```

```bash
npm run dev:android
npm run dev:cef
```

優先順位は、コマンドライン指定、`dev.target`、`build.targets` からの推定、既定値の順です。

端末の接続を検出して自動的にAndroidへ切り替える方式は、意図しないデプロイや、実行環境による挙動の変化があるので避けたいです。

なお、上記の混在指定を通常の `vite build` でも成立させるには、後述するバックエンド別のバンドル生成が必要になります。

## 3. HMRの実現方法

### ADB reverseを使用する

`adb reverse` で端末のポートからPCのポートへ転送します。WebViewはHTTPSでページを読み込み、暗号化したWebSocket（WSS）でHMRの通知を受け取ります。

```text
開発PC                               Pixel 6
┌────────────────────┐              ┌────────────────────┐
│ Vite dev server    │              │ Muon Android APK   │
│                    │              │                    │
│ HTTPS   :5173      │◀─────────────│ WebView            │
│ WSS     :5173      │  adb reverse │                    │
│                    │              │ Muon RPC / JNI     │
└────────────────────┘              └────────────────────┘
```

```bash
adb reverse tcp:5173 tcp:5173
```

Android側のWebViewから `localhost:5173` に接続すると、PC側のViteサーバーに到達します。

Android公式でもこの方法が案内されており、実機とエミュレーターの両方に利用できます。[Android公式のローカル開発サーバー接続方法](https://developer.android.com/develop/ui/views/layout/webapps/access-local-server)

利点は以下です。

- PCのLAN側にViteサーバーを公開する必要がない。
- PCのIPアドレスを調べる必要がない。
- USB接続でも動作する。
- Viteの通常のHMR機構を利用できる。
- React Fast Refreshもそのまま利用できる。
- Viteのproxy設定も利用できる。

ViteのHMRはWebSocketを使用します。通常構成ではページと同じポートを利用できるので、ADBの転送も1本で済みます。WebSocketのポートを個別指定した構成には追加対応が必要です。[ViteのWebSocket設定](https://vite.dev/config/server-options.html#server-ws)

### HTTPSの問題

起動ページをHTTPSに限定している点は、Muon固有の重要な課題です。現在のAndroid版では、次の実装でこの条件を確認しています。

- [ui/android/web.ts](../../../ui/android/web.ts)
- [MuonWebDeployment.java](../../../core/android/runtime/src/main/java/dev/muon/runtime/MuonWebDeployment.java)
- [MuonWebViewHost.java](../../../core/android/runtime/src/main/java/dev/muon/runtime/MuonWebViewHost.java)

さらに、起動ページのオリジン（スキーム、ホスト、ポートの組み合わせ）を基準に、ネイティブAPIの公開範囲を決定しています。[MuonのRPCでの呼び出し元の確認](../../../core/android/runtime/src/main/java/dev/muon/runtime/MuonRpcBridge.java#L108)・[AndroidのJavaScriptブリッジ](https://developer.android.com/develop/ui/views/layout/webapps/native-api-access-jsbridge)

実現方法には二つの候補があります。

| 方式 | 利点 | 課題 |
|---|---|---|
| 開発時だけHTTPのlocalhostを許可 | 実装が比較的簡単 | WebViewとRPCの信頼条件に特例が増える |
| Muonが開発用HTTPS環境を自動構築 | 現行の信頼モデルを維持できる | 証明書の生成と管理が必要 |

後者を推します。既に `android.web.certificateAuthority` で認証局（CA）の証明書を組み込み、信頼する範囲を起動先ホストに限定できます。この機能を使う構成案です。[Muonの証明書設定](../../../ui/android/templates/service-network-security.xml.fc)・[Androidのネットワークセキュリティ設定](https://developer.android.com/privacy-and-security/security-config)

- Muonが開発用CAとlocalhost用のサーバー証明書を生成する。
- ViteのHTTPS設定に適用する。
- 開発用APKに公開CA証明書を組み込む。
- 秘密鍵はPC側だけで管理する。
- 開発用証明書を通常のビルドや配布物に含めない。

この構成なら、端末全体にCA証明書をインストールする必要もありません。

既存の [`server.https` 設定](https://vite.dev/config/server-options.html#server-https)がある場合の扱いや、証明書更新、PC側のブラウザからもアクセスする場合の信頼設定は、検討が必要です。

## 4. HMRのトラッキング対象

ここは二つに分けて考える必要があります。

### 同じバックエンドで複数の端末を動かす場合

例えばPixel 6とAndroidエミュレーターを同時に起動する場合です。

```text
                    ┌── Pixel 6
Vite dev server ────┤
                    └── Android Emulator
```

同じAndroid用のWebアプリを実行する構成なら、ViteのHMRをそのまま利用できます。

変更通知は接続中の各クライアントへ送られます。Reactの状態は端末ごとに独立して保持されます。

これは将来的に対応する価値が高いと思います。

### CEFとAndroidを同時に動かす場合

現在の [ui/common/capability.ts](../../../ui/common/capability.ts) は、バックエンドに応じて異なる仮想モジュール（virtual module）を生成します。例えば、アプリから次のように関数を読み込みます。

```ts
import { getRuntimeInfo } from 'muon:environments'
```

この記述が同じでも、利用可能な関数や内部の呼び出し方法はバックエンドによって異なります。

さらに、以下の違いがあります。

- Android専用APIとCEF専用API
- プラグインの関数カタログ
- ネイティブプラグインのバイナリー
- 生成されるアクセス権限情報
- サービスの実行環境

したがって、Viteがモジュール間の依存関係を管理するモジュールグラフをそのまま共有すると、正しく処理できないケースがあります。

私なら、当初は1回の `npm run dev` につき1バックエンドとします。

同時起動については、次の構成を目指します。

```text
                 ソースコード
                      │
              ┌───────┴───────┐
              ▼               ▼
         Vite (CEF)      Vite (Android)
           :5173             :5174
              │               │
              ▼               ▼
             CEF            Pixel 6
```

それぞれ独立したモジュールグラフ、HMR接続、プラグイン設定を持たせます。

将来的には `dev.targets: ['cef', 'android']` のような指定で、両方を一括起動することも考えられます。

アプリ側で実行環境を判別する方法については、既に `getRuntimeInfo()` の [`backend`](../../../ui/muon.d.ts#L2280) が `"cef"` と `"android-webview"` を区別できる設計になっています。ビルド時の条件分岐が必要なら、別途バックエンドを表す定数を提供する価値もあります。

## 5. APKの再構築をどこまで省略できるか

個人的には、ここが今回の設計で最も重要な部分だと考えています。

現行の [ui/android/build.ts](../../../ui/android/build.ts) は、ビルドのたびに生成済みGradleプロジェクトを削除して作り直します。

開発時にこの処理を毎回実行すると、CEF版との起動時間の差が大きくなります。

そこで、開発用APKをキャッシュします。

```text
.muon/
  development/
    android/
      project/
      apk/
      metadata.json
```

最初の起動時に開発用APKを生成し、それ以降はネイティブ側の構成に変更があった場合だけ再構築します。

| 変更内容 | 必要な処理 |
|---|---|
| React、TypeScript、CSS | HMR |
| HTML | ページ再読み込み |
| 通常の画像アセット | Viteによる更新 |
| `muon.json` のconfig値 | 開発設定の更新と必要に応じた再起動 |
| プラグインのアクセス権限 | 権限情報の再生成と再起動 |
| Android Manifestの権限 | APK再構築 |
| ネイティブプラグインの変更 | APK再構築 |
| JAR・AARの変更 | APK再構築 |
| QuickJSサービスの変更 | 現行構造ではAPK再構築 |
| Muonランタイムの変更 | APK再構築 |

また、インストール済みAPKが同一であれば、`adb install` 自体も省略できます。

### Capability IDの問題

プラグインの関数を呼び出せるimport元を制限するvalidateモードでは、[capability.ts](../../../ui/common/capability.ts#L1515) で権限の定義ごとにランダムな識別子（Capability ID）を生成しています。

このIDは以下の両方に必要です。

- Viteが生成するvirtual module
- APKに格納されるネイティブ側の許可情報

つまり、Viteを再起動するたびに新しいIDを生成すると、以前インストールしたAPKと一致しなくなります。

これについては、次の方式が考えられます。

1. 開発用APKと対応するCapability IDをキャッシュし、権限定義が変わらない限り再利用する。
2. 開発用APKに、起動時に開発設定を安全に受け取る機能を持たせる。

初期実装としては1が適切だと思います。2は柔軟ですが、外部からネイティブAPIの権限設定を書き換えられる経路を作ることになるため、慎重な設計が必要です。

Viteのポート番号も同様に、可能な限り端末側で安定させたいです。ポート番号が変わるとオリジンも変わるため、Local Storageなどの開発中の状態にも影響します。ADB reverseなら、端末側とPC側で異なるポートを対応付けられます。

## 6. DevToolsへのアクセス

Android版でF12に相当する操作は、PCのターミナルに持たせるのが使いやすいと思います。

Viteの公開API [`bindCLIShortcuts()`](https://vite.dev/guide/api-javascript.html#createserver) で、既存の操作にショートカットを追加する案です。

| キー＋Enter | 操作 |
|---|---|
| `d` | 対象WebViewのDevToolsをPCで開く |
| `a` | Androidアプリを再起動 |
| `l` | 対象アプリのlogcat表示を切り替える |
| `i` | APKを再構築して再インストール |
| `r` | Viteの既存の再起動操作 |
| `h` | ヘルプ |
| `q` | 開発終了 |

### DevToolsを直接開けるか

[ui/android-test/settings-e2e.test.ts](../../../ui/android-test/settings-e2e.test.ts#L51) などの実機テストでは、以下を実装済みです。

1. 対象アプリのプロセスID（PID）を取得する。
2. WebViewのデバッグ用ソケットを特定する。
3. `adb forward` でPC側の空きポートへ転送する。
4. CDPを使用してPlaywright MCPから接続する。

これを開発用にも利用できます。

```text
PCのChrome DevTools
        │
        │ CDP
        ▼
localhost:動的ポート
        │
        │ adb forward
        ▼
Pixel 6のWebView
```

CDPのターゲット情報からDevToolsのフロントエンドURLを取得し、PC側で開く方法を検討できます。直接起動の可否はWebViewとChromeの組み合わせで実機検証が必要です。

フォールバックとして、公式の `chrome://inspect/#devices` から対象を開く方法も提供できます。[Chrome公式のWebViewデバッグ方法](https://developer.chrome.com/docs/devtools/remote-debugging/webviews)

また、以下のような情報を表示しておけば、VS CodeやPlaywrightからの接続にも利用できます。

```text
➜  CDP: http://127.0.0.1:39127
```

なお、foobarの `vite.config.ts` にある `devtools` はVite側の開発ツール設定です。WebViewのChromium DevToolsとは別に扱う必要があります。

### CEF内蔵DevToolsでの接続検証

Linux版のMuon（CEF 147.0.14）で、PCにインストールしたChromeやChromiumを起動せずにAndroidのWebViewを操作できました。検証にはCEF内蔵のDevToolsと、PC上でCDPのメッセージを中継するNode.jsのプログラムを使いました。現在は[`d` キー](../../../ui/android/development-debugger.ts)で既定のCEF内蔵DevToolsを開けます。

| 検証対象 | ADBの転送先への直接接続 | PC上で中継した場合 |
|---|---|---|
| Pixel 6（Android 17、WebView 159） | HTTP 403 | ElementsでDOMを確認し、Consoleからページの表示を変更 |
| エミュレーター（Android 16、WebView 133） | HTTP 403 | 同じ操作に加え、NetworkでWebViewからのリクエストとHTTP 200の応答を確認 |

Muonの `browser.startPage` に[内蔵DevToolsのURL](https://chromium.googlesource.com/devtools/devtools-frontend/+/c9853f7b87633c59a57ae8152be2dee3ae50b7eb/front_end/core/host/InspectorFrontendHostStub.ts#497)を指定しました。`devtools_app.html` と `inspector.html` の両方が開き、後者ではWebViewの画面も表示されました。

```text
devtools://devtools/bundled/inspector.html?ws=127.0.0.1:<中継ポート>/cdp/<セッションID>
```

`ws` に `adb forward` の転送先を直接指定すると、WebViewは[接続元の検査](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/content/browser/devtools/devtools_http_handler.cc#920)で `devtools://devtools` からの接続を拒否しました。

検証用の中継プログラムは `127.0.0.1` で待ち受け、接続元が `devtools://devtools` で、ホストとセッションごとに生成したパスが一致する場合だけ接続を受け付けます。中継先は `/json/list` から選んだ開発中のページ1件です。

WebView 133では `Network.emulateNetworkConditionsByRule` などのCDPコマンドが未対応でした。通信の記録は確認できましたが、通信速度の制限は未検証です。

### Android実機側の操作

将来的には、実機側にも開発用メニューがあると便利です。

例えば、3本指の長押しで以下を表示します。

- Reload
- Restart application
- Open DevTools on PC
- Show development connection status

ただし、アプリ自身のジェスチャーと競合する可能性があるので、これはオプション機能にして、最初はPC側の操作だけでも十分だと思います。

## 7. その他の日常利用で問題になる点

### インストール済みアプリとの共存

開発用APKには専用のapplicationIdを割り当てることを推奨します。

| 種類 | applicationId |
|---|---|
| 通常のfoobar | `dev.muon.foobar` |
| 開発用foobar | `dev.muon.foobar.dev` |

これで、今回Pixelにインストールしたアプリを残したまま開発できます。

署名の衝突や、開発中のデータによる通常版への影響も避けられます。一方、OAuthや外部サービスがapplicationIdに依存するケースがあるので、上書き指定も必要でしょう。

### 端末の選択

- 接続端末が1台なら自動選択。
- 複数台なら対話的に選択。
- `ANDROID_SERIAL` または明示指定があれば優先。
- 未承認なら端末側のUSBデバッグ許可を案内。
- `no permissions` ならudev設定を案内。

今回のPixel 6では、Ubuntu側にudevルールがなく、`adb devices` で `no permissions` と表示されました。`android-sdk-platform-tools-common` のインストールとUSBの再接続で解消しました。[Android公式のUbuntuの設定手順](https://developer.android.com/studio/run/device?hl=ja)

また、このPCでは `adb` がPATHに存在しません。

既存の [`prepareAndroid()`](../../../ui/android/toolchain.ts) がSDKの配置先を解決しているので、その結果から `platform-tools/adb` を参照するのがよいでしょう。

### 切断と再接続

Androidでは以下が頻繁に発生します。

- USBケーブルを抜く。
- 画面をロックする。
- ホーム画面に戻る。
- Androidがアプリのプロセスを停止する。
- 画面回転でActivityが再生成される。

CEF版の `exitWithServer` と同じ終了条件をそのまま適用すると、開発サーバーが意図せず終了する可能性があります。

AndroidではVite側を開発セッションの主体とし、端末の切断やアプリ終了後も待機を続けるのが自然です。

再接続時にはADB reverseを復元し、必要ならアプリを再起動します。DevToolsについてもPID変更時に転送先を更新します。

### エラーの表示

実機側に白い画面が出るだけでは、開発体験が悪くなります。

少なくとも以下の情報をPC側のターミナルでも確認できるようにしたいです。

- WebViewのロード失敗
- HTTPS証明書エラー
- JavaScriptのエラーとconsole出力
- Muon RPCの初期化失敗
- Java例外、JNIやネイティブ側のクラッシュ
- HMRの接続状態

HMRについては、WebSocketが接続できたことに加えて、実際に変更を受信したことまで診断できると便利です。

## 8. 実装段階と完了条件

以下のような順序が適切だと考えます。

| 段階 | 成果物・完了条件 |
|---|---|
| 1 | `npm run dev` でAndroid端末を選択し、開発用APKをインストールして起動できる |
| 2 | HTTPSとADB reverseを利用し、実機でViteのページが動作する。Muon APIも呼び出せる |
| 3 | Reactの状態を維持したままHMRできる。validateモードも動作する |
| 4 | APKを再利用し、Web側だけの変更ではGradleもインストールも実行されない |
| 5 | ターミナルからDevTools、再起動、ログ表示を操作できる |
| 6 | 切断・再接続、プロセス再生成、設定変更、サービス更新を適切に扱える |
| 7 | CEFとAndroidの同時開発や複数端末に対応する |

今回のfoobarは、初期の実機検証に適した例です。Pixel 6でカウンターを5まで進め、PCで `Get started with muon` の文字列を編集します。カウンターが5のまま見出しだけが更新されれば、React Fast Refreshが機能していると判断できます。

別途、Muon APIを使用するアプリで権限情報の整合性も検証する必要があります。

---

今回の調査で、特に設計上の重要度が高いと感じたのは次の3点です。

1. `dev.target` を導入し、開発起動対象と配布ビルド対象を分離する。
2. 開発用APKを再利用可能にし、Capability IDと信頼するオリジンの整合性を維持する。
3. PC側のViteを開発セッションの主体とし、実機とデバッガーのライフサイクルを管理する。

この3点を最初に整理しておけば、CEF版に近い操作性を維持しながら、Android特有の事情にも対応できると思います。

この計画は `develop` の `dc438cc` 時点での検討と提案です。
