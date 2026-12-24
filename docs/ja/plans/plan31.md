# macOSのCEF版とiOSのWKWebView版の実装計画

目標は、アプリ開発者が既存のViteプロジェクトに `muon-ui` をインストールし、設定を加えるだけでmacOSとiOSのアプリを作れることです。Linux・Windows・Androidと同じnpmパッケージ、Viteプラグイン、`muon` コマンドを使います。アプリ開発者がmuon本体をソースからビルドしたり、Xcodeプロジェクトを作成・保守したりする手順は設けません。

画面の表示にはmacOSでChromium Embedded Framework（CEF）、iOSでAppleのWebView（`WKWebView`）を使います。この方針と、必要ならXcodeを前提にしてよい点は合意済みです。以下のコマンド、設定名、対応OSの下限、配布形式、実装順は提案です。

2026年12月21日の調査時点（`b11289c0`）から12月24日の `develop`（`1cb684e4`）までの68コミット、181ファイルの変更を踏まえて見直しました。Apple向けのmuonアプリは未実装です。依存ライブラリの検証結果と、muonを組み合わせて今後確かめる項目を分けて記載します。

手元にMacを用意するまではUbuntu 24.04で開発を進め、Apple向けのビルドと実行にはGitHub ActionsのmacOSランナーを使います。第1～8段階の目標は、同じnpmパッケージからmacOSとiOS Simulatorのサンプルを起動できることです。手元のMacとiPhoneでの確認、配布用の署名と最終検証は第9・10段階にまとめます。

## 1. アプリの作成から配布まで

### 導入と開発

[既存の導入手順](../getting-started.md)をそのまま使います。例えばReactとViteのプロジェクトでは、次のコマンドでパッケージを追加します。

```bash
npm install -D muon-ui
```

`vite.config.ts` で既存のプラグインに `muon()` を加えます。

```ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import muon from 'muon-ui/vite'

export default defineConfig({
  plugins: [react(), muon()],
})
```

Macで `npm run dev` を実行すると、マシンのCPUに合うCEF版を起動します。iOS向けの指定は[Androidの起動方法](../android.md)と同じ形式です。初回はMac上でiOSアプリを動かすSimulatorか実機を選び、次回から同じ端末を使えるようにします。

| 操作の提案 | 期待する結果 |
| --- | --- |
| `npx muon prepare --target macos-arm64` | Mac用のツールを確認し、対象CPUのCEFを取得・検証してキャッシュする |
| `npx muon prepare --target ios` | Xcode、SDK、Simulatorのランタイム、同梱したiOS用部品を確認する |
| `npm run dev` | MacでCEFのウィンドウを開き、Viteの変更を反映する |
| `npm run dev -- -- --muon-target=ios` | iOSアプリをビルドしてインストールし、Viteの開発サーバーに接続する |
| `npx muon build --target macos-arm64` | Apple Silicon用の `.app` を作る。Intel用は `macos-amd64` を指定する |
| `npx muon build --target ios` | 既定ではSimulator用の `.app` を作る。実機を選んだ場合は開発署名を付ける |
| `npx muon pack --target macos --type dmg` | 対象CPUの `.app` を収めたディスクイメージを作る |
| `npx muon pack --target ios --type ipa` | 実機向けにアーカイブを作り、指定した配布方法に従ってIPAを書き出す |
| `npx muon build --all` / `npx muon pack --all` | その環境で作れる対象と形式を処理し、除外した理由を表示する |
| `npx muon files --target ios` | 開発中のアプリから取得できるファイルを表示する |

`prepare` は環境を事前に確認したい場合に使います。通常は `dev`、`build`、`pack` が必要な準備を行います。`macos` はパッケージ作成時にOSを選ぶ略記案です。CPUを指定した場合はそのCPU向けに作り、省略時はホストのCPUを既定とします。複数のCPUのコードを収めるUniversalアプリは別途検討します。

### アプリの識別子と署名

アプリ名、バージョン、アイコンの元画像とWebアセットには既存の設定を使います。Apple向けに追加する `muon.json` の例を示します。`15.0` はiOSの最低対応バージョンの候補です。署名者とチームの値は例です。

```json
{
  "macos": {
    "bundleId": "com.example.notes",
    "signing": {
      "identity": "Developer ID Application: Example Inc.",
      "notaryProfile": "muon-notary"
    }
  },
  "ios": {
    "bundleId": "com.example.notes",
    "deploymentTarget": "15.0",
    "buildNumber": 1,
    "signing": {
      "teamId": "ABCDEFGHIJ",
      "style": "automatic"
    }
  }
}
```

[アプリIDを生成する処理](../../../ui/common/build-config.ts)が許す `_` は、Appleの[バンドルID](https://developer.apple.com/documentation/bundleresources/information-property-list/cfbundleidentifier)には使えません。既存の登録と食い違うIDで署名するのを防ぐため、生成した値も明示値もビルド前に検査します。不正な場合は設定箇所を示して止めます。

[パッケージのメタデータ](../../../ui/common/pack-metadata.ts)が `1.2.3-beta.1` の場合、利用者に表示する [CFBundleShortVersionString](https://developer.apple.com/documentation/bundleresources/information-property-list/cfbundleshortversionstring) は `1.2.3` です。同じ表示バージョンで再提出したアプリを区別するため、[CFBundleVersion](https://developer.apple.com/documentation/bundleresources/information-property-list/cfbundleversion) には別に指定したビルド番号を使います。

### アプリ開発者が用意する環境

最初の対応範囲はMac上のローカルビルドとmacOSの継続的インテグレーション（CI）です。Node.jsとnpmに加えてXcodeを標準の確認環境にします。Linux・Windowsの利用者はApple向けの工程だけMacのCIで実行できます。

| 目的 | 用意するもの | muonが担当すること |
| --- | --- | --- |
| macOSで開発・ローカル実行 | Macと開発ツール | CEFの取得、アプリの組み立て、必要なローカル署名 |
| macOSでストア外配布 | Developer IDの証明書と公証用の認証設定 | 署名、DMG作成、公証の申請と結果の添付 |
| iOS Simulatorで開発 | Xcode、iOS SDK、対応するSimulatorランタイム | ビルド、端末の選択・起動、インストール。開発者プログラムへの有料登録は不要 |
| iOS実機で開発 | Apple Account、開発チーム、Macとペアリングした端末、開発者モード | Xcodeの署名設定を使ってビルドし、端末で起動する |
| iOSでTestFlight・App Store配布 | Apple Developer Program、対象アプリの署名・プロビジョニング、App Store Connectの権限 | アーカイブ作成と書き出し。ストアへの送信・公開は別の操作 |

[Appleのアカウント区分](https://developer.apple.com/help/account/basics/about-your-developer-account/)に従い、無料のPersonal Teamで試す場合には署名の有効期間や利用できる機能の制限を案内します。CLIが自動化できるのは、開発者がアカウントや証明書を用意した後の作業です。秘密鍵やパスワードはKeychainやCIの秘密情報として管理し、設定には参照名だけを保存します。

通常のアプリ作成でCMake、Homebrew、CocoaPodsを個別に導入する手順は設けません。macOSのローカル実行に必要なツールをどこまで減らせるかは、ビルド済みの部品とローカル署名だけで起動できる段階で確かめます。iOSでは[Xcode付属のコマンド](https://developer.apple.com/documentation/xcode/xcode-command-line-tool-reference)を使うため、Xcode本体を前提にします。

## 2. 本体の変更を踏まえた設計

### 前回の調査から変わった点

| 現在のmuon-uiで利用できる仕組み | Apple向けに使う部分 | 新たに必要な作業 |
| --- | --- | --- |
| [CEFのビルド時同梱と更新](plan30.md) | 対象別の `cef-reference.json`、バージョン選択、ダウンロードと検証 | macOSのFrameworkを署名前に組み込み、更新単位を決める |
| [Androidのビルドと配布](../android.md) | npmに収録したネイティブ部品、プロジェクト生成、SDKや署名条件による一括処理の対象選択 | iOSのSDK、実機とSimulatorの区別、Xcodeの署名設定 |
| [Viteの開発対象](../muon-vite-plugin-reference.md)と権限処理 | CEFとAndroidで異なる画面用JavaScriptや許可済み機能の一覧を生成する仕組み | iOSの一覧を作り、同時起動や一括ビルドでも対象ごとに分離する |
| [Androidの開発支援](plan28.md) | 仮想端末の選択と記憶、開発用アプリの再利用、Filesの画面と端末の管理 | Xcodeによる端末操作、Safariでの調査、アプリの保存領域へのアクセス |
| [サービスとQuickJS](plan29.md) | 型付きのメソッド呼び出し、JavaScriptを事前コンパイルする仕組み | Mac上で動くコンパイラ、iOSの中断・復帰時の処理 |

macOSでもWKWebViewを使うと、CEFの分だけ配布容量を減らせます。macOSでCEFを選んだ理由は、Chromiumのリクエスト制御、JavaScriptエンジンV8へのAPI登録、Chrome DevTools Protocol（CDP）による調査の仕組みを現在のデスクトップ版と共有できるためです。

iOS用のCEFは[公式の配布カタログ](https://cef-builds.spotifycdn.com/index.json)にありません。[App Reviewガイドラインの2.5.6](https://developer.apple.com/app-store/review/guidelines/#software-requirements)と[特定地域向けの代替ブラウザーエンジンの条件](https://developer.apple.com/support/alternative-browser-engines-jp/)を踏まえ、地域や特別な権限に依存せずに配布できる構成としてUIKitとWKWebViewを使います。Androidと共有するのはWebViewとネイティブコードの間でやり取りする内容です。画面の生成、通信手段、アセットを配信する方法はOSごとに用意します。

### ビルド対象と実行環境の分離

[公開ターゲット](../../../ui/common/targets.ts)は現在、デスクトップ用の5種類と `android` です。[ホスト判定](../../../ui/cef/targets.ts)が扱うNode.jsのOS名は `linux` と `win32` です。[build](../../../ui/common/build.ts)と[pack](../../../ui/common/pack.ts)はAndroid以外をデスクトップとして処理します。このまま `ios` を追加するとCEFの準備やデスクトップ用の形式選択に進みます。

次の項目を別々に扱い、`prepare`、`dev`、`build`、`pack` が同じ判定結果を使うようにします。

| 判定項目 | 例 | 判定結果の使い道 |
| --- | --- | --- |
| CLIを動かすホスト | `darwin` の `arm64` / `x64` | 実行できるビルダー、プラグイン検査ツール、QuickJSコンパイラの選択 |
| 公開ターゲット | `macos-arm64`、`macos-amd64`、`ios` | OS、出力先、用意するランタイムの選択 |
| 画面の実装 | `cef`、`android`、`ios` | Viteプラグイン、API、権限、開発サーバーの選択 |
| 実行先とCPU | iPhoneのarm64、Simulatorのarm64やx86_64 | 実行先のSDKとバイナリの選択 |
| 配布の条件 | `.app`、DMG、IPA、開発用・配布用の署名 | 必要なツールと資格情報の確認 |

例えばApple SiliconのMacからIntel版を作る場合、ビルダーはarm64版、アプリとCEFはx86_64版です。iOSの実機とSimulatorには同じarm64でも別のバイナリが必要です。

### 一括ビルドと明示指定

[対象の既定値](../../../ui/common/build-config.ts)は呼び出し方に応じて全対象かホストだけのどちらかです。[Viteを使わないCLI](../../../ui/common/cli.ts)では `defaultAllTargets: false` を渡します。この違いを保ったまま候補を列挙し、Viteの変換やネイティブプラグインの解決を始める前に、そのホストで作れる対象を確定します。

現在の[Androidの選択処理](../../../ui/android/target.ts)はSDKの有無を調べますが、[準備処理](../../../ui/android/toolchain.ts)が対応するホストはLinux x64だけです。MacにAndroid SDKがあるという理由でAndroidを対象に加えると、準備の段階で一括処理が失敗します。MacでAndroidもビルドできるようにする作業は別に扱います。

- 一括指定や既定の全対象では、ホストが未対応、SDKが未導入などの理由で扱えない候補を外します。Linux・Windowsでは従来の成果物を維持し、Apple向けのためにXcodeを要求しません。
- 署名の用意がない場合、配布署名が必要なIPAなどを一括処理から外します。SimulatorやMacで開発用の `.app` を作る機能は使えます。
- 対象や形式を明示した場合は、その指定を満たせなければ不足条件を示して失敗します。一括処理でも有効な組み合わせが一つも残らなければ失敗します。
- 選んだ対象での設定ミス、必須プラグインの欠落、署名処理の失敗はエラーとします。除外理由は進捗出力に送り、`--json` の標準出力に混在させません。

### Viteが生成する画面と権限

[開発時の選択](../../../ui/common/vite.ts)は `dev.target` と `dev.targets` でCEFとAndroidを扱います。[ビルドの順序を管理する処理](../../../ui/common/build-sequence.ts)にはAndroid用にViteを別途実行する `androidViteBundle` があります。これを画面の実装ごとに実行できるようにし、出力ディレクトリと[開発サーバー](../../../ui/common/development-servers.ts)を分けます。`MUON_VITE_BUILD_TARGETS` の一時変更や再帰的なビルドの抑止は実行ごとに管理し、失敗時も復元します。

[権限の生成処理](../../../ui/common/capability.ts)が画面に埋め込む機能IDと、ネイティブ側が許可する機能の一覧は同じビルドから作ります。例えば、iOSで使えないプロセス起動APIをMac用の画面から取り込まないようにします。同じCEFを使うOS同士でも、公開する機能とプラグインが一致する場合に限りWebアセットを共有します。

## 3. npmパッケージとビルドの分担

[muon-uiの配布設定](../../../ui/package.json)と[Androidの収録処理](../../../ui/scripts/stage-android-runtime.mjs)を手本にします。Androidではビルド済みのライブラリ（AAR）、画面側のコード、Gradleのテンプレート、SDK情報、ライセンスを配布しています。[アプリのビルド処理](../../../ui/android/build.ts)がテンプレートからプロジェクトを生成するため、利用者がネイティブ部分を保守する必要がありません。

Apple向けもmuonの配布側でC/C++とObjective-C++の部品や依存ライブラリをビルドします。iOSでは実機用とSimulator用のライブラリをまとめた[XCFramework](https://developer.apple.com/documentation/xcode/creating-a-multiplatform-binary-framework-bundle)を配布します。npmパッケージの `dist` 以下に追加するファイルの配置案です。

```text
native/<macos-arm64 または macos-amd64>/
    muon-builder
    muon-plugin-inspector
    muon-quickjs-compiler
    cef-reference.json
runtime/<macos-arm64 または macos-amd64>/
    muon-core
    muon-helper
    muon-service-host
    libcardio.dylib
    libmuon-ui.dylib
macos/templates/
ios/
    MuonRuntime.xcframework/
    renderer/
    templates/
    licenses/
    toolchain.json
```

ツールはホストのCPUで選び、`cef-reference.json` とランタイムは作成対象のCPUで選びます。CEF本体はnpmに含めず、必要なバージョンだけをMacで取得します。iOSのWebKitはOSの一部です。アプリの構成と署名はプロジェクトごとに異なるので、利用者側のビルドで確定します。

[CI](../../../.github/workflows/ci.yml)、[パッケージ作成](../../../build_package.sh)、[ツールの収録](../../../ui/scripts/stage-muon-builder.mjs)、[収録内容の検査](../../../ui/scripts/verify-package-runtime.mjs)にはUbuntu上の工程やLinux・Windows向け5種類の列挙があります。既存のLinux・Windows・Android用ジョブとApple用のmacOSジョブを分け、同じリビジョンの成果物を一つのnpmパッケージに集めます。公開前には `npm pack` で作ったアーカイブをリポジトリ外の空のプロジェクトに入れ、ソースツリーや開発用のリンクに依存せず使えることを確認します。

### UbuntuとmacOSのCIの分担

現行の [`platform-tests`](../../../.github/workflows/ci.yml#L16) はUbuntu 24.04で `desktop` と `packages` を実行します。[`muon-ui` のビルド](../../../ui/package.json#L31)にはAndroidのビルドも含まれます。Macからは共通のJavaScriptとApple向け部品を個別に作れるようにし、Android SDKやLinux用のビルド環境を要求しません。

| 実行環境 | 受け持つ検証 | 次のジョブに渡すもの |
| --- | --- | --- |
| Ubuntu 24.04 | CLIとVite、既存のLinux・Windows・Android向けビルドとテスト、Apple向け設定やテンプレートの生成 | 共通のJavaScript、既存OS向けの部品、検証用プロジェクト |
| Apple SiliconのmacOSランナー | arm64版のホストツール、CEF本体とHelperを使うアプリの起動 | Mac用のツールとランタイム、実行結果 |
| IntelのmacOSランナー | x86_64版のビルドとネイティブ実行 | Intel用の同じ一式と実行結果 |
| iOS用のmacOSランナー | 実機用SDKでのコンパイルとリンク、Simulatorでのインストールと実行 | XCFramework、画面側のコード、テンプレート、SDK情報、ライセンス、実行結果 |
| npmパッケージの作成と検証 | Ubuntuで成果物を統合し、各ホストの新しいジョブで同じアーカイブをインストール | 検証済みの `.tgz` と対象別の結果 |

[cardioのCI](../../../deps/cardio/.github/workflows/ci.yml#L39)と[tra-fficのCI](../../../deps/tra-ffic/.github/workflows/ci.yml#L13)に、CPU別のMacとiOS Simulatorでテストを実行する例があります。muonでも[GitHubが提供するランナー](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)からCPU別にイメージを選びます。各ジョブで記録するのは実際のCPU、macOS、Xcode、SDK、利用可能なSimulatorです。必要な実行先がなければ未検証の対象を明示し、実機向けのリンクと実機での実行は別々に記録します。

ジョブ間では[GitHub Actionsの成果物](https://docs.github.com/en/actions/tutorials/store-and-share-data)として、実行権限とリンク構造を保ったアーカイブを渡します。照合する項目はコミットID、対象CPU、SDK、ファイルのハッシュです。異なるコミットの混在や必要な部品の欠落を検出したら統合を止めます。各OSの動作確認にはその時点で必要な部品を収録した開発用パッケージを使い、第8段階で全対象を統合します。

通常のCIではMacでのローカル実行に必要な署名を行い、iOSはSimulatorで動かします。ここまでは配布用の証明書やアカウントは不要です。署名・公証に使う秘密情報は配布を検証するジョブだけに渡します。失敗時にはビルドログ、アプリとHelperのログ、Simulatorの実行結果、必要に応じて画面の記録を残し、Ubuntuから原因を調べられるようにします。

## 4. macOS版のCEFとアプリの構成

### 参照版の取得と検証

[現在のビルド](../../../core/cef/build.sh)が参照するCEFは `147.0.14+g76d2442+chromium-147.0.7727.138` です。調査時点の[CEF公式カタログ](https://cef-builds.spotifycdn.com/index.json)には、同じバージョンのmacOS用minimalアーカイブが両CPU向けにあります。容量はダウンロードする圧縮ファイルの値です。

| muonのターゲット案 | CEFのターゲット | アーカイブのバイト数 |
| --- | --- | ---: |
| `macos-arm64` | `macosarm64` | 120,340,540 |
| `macos-amd64` | `macosx64` | 125,748,439 |

[CEFの7727系列のCMake設定](https://github.com/chromiumembedded/cef/blob/7727/cmake/cef_variables.cmake.in#L312)にあるmacOS 12.0という下限は、muonの動作保証を示す値ではありません。実際の配布バイナリ、ライブラリ、Xcodeの対応範囲と起動結果から最低対応OSを決めます。

[参照情報の生成](../../../core/cef/cmake/cef-reference.json.in)、[ビルダーのターゲット判定](../../../builder/src/prepare.c)、[カタログとヘッダーの検査](../../../builder/src/prepare_cef.c)、[CLIの準備処理](../../../ui/cef/prepare.ts)に上表の対応を反映します。参照版のSHA-256検査とキャッシュを再利用します。

APIハッシュはCEFのバイナリ互換性を照合する値です。`muon_cef_header_matches()` はヘッダー内の `OS_MAC` を認識しますが、比較先にはWindows以外で `OS_LINUX` を選びます。[CMake](../../../core/cef/CMakeLists.txt)はApple用に2番目の行を選び、[ビルドスクリプト](../../../core/cef/build.sh)にも先頭の一致に依存する箇所があります。各段階でOS条件とAPI番号が一致する定義を一意に選び、定義が欠ける場合や重複する場合は処理を止めます。

### 署名前に完成させるアプリ

[現在のCEF同梱処理](../../../ui/cef/build.ts)は [`cef-bundle/cef.tar.gz`](../../../builder/src/prepare.c#L955) を置き、起動時に展開する方式です。[展開処理](../../../builder/src/common.c)は `Release/` と `Resources/` を重ねて配置し、リンクを拒否します。[更新用の構成検査](../../../builder/src/cef_update.c)も `libcef.so` または `libcef.dll` を想定しています。

[macOS用のCEF配布物](https://github.com/chromiumembedded/cef/blob/7727/tools/make_distrib.py#L1250)には `Release/Chromium Embedded Framework.framework` があり、リソースもこの中にあります。macOS専用の配置処理でディレクトリ構造を保ち、必要なリンクは展開先の内部を指すものだけを許可します。署名後はアプリ内のファイルを変更しません。

[CEFのサンプルの構成](https://github.com/chromiumembedded/cef/blob/7727/tests/cefsimple/CMakeLists.txt.in#L97)に沿った配置案です。HelperはCEFがレンダリングなどを別プロセスに分けるために起動する小さなアプリです。

```text
MyApp.app/Contents/
    Info.plist
    MacOS/
        MyApp
        muon-service-host
    Frameworks/
        Chromium Embedded Framework.framework/
        MyApp Helper.app/
        MyApp Helper (Renderer).app/
        MyApp Helper (GPU).app/
        MyApp Helper (Plugin).app/
        MyApp Helper (Alerts).app/
        libcardio.dylib
        libmuon-ui.dylib
    Resources/
        assets.zip
        AppIcon.icns
        licenses/
```

[現在のエントリーポイント](../../../core/cef/src/main.cpp)は同じ実行ファイルでブラウザーと子プロセスを扱います。macOSでは[CEFの起動例](https://github.com/chromiumembedded/cef/blob/7727/tests/cefsimple/cefsimple_mac.mm)に合わせ、Objective-C++で `CefAppProtocol` に対応する `NSApplication` を用意します。本体とHelperはそれぞれ適切な場所からFrameworkを読み込みます。[CEFのサンドボックス](https://chromiumembedded.github.io/cef/sandbox_setup.html)を使うHelperはFrameworkの読み込み前に初期化します。

[MuonApp](../../../core/cef/src/app/muon_app.cpp)の `OnBeforeChildProcessLaunch` が子プロセスに渡す設定と、子プロセスが登録する処理を両方調べます。HelperでもV8へのAPI登録、プラグインの関数一覧、アセットの読み込み、ページの出所（オリジン）ごとの権限が必要です。完了の判定にはウィンドウ表示に加え、画面からのAPI呼び出し、権限の拒否、再読み込み、終了後のHelperの停止を含めます。

### Linux固有の処理の置き換え

[現行のCMake設定](../../../core/cef/CMakeLists.txt)はWindows以外でGLib、GIO、GTKを要求します。サービスにもLinux用の実装を選ぶ箇所があります。OSごとに必要なソースとリンク先を選び、共通の呼び出し側から各OS用の処理に委譲します。

| 対象 | 課題と対応案 |
| --- | --- |
| [実行パス](../../../core/cef/src/config/muon_paths.cpp)と[ランチャー](../../../builder/src/muon_launcher.c) | `/proc/self/exe` に依存する探索を改め、アプリのバンドルから実行ファイルとリソースを探す。プロファイル、キャッシュ、ログは利用者の書き込み可能な領域に分ける |
| ウィンドウ、ファイル選択、通知、トレイ | AppKitでウィンドウとダイアログを扱い、ステータス項目には `NSStatusItem` を使う。通知、ファイル監視、外部アプリ起動の権限とエラーを個別に扱う |
| ファイルと非同期処理 | GIOを使う読み出しなどをPOSIXやFoundationで実装し、メインスレッドを占有しないようにする |
| [共通サーバー](../../../core/common/src/server/muon_server_socket.cpp) | Linuxの `accept4`、`SOCK_NONBLOCK`、`SOCK_CLOEXEC` を使う箇所を分け、[DarwinのソケットAPI](https://github.com/apple-oss-distributions/xnu/blob/main/bsd/sys/socket.h)に合わせて非ブロッキングと子プロセスへの継承防止を設定する |
| サービスのプロセス間通信と自動起動 | [シグナルの受信](../../../core/service-host/muon_service_host_linux.cpp)に使う `signalfd`、[ロックの監視](../../../core/service-host/muon_service_process_lock_linux.cpp)に使う `inotify`、[接続相手の確認](../../../core/service-host/muon_service_transport_linux.cpp)に使う `SO_PEERCRED` の代替手段を選ぶ。利用中のサービスの保持と解放を維持し、ログイン時の起動にはService Managementを検討する |

### CEF更新と配布署名

macOSの初版は参照版を選ぶ `tested` に固定し、CEFを既定で同梱します。`--no-include-cef` や単独更新の指定には未対応の理由を返します。Webアセットだけのアプリなら、キャッシュを空にした別のMacで初回からオフライン起動できることを確認します。[Node.jsの取得処理](../../../builder/src/prepare_node.c)は別にあるため、Node.jsサービスを使うアプリのオフライン起動には追加の対応が必要です。

Linux・Windowsでは `--include-cef` の選択と `auto`、`prepare-only`、`check-only`、`manual` の更新モードを維持します。Macでは署名済みのFrameworkだけを差し替えるとアプリ全体の署名と整合しません。[更新API](../../../core/cef/src/plugins/builtin/muon_builtin_launcher.cpp)は更新経路がない場合の未対応状態を返し、CEFの更新時はアプリ全体を再配布します。アプリの自動更新や別署名の外部ランタイムは後続の検討対象です。

[実行ファイルへの設定埋め込み](../../../ui/cef/embed-config.ts)やライブラリの参照先変更を済ませてから、内側のコード、Helper、外側のアプリの順に署名します。プラグインのハッシュを確定する時点は第7節で扱います。[CEFの署名手順](https://chromiumembedded.github.io/cef/code_signing.html)に従い、Hardened RuntimeでRendererのJIT実行やGPU処理に必要な権限をプロセスごとに確認します。署名チームをそろえ、[ライブラリの検証を無効にする権限](https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.security.cs.disable-library-validation)を一律に付けない構成を優先します。

最初の配布先はDeveloper IDで署名したストア外配布です。DMGを作成し、[Appleの公証手順](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution)に従って受理された結果を添付します。Mac App Store配布は[審査項目2.4.5](https://developer.apple.com/app-store/review/guidelines/#hardware-compatibility)のサンドボックスや追加コードの制約を別途検討します。

## 5. iOS版のビルドとWKWebView

### Xcodeプロジェクトの自動生成

Android版と同様に `funcity` でテンプレートに設定を反映し、次の作業領域を作ります。アプリ開発者が保守するのはViteの設定、`muon.json`、アプリのコードと素材です。生成先を削除しても同じ入力から再生成できるようにします。

```text
.muon/ios/
    MuonApp.xcodeproj/
    App/
        Info.plist
        PrivacyInfo.xcprivacy
    Frameworks/
    Resources/
    DerivedData/
```

1. CLIが使用するXcode、SDK、実行先を確認し、ビルドに必要な署名情報を検査します。実機とSimulatorの選択はこの時点で確定します。
2. Viteが生成したアセット、許可した機能の一覧、アプリ設定、アイコン、プラグインとサービスを集めます。アプリの起動処理と `MuonRuntime.xcframework` への参照を生成し、必要な権限や利用目的の説明を設定します。
3. `xcodebuild` にSDK、実行先、作業ディレクトリ、署名設定を渡します。`build` の成果物は例えば `dist-muon/ios/MyApp.app` です。Simulator用と実機用を取り違えないよう、出力とキャッシュを区別します。
4. `pack` は実機向けに `xcodebuild archive` を実行し、配布方法に応じた設定で `-exportArchive` を実行します。[配布手順](https://developer.apple.com/documentation/xcode/distributing-your-app-for-beta-testing-and-releases)に合わせ、署名に失敗した段階や対象チームを診断に含めます。

App Store Connectへの提出条件はアプリをインストールできる最低OSとは別に管理します。例えば[2026年4月28日からの提出要件](https://developer.apple.com/support/upcoming-requirements/requirement-20260428a/)にはXcode 26以降とiOS 26 SDK以降が含まれます。依存ライブラリの検証に使ったXcodeのバージョンだけでは、配布できるかどうかは分かりません。

Appleが利用理由の宣言を求めるAPIについては、[ファイル操作の実装例](../../../core/android/runtime/src/main/cpp/muon_android_files.cpp)にある `stat`、`fstat`、`lstat` などをiOSでも使うか調べます。対象のAPIを使う部品には[プライバシーマニフェスト](https://developer.apple.com/documentation/bundleresources/describing-use-of-required-reason-api)を用意します。muonが利用する理由はSDKに収録し、アプリやプラグイン固有の[用途の宣言](https://developer.apple.com/documentation/bundleresources/app-privacy-configuration/nsprivacyaccessedapitypes/nsprivacyaccessedapitype)も最終成果物で確認します。

### 画面とネイティブ機能の通信

画面からネイティブの関数を呼び、結果を受け取る仕組みをここではRPCと呼びます。[Androidの画面側RPC](../../../core/android/renderer/webview-rpc.ts)から、呼び出しID、引数、結果、例外、キャンセル、双方向のコールバック、バイナリの分割と復元を共有できるようにします。AndroidXとWebKitに依存する送受信処理は分けます。

- UIKitの画面にWKWebViewを配置します。`WKUserScript` でメインフレームの文書の読み込み開始時にmuonのコードを用意し、`WKScriptMessageHandler` で呼び出しを受けます。
- [Androidの受信処理](../../../core/android/runtime/src/main/java/dev/muon/runtime/MuonRpcBridge.java)に対応する検査として、[送信元フレーム](https://developer.apple.com/documentation/webkit/wkframeinfo)がメインフレームか、送信元のオリジンが許可されているか、呼び出す機能の権限があるかをネイティブ側で毎回確認します。オリジンはURLのスキーム、ホスト、ポートで識別します。
- ページ遷移やWebコンテンツ用プロセスの終了時は、古い文書の呼び出し、コールバック、バッファを解放します。前のページへの応答を新しいページに渡さないよう、文書の世代も照合します。
- [WebKitのメッセージ本文](https://developer.apple.com/documentation/webkit/wkscriptmessage/body)が受け取れる型の一覧には `ArrayBuffer` が含まれていません。最初はBase64でバイト列を渡し、空データ、大きなファイル、並列呼び出しの所要時間とメモリ使用量から分割方法を決めます。

### Webアセットの配信方法

[CEFの独自スキーム](../../../core/cef/src/app/muon_app_scheme.h)は `asset://main/` を安全なオリジンとして扱い、`fetch` や異なるオリジン間のアクセスを制御します。Android版は `https://main.asset.muon.invalid/` へのリクエストをアプリ内で処理します。WKWebViewの[独自スキーム登録](https://developer.apple.com/documentation/webkit/wkwebviewconfiguration/seturlschemehandler%28_%3Aforurlscheme%3A%29)では、WebKitが処理する `https` を置き換えられません。

| 候補 | 判断するための確認事項 |
| --- | --- |
| `WKURLSchemeHandler` で `asset://main/` を処理 | 最初に試す方式。Viteの `base`、相対参照、ES Modules、動的import、CSS、フォント、`fetch`、Worker、WebAssemblyが動くか。ページのオリジンを一意に判定でき、IndexedDBが再起動後も使えるか |
| 端末内のループバックHTTPサーバー | 独自スキームで必要な機能が使えない場合の候補。端末内だけで待ち受け、要求元を検査し、ほかのアプリからの読み出しを防げるか。再起動でポートが変わっても保存データを維持できるか |
| `file:` での直接読み込み | ファイルの読み取り範囲、モジュールや通信の制約、オリジンごとの権限判定を評価する。静的なHTMLが開けることだけでは採用しない |

開発サーバーで動く場合も、配布用のアセットを入れた同じアプリで起動と再読み込みを試します。配信方式が決まるまでは、iOSの公開URLや既存のデータを引き継ぐ方法を確定しません。

### 通信制限とAPIの権限

[外部通信の設定](../external-network.md)には接続先を指定する `network.allow`、特定の送信元に追加の通信を許す `network.authorizedOrigin`、ローカルへの接続を扱う `network.localAccess` があります。WebページからmuonのAPIを呼ぶ権限とは別に扱います。

WKWebViewのナビゲーション制御と[コンテンツルール](https://developer.apple.com/documentation/webkit/wkcontentruleliststore)で扱える範囲を、メイン文書、サブリソース、リダイレクト、`fetch`、WebSocketごとに調べます。CEFの全リクエストに対する検査と同等の制約を表現できるとは限りません。指定した制限を保証できない場合は、対象の設定と理由をビルド時に伝えます。アクセス制限を緩めてそのまま配布する動作は避けます。

## 6. iOSでの開発と調査

[Androidの端末選択](../../../ui/android/development-device.ts)と[開発用アプリのキャッシュ](../../../ui/android/development-cache.ts)を参考にします。iOSでは[Xcodeの端末操作コマンド](https://developer.apple.com/documentation/xcode/interacting-with-devices-using-the-command-line)を使い、Simulatorは `xcrun simctl`、実機は `xcrun devicectl` で列挙、インストール、起動します。前回選んだ端末が使えなければ選び直せるようにします。

Web部分の変更はViteのホットモジュールリプレースメント（HMR）で実行中の画面に反映します。ランタイム、プラグイン、サービス、権限、署名、実行先などアプリに組み込む内容が変われば、キャッシュを無効にして再ビルドします。iOSとCEFを同時に起動する場合も、接続するサーバーと権限を実行先ごとに選びます。

実機の `localhost` はiPhone自身を指します。Androidで使うADBのポート転送を前提にせず、Macへ到達できるアドレス、ローカルネットワークの利用許可、TLS証明書の信頼、HMR用WebSocketの接続を確かめます。開発用の接続許可や証明書設定が配布用のアプリに残らないようにします。

[Android用のCDP中継](../../../ui/android/development-devtools-relay.ts)とCEF付属のDevToolsはChromium向けです。iOSでは開発時だけ[SafariのWeb Inspector](https://webkit.org/blog/13936/)から調査できるようにし、対応OSを確認します。CLIにはネイティブ側のログと、端末の検出、署名、インストール、接続のどの段階で失敗したかを表示します。

Filesについては[画面との通信](../../../ui/android/file-protocol.ts)と[ADBによるファイル操作](../../../ui/android/file-adb.ts)を分けます。MacのCEF上で既存の画面を使い、Simulatorはアプリのデータ領域、実機は `devicectl` の `appDataContainer` で許される一覧取得やコピーを先に試します。端末や署名によって使えない操作は理由を表示し、配布アプリには開発用の転送機能を残しません。

## 7. 共通ランタイムとプラグインSDK

### 依存ライブラリの検証状況

[共通のプラグインランタイム](../../../core/common/src/plugins/muon_plugin_runtime.h)は `MuonPluginRuntimeServices` を通して、実行スレッドへの処理の依頼、バッファの確保、メッセージ送信、ログ、ライブラリの読み込みをホストに委譲しています。[RPCの共通処理](../../../core/common/src/rpc)と合わせ、CEF、Android、iOSから使えます。Apple向けに最初に確かめるのは、この境界でのスレッドの切り替えとコールバックの寿命です。

| 依存先 | 利用できる仕組み | muon側で確かめること |
| --- | --- | --- |
| [cardio](../../../deps/cardio/docs/ja/apple-dispatchers.md) `a90ba9fd` | 非同期処理を実行するスレッドを管理。ワーカーでは `dispatcher_host_kqueue`、AppKitやUIKitのイベントループ上では `dispatcher_host_cfrunloop_auto` が候補 | `CARDIO_WITH_CFRUNLOOP=1` を関連するビルドでそろえ、CoreFoundationをリンクする。UIスレッドでの生成・破棄、別スレッドからの通知、タイマー、終了時の解放を確認する |
| [tra-ffic](../../../deps/tra-ffic/README_ja.md) `526e80c9` | 引数の型情報に従ってネイティブ関数を呼び出す仕組み（FFI）。[libffi 3.8.0](../../../deps/tra-ffic/deps/libffi/configure.ac)にAppleのARM向けコールバック用コードを事前に用意する構成がある | macOSの署名済みアプリとiOS実機で、引数、構造体、戻り値、コールバックの作成・呼び出し・解放を繰り返す |

両ライブラリのApple対応は実験段階です。両プロジェクトともmacOSではx86_64とarm64で実行し、iOSでは最低ターゲットを15.0にしてXcode 16.4とiOS 18.5 SDKを使用しています。iOS実機用の確認はコンパイルとリンクまでで、実行したのはiPhone 16 Simulatorです。署名したmuonアプリを実機で動かし、画面からネイティブ関数を呼んで応答が戻るところまでの検証が残ります。

### バイナリ形式とロード方法

[SDKのターゲット定義](../../../sdk/src/targets.ts)、[バイナリ検査](../../../sdk/src/binary.ts)、[依存ライブラリの解決](../../../sdk/src/dependencies.ts)、[ランタイムの定義](../../../sdk/src/runtime-profile.json)はLinux・Windows・Androidの `.so` と `.dll` に対応しています。Appleの実行ファイル形式であるMach-Oの検査を加え、CPU、対象OS、最低OS、依存先、公開シンボル、muonとのバイナリ互換性を確認します。

- macOSのプラグインは `.dylib` としてアプリに組み込みます。`@rpath` を使ってアプリ内のライブラリを参照し、開発環境の絶対パスが残らないようにします。
- iOSでは `ios-arm64` と `ios-simulator-arm64` を区別し、Xcodeの対応範囲に応じて `ios-simulator-amd64` を加えます。プラグイン作者はXCFrameworkをnpmに収録し、アプリのビルドで対象に合うバイナリを選びます。
- [AppleのFrameworkの組み込み方](https://developer.apple.com/library/archive/technotes/tn2435/_index.html)に従い、iOSではアプリに同梱して署名する動的Frameworkを第一候補にします。プラグインごとに同名の `muon_init_plugin` を解決できます。静的リンクを選ぶ場合は同名の初期化関数が衝突するため、固有の関数名とビルド時に生成する登録表が必要です。
- iOSではインストール後に実行コードを追加取得する仕組みを設けません。実行可能なプラグインはビルド時に選択し、署名に含めたものに限ります。

### パッケージの検証と再署名の順序

[現行のプラグイン設定](../../../ui/common/native-plugins.ts)は作者が配布したライブラリのSHA-256と許可された関数一覧をアプリに渡します。[起動時の検査](../../../core/common/src/plugins/muon_plugin_runtime.cpp)はファイルの内容からハッシュを計算し直します。ライブラリの参照先やコード署名を変更するとバイト列が変わるため、正規のアプリでも配布時のハッシュに一致しなくなります。また、ファイルパス以外で指定するパッケージ内プラグインには現状のハッシュ指定を使えません。

1. npmから取り出した時点で作者のマニフェストと実ファイルを照合し、必要な関数と依存先を確認します。検査に失敗したファイルは署名しません。
2. アプリ内の配置に合わせて参照先を調整し、内側のライブラリを署名します。
3. macOSでは署名後のファイルから起動時の検査値を計算し直します。アプリに設定を埋め込んだ後に本体を署名し、外側の署名処理で内側を書き換えないようにします。
4. iOSでは配布時の再署名も考慮し、[OSによるコード署名の検証](https://support.apple.com/guide/security/app-code-signing-process-sec7c917bf14/web)とmuon側の検査の分担を決めます。書き出し前後の実物を比較し、署名後も確認できる情報を特定します。

両OSとも、読み込むプラグインの識別子、公開関数の一覧 `expectedFunctions`、アプリが許可した操作の照合を維持します。プラグインが複数ある場合の初期化、別CPU向けや異なる実行先用の混入、許可していない関数の呼び出しも確認します。

## 8. サービスとOSごとの機能差

[画面側のサービスAPI](../../../core/common/renderer/services.ts)では `services.acquire<T>(id)` で取得したサービスを `await service.foo(a, b)` のように呼べます。呼び出し方を共通にし、プロセスの構成や実行できる時間の違いは各OS向けの実装で扱います。

| 機能 | macOS | iOS |
| --- | --- | --- |
| C/C++のサービス | `muon-service-host` とプロセス間通信を移植 | アプリに組み込み、まずはフォアグラウンドで実行 |
| QuickJSで実行するJS/TS | ソース実行と事前コンパイルを用意 | アプリに同梱したサービスを実行し、中断・復帰に対応 |
| Node.js | Darwin用の取得、配置、署名、起動が必要。CEFだけで動く初版と分けて進める | 初版の対象外。指定時は設定箇所を示して止める |
| 常駐と自動起動 | サービス保持、切断時の解放、ログイン時の起動を検証 | 常駐やログイン時の自動起動は提供しない。必要な処理ごとに[Appleのバックグラウンド実行方式](https://developer.apple.com/documentation/backgroundtasks/choosing-background-strategies-for-your-app)を検討 |
| ファイルと外部プロセス | 署名とOS権限の範囲でデスクトップAPIを移植 | アプリの保存領域とOSが許可したファイルを扱う。任意のプロセス起動や外部ライブラリの追加ロードは除外 |

iOSでは画面が閉じた場合、アプリが中断した場合、OSがプロセスを終了した場合を分けます。未完了の呼び出しを取り消すか、復帰時に再接続するかを決め、終了前の要求に対する応答が新しい画面に届かないようにします。Androidのサービス用プロセスを前提とした自動再起動には依存しません。

[サービスのビルド](../../../ui/common/service-build.ts)と[設定](../../../ui/common/service-config.ts)に合わせ、QuickJSの事前コンパイルは既定で無効にします。Mac上の `muon-quickjs-compiler` で変換するのは `bytecode: true` のサービスだけです。`--no-quickjs-bytecode` を指定すれば、その実行に限り変換を無効にできます。

[バイトコードの形式](../../../core/common/src/quickjs/muon_quickjs_bytecode.h)が要求するエンジンのバージョン、チェックサム、リトルエンディアンの前提を確認します。Macで生成したものをiOS実機で実行し、ソース版との結果の一致や、バージョン違い・破損時の拒否を確かめます。

## 9. 実装の順序と各段階の完了条件

### 手元のMacを待たずに進める範囲

最初にUbuntuだけで第1段階を完了します。第2段階からはApple固有の処理を追加するたびにmacOSランナーで実行します。第3・4段階のMac版と第5段階のiOS版に共通する前提は、対象環境で第2段階のランタイムが動くことです。例えばIntel版の起動を調査している間もiOS Simulatorの検証を続けられます。

| 優先順 | Ubuntuで先に実装・検証する作業 | macOSランナーで確かめること |
| --- | --- | --- |
| 第1・2段階 | 対象の判定、既存OSの回帰テスト、OSに依存しないRPCとプラグインのテスト | 実際のホスト判定、両CPUとSimulatorでの共通ランタイムの実行 |
| 第3・4段階 | Mac用CEFの取得・検査、Frameworkの配置、`Info.plist` の生成 | CEFの開発起動とCPU別の `.app` のオフライン起動 |
| 第5段階 | Xcodeプロジェクトの生成、Webアセットと権限、WebView間で共有するRPC | WKWebViewの起動、配信方式の選定、Simulatorでの開発とHMR |
| 第6～8段階 | Mach-O検査、サービスの設定、Filesの共通化、署名設定の検査、npmへの収録 | プラグイン、サービス、Files、同一のnpmアーカイブからのアプリ作成 |

macOSランナーの結果を待つ間は、表のUbuntuの欄から入力がそろった作業を先に進めます。例えば、CLIが生成したXcodeプロジェクトと `xcodebuild` の引数はUbuntuで検査できます。生成したプロジェクトのビルドと起動を確かめるのはmacOSランナーです。起動できなかった場合は未確認の操作と再現手順を記録し、その段階の完了判定を保留します。

各段階で実行できるアプリかコマンドを残します。共通のサンプルには文字列とバイト列を往復させる画面、許可した操作と拒否される操作、ファイルの保存と再読み込みを用意します。サービスとプラグインを導入する段階で同じ画面に呼び出しを追加します。変更ごとに期待する動作をテストにして失敗を確かめ、実装後に成功と既存機能への影響を確認します。

### 第1段階　Ubuntuでのターゲットとホストの判定

CLIとViteで対象、ホスト、出力形式の判定を共有します。[既存の対象選択テスト](../../../ui/android-test/distribution-targets.test.ts)で切り替える入力は、ホストOS、CPU、SDK、署名の有無です。MacにAndroid SDKがある場合や、実機とSimulatorが同じarm64の場合も含めます。

完了条件はUbuntuで既存アプリの `prepare`、`build`、`pack` を実行し、Linux・Windowsの出力とAndroidのAPK作成を維持できることです。`--all` では扱えないApple向けの対象を理由付きで外し、明示した対象を作れない場合は原因を示して失敗します。`--json` の結果と進捗出力が混ざらないことも確認します。

### 第2段階　macOSランナーの導入と共通ランタイム

第3節のmacOSジョブを追加し、実際のホスト判定と小さなプログラムの起動を確認します。次にUbuntuで実行できる共通の呼び出しテストを、macOS用の実行プログラムとiOS Simulator用のアプリにも組み込みます。ここで確かめるのは、CEFやWKWebViewを組み込む前のcardio、tra-ffic、RPC、プラグインランタイムの動作です。

完了条件は両CPUのMacとSimulatorで非同期の呼び出し、引数と結果の往復、コールバック、キャンセル、終了時の解放を確認できることです。実機向けはSDKでのリンクまでをこの段階で確認します。実行結果にはテストしたコミットと環境を残します。

### 第3段階　Apple SiliconでのCEF開発起動

UbuntuでmacOS用の公式CEFアーカイブを使い、ターゲット選択、SHA-256、APIハッシュ、Frameworkの展開を検証します。Apple Siliconのランナーでホストツール、本体、Helperをビルドし、開発用のnpmアーカイブをリポジトリ外のサンプルにインストールします。

完了条件は `npm run dev` でCEFを手作業で配置せずにViteの画面が開き、muon APIの呼び出し、権限の拒否、HMR、DevToolsへの接続、終了と再起動が動くことです。画面に反映された値とHelperの終了をCIから確認します。

### 第4段階　CPU別のmacOSアプリ

Ubuntuで `Info.plist` の生成とファイルの配置をテストします。MacのランナーではCPU別に `build` を実行し、CEFとアセットを組み込んだ `.app` を作ります。起動を確認するのは、同じCPUを使う別ジョブです。

完了条件はApple SiliconとIntelの両方で開発サーバー、CEFキャッシュ、外部への接続に頼らずサンプルを初回起動できることです。配置先を変えても起動でき、設定やログの保存でバンドルが変化しないことも確認します。

### 第5段階　iOS Simulatorでのアプリ起動とHMR

Ubuntuで `funcity` によるXcodeプロジェクト生成、Webアセットと権限の分離、RPCの送受信をテストします。MacのランナーでXCFrameworkを作り、テンプレートとともにnpmに収録します。第5節の配信方法を選ぶ判断材料は、サンプルからCLIを実行し、WKWebViewで開発用URLと配布用アセットを開いた結果です。

完了条件は `build --target ios` で作ったサンプルがSimulatorでオフライン起動し、画面遷移、モジュールの読み込み、データの保存と再読み込み、許可したRPCの往復と不正な送信元の拒否を確認できることです。`npm run dev -- -- --muon-target=ios` では端末の選択と再利用、再インストールを伴わないHMR、権限やネイティブ部品の変更による再ビルドも確認します。

### 第6段階　プラグインSDK

UbuntuでMach-Oの検査、実行先に合うバイナリの選択、依存関係と公開関数の照合を実装します。検査に使うのはmacOSランナーで作成した `.dylib` とXCFrameworkです。これらを収録した複数のサンプルプラグインをnpm経由で導入し、第7節の順序で検証と署名を行います。

完了条件はMacとSimulatorで複数のプラグインを同時に使え、配布時のファイルと異なる入力、実行先の違うバイナリ、許可していない関数を拒否できることです。Macではローカルで再署名した後の起動も確認します。iOSの配布時の再署名は第10段階で検証します。

### 第7段階　ネイティブサービスとQuickJS

Ubuntuでサービスの設定、実行できないサービスを指定した場合のエラー、バイトコードの検証を実装します。サンプルにC/C++とQuickJSのサービスを追加し、Macではサービスホストの接続と終了、Simulatorではアプリの中断と復帰を扱います。

完了条件はMacとSimulatorで同じ型付きの呼び出しを実行でき、QuickJSのソース版とMacで事前コンパイルしたバイトコードの結果が一致することです。バージョン違いや破損したバイトコードの拒否、切断時の処理も確認します。

### 第8段階　Filesとnpmパッケージの統合

UbuntuでFilesの画面と端末ごとのファイル操作を分け、既存のAndroid向けの動作を確認します。次にMacのCEF上で同じ画面からSimulatorのアプリのファイルを取得・転送します。

配布用の署名設定や書き出し用の入力はUbuntuでも検査できます。資格情報がない場合に `pack --all` で除外する形式と、明示指定で返すエラーを確かめます。

同じコミットから作った全部品を第3節の手順で一つの `muon-ui` パッケージに集めます。新規のViteプロジェクトに同じ `.tgz` をインストールし、UbuntuとmacOSでそれぞれ担当する対象をビルドします。CI用に生成済みのXcodeプロジェクトを渡す手順や、muonのソースツリーに依存する手順を残しません。

手元のMacを用意する前の完了条件は、次の結果を同じコミットについて確認できることです。

- UbuntuでLinux・Windows向けの成果物とAndroidのAPKを作成でき、既存の回帰テストが通る。
- macOSの両CPUとiOS Simulatorでサンプルを開発起動でき、ビルドしたアプリが開発サーバーなしで動く。プラグインとサービスも同じサンプルから呼べる。
- FilesでSimulatorとファイルを往復させ、アプリから転送結果を読み取れる。利用できない操作には理由を表示する。
- CIの結果から、使ったnpmアーカイブ、実行環境、再現手順、実機と配布環境で確認する項目を特定できる。

#### 第8段階の検証手順

[CI](../../../.github/workflows/ci.yml)の実行画面でコミットIDを確認します。[Apple向けジョブ](../../../.github/workflows/apple.yml)には、実行したMacのCPU、macOSとXcodeのバージョン、SDKの一覧が記録されます。iOSのジョブには利用可能なSimulatorの一覧も残ります。

| 成果物 | 確認できる内容 |
| --- | --- |
| `native-ubuntu` | 共通のJavaScript、Linux x64、Windowsの32・64ビット版、Androidのランタイム |
| `native-macos-arm64`、`native-macos-amd64`、`native-ios` | 各対象のネイティブ部品。付属のJSONにコミットID、ホストのCPU、SDK、各ファイルのSHA-256を記録 |
| `examples-対象名` | サンプルのプラグイン、ネイティブサービス、QuickJS用の開発SDK |
| `combined-muon-ui` | `assembled-archive` ジョブが作ったnpmアーカイブと `SHA256SUMS` |

各OSの `consumer` ジョブは同じアーカイブを使います。対象ごとの開発用アーカイブだけで起動した場合や、統合後のジョブを実行できなかった場合は、第8段階の完了判定を保留します。

##### 同じアーカイブでの再実行

対象のコミットをチェックアウトし、リポジトリのルートで実行します。`RUN_ID` にはGitHub Actionsの実行IDを設定します。Node.jsはCIと同じ24を使います。

```bash
out=$(mktemp -d)
gh run download "$RUN_ID" -n combined-muon-ui -D "$out"
(cd "$out" && shasum -a 256 -c SHA256SUMS)
```

UbuntuではJDKとAndroid SDKを用意し、次のコマンドでLinuxのtar.gz、WindowsのZIP、AndroidのAPKを作ります。テスト用の署名鍵は一時ディレクトリに作成し、検証後に削除します。

```bash
node core/apple/ubuntu-smoke.mjs "$out"/muon-ui-*.tgz
```

Macでは `target` に `macos-arm64`、`macos-amd64`、`ios` のいずれかを指定します。macOS版はMacのCPUに合わせます。iOS版の確認にはXcodeとiPhone Simulatorが必要です。

```bash
target=ios
gh run download "$RUN_ID" -n "examples-$target" -D "$out/examples-$target"
if [ "$target" = ios ]; then
  MUON_SIMULATOR=$(node core/apple/select-simulator.mjs)
  export MUON_SIMULATOR
  xcrun simctl bootstatus "$MUON_SIMULATOR" -b
fi
node core/apple/smoke.mjs "$target" "$out"/muon-ui-*.tgz "$out/examples-$target"/*/*.tgz
```

テストは[サンプル](../../../core/apple/sample)をリポジトリ外にコピーし、取得したアーカイブを `npm install` で導入します。最初にビルドしたアプリを別の場所に移して起動します。

次に開発サーバーを起動してJavaScriptを書き換えます。画面の表示が `passed 1` から `passed 2` に変われば、変更が反映されています。iOSではFilesでMacから送ったファイルをアプリが読み、書き戻した内容をMacで照合します。

##### LinuxのArm版も含める場合

通常のCIでビルドするLinux版はx64です。全CPU向けのパッケージを作る場合は、同じコミットのApple向け成果物を取得し、Ubuntuの[セルフビルド環境](../muon-ui-self-build-advanced-topic.md)で次のコマンドを実行します。

```bash
native=$(mktemp -d)
for target in macos-arm64 macos-amd64 ios; do
  gh run download "$RUN_ID" -n "native-$target" -D "$native"
done
MUON_APPLE_PAYLOAD_DIR="$native" bash build_package.sh --target all
```

iOS実機用SDKでのリンクとSimulatorでの実行結果は分けて記録します。実機での起動は第9段階、DMGの公証とIPAの書き出しは第10段階で確認します。

### 第9段階　手元のMacとiOS実機での検証

手元のMacで使うのは第8段階で検証したnpmアーカイブとサンプルです。Macではウィンドウ、入力、ダイアログ、通知、DevToolsを対話的に確認し、CIで取得した結果と照合します。iPhoneでは開発署名、ペアリング済み端末の選択、インストール、Macの開発サーバーへの接続を確認します。

完了条件は `npm run dev -- -- --muon-target=ios` で実機を起動でき、HMRと再ビルドの切り替え、TLS接続、Safariからの調査が動くことです。実機特有の制約を次の操作で確かめます。

- 配布用アセットでの起動、オリジンと通信制限、バイナリ転送時の所要時間とメモリ使用量を調べる。
- 署名したアプリでFFIのコールバックを繰り返し、複数のプラグインとサービスを呼び出す。QuickJSのソース版とバイトコードの結果を比較し、中断、復帰、プロセス終了後の再起動を確認する。
- Filesで実機のアプリからファイルを取得・転送し、端末や署名による制限が画面に反映されることを確かめる。

### 第10段階　署名・配布と最終確認

配布資格情報を用意した環境でDeveloper IDによる署名と公証を済ませたDMG、配布方法に合わせたiOSアーカイブとIPAを作ります。開発用の署名や接続設定が残っていないことを検査し、配布時の再署名前後でプラグインの読み込みと権限を比較します。

完了条件は別のMacで配布用アプリを起動でき、iOSでは対象の配布経路で実機にインストールしたアプリからプラグインとサービスを呼べることです。署名と公証の検査結果を残します。

最後に第9・10段階での変更も含むnpmアーカイブで第8段階の確認を繰り返します。Linux・Windows・Android・macOS・iOSの開発起動、ビルド、パッケージ作成をそれぞれ対応するホストで再現し、既存のテスト一式を実行します。

## 10. 対応範囲の確定と全体の完了条件

CIで確認した範囲と、手元のMacやiOS実機で確定する範囲を分けて記録します。実機で差が見つかった場合は該当する段階の実装とテストを見直し、同じ条件で再確認します。

| 判断する項目 | 手元にMacがない間に得る結果 | 手元のMacや実機での最終確認 |
| --- | --- | --- |
| macOSとiOSの最低対応OS、Intel MacとSimulatorの対応範囲、必要なXcode | 第2～5段階で実行したOS、CPU、SDK、Simulatorの組み合わせ | 第9・10段階で実行できた端末と提出条件を照合し、ビルド時に指定した下限と実行を確認した範囲を区別する |
| iOSのアセットURL、通信制限、バイナリ転送方式 | 第5段階のオリジン判定とWeb APIの動作 | 第9段階で実機の通信制限、転送量とメモリ使用量を確認する |
| iOSプラグインのリンク方式と署名後の検査 | 第6段階の複数プラグインの実行とバイナリ検査 | 第9・10段階で実機の動作と配布時の再署名前後を比較する |
| サービス、デスクトップ固有API、Filesの提供範囲 | 第3～8段階での起動、呼び出し、切断、権限、ファイル転送 | 第9・10段階で対話操作、中断・復帰、実機と配布構成での動作を確認する |

全体の完了条件は、アプリ開発者が対象OSの開発環境と必要な署名を用意し、同じViteプロジェクトに `muon-ui` を導入して構成するだけで、MacのCEF版とiOSのWKWebView版を起動・ビルド・配布用にパッケージ化できることです。手作業でのXcodeプロジェクトの修正、muon本体のビルド、配布後のネイティブ部品の追加取得を必須にしません。OSごとに利用できない機能とその理由を、開発者が配布前に確認できることも条件に含めます。

## 11. 作業者Aへの引き継ぎ

作業者Aは手元のMacで第9・10段階をOS別に進めます。次の2か所では必ず作業を止めて、作業者Aの返答を待ってください。

| 作業を止める時点 | 再開の条件 |
| --- | --- |
| macOS版の検証・実装と配布確認が完了したとき（11.3） | iPhoneの準備を案内し、作業者Aから準備完了と再開の連絡を受ける |
| iPhoneでの検証・実装と両OSの最終確認が完了したとき（11.7） | 変更内容と検証結果を示し、作業者AからpushとPR作成の承認を得る |

第8段階の `gh run download` と第9段階でCIの成果物を使う手順は、以下のローカルビルドに置き換えます。GitHub Actionsの実行権限も保存済みの成果物も要りません。PR作成の承認を得るまで、コミットは作業者AのMacに保存し、リモートには書き込みません。

### 11.1 Macの準備と分岐

両OSをビルドする開発機にはApple SiliconのMacを用意してください。[iOS用部品を収録する処理](../../../core/apple/stage.sh)がMac用のQuickJSコンパイラを `macos-arm64` に固定しているためです。Intel MacでmacOS版の作業を始める場合は、iOS作業の再開時に同じブランチをApple SiliconのMacに移します。第10段階の配布確認には別のMacも必要です。

1. Macのデスクトップにログインし、[対応するmacOSとXcode](https://developer.apple.com/xcode/system-requirements/)を確認してXcode本体をインストールします。初回起動時にライセンスに同意し、必要なコンポーネントを導入します。iPhoneの準備は11.4まで待ちます。
2. [Homebrew](https://brew.sh/)を導入し、案内に従って `brew` を使えるようにします。Rosettaを使わずにターミナルを開き、以下をBashで実行します。Node.jsは[24系](https://formulae.brew.sh/formula/node@24)を使います。Xcodeの配置先が違う場合は `DEVELOPER_DIR` を合わせてください。
3. GitHub、npm、CEFなどの依存先に接続できる環境を用意します。テストで使うポート9132と9133を空けます。ローカルではKeychainへのアクセス許可を求められる場合があるため、テスト用のユーザーアカウントを推奨します。これらはmuon本体を開発するための準備です。アプリ開発者向けの前提は第1節のままです。

```bash
export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
brew install node@24 autoconf automake libtool make ninja cmake coreutils
export PATH="$(brew --prefix node@24)/bin:$PATH"
if ! command -v sha256sum >/dev/null; then
  export PATH="$(brew --prefix coreutils)/libexec/gnubin:$PATH"
fi
unset GITHUB_ACTIONS MUON_TEST_MAC_MOCK_KEYCHAIN
sw_vers
uname -m
xcodebuild -version
xcrun --sdk macosx --show-sdk-version
git --version
node -p 'process.version + " " + process.arch'
npm --version
command -v gmake sha256sum cmake ninja
```

分岐元はこの引き継ぎを追記する直前の `develop` のHEAD、`3b913588c9083627d9bb93585365cde6d2e319a3` です。第8段階までの変更をマージ済みです。この節はそのコミットに含まれないため、追記後のplan31を作業ツリーの外にも保存して渡してください。以下は新しいディレクトリで始める例です。各コマンドが失敗したら原因を解消してから次に進みます。

```bash
git clone --branch develop https://github.com/kekyo/muon-ui.git muon-ui-plan31
cd muon-ui-plan31
base=3b913588c9083627d9bb93585365cde6d2e319a3
git switch --create feature/plan31-2 "$base"
test "$(git rev-parse HEAD)" = "$base"
git submodule update --init --recursive
git status --short --branch
npm ci
```

以降のコマンドは指定がない限りリポジトリのルートで実行します。再開時にシェルを開き直したら、先に上記の環境変数と `base` を設定し直してください。`git switch feature/plan31-2` で既存のブランチに戻り、`git merge-base --is-ancestor "$base" HEAD` で分岐元を確認します。

Macを移る場合だけ、次の手順でローカルのコミットを引き継ぎます。

1. 元のMacで `git bundle create ../plan31-2.bundle feature/plan31-2` を実行し、ファイルを移行先のクローンの親ディレクトリにコピーします。
2. 移行先では `git switch --create` の代わりに `git fetch ../plan31-2.bundle feature/plan31-2:refs/heads/feature/plan31-2` を実行し、`git switch feature/plan31-2` で切り替えます。
3. 両方のMacで `git rev-parse HEAD` の結果が一致することを確認します。移行先で `git submodule update --init --recursive` と `npm ci` を実行します。

### 11.2 macOS版のビルドと動作確認

[Apple向けジョブ](../../../.github/workflows/apple.yml)のうち、手元のCPUに対応する処理を実行します。`uname -m` が `arm64` なら `target=macos-arm64`、`x86_64` なら `target=macos-amd64` です。Node.jsのCPU表示もそれぞれ `arm64`、`x64` であることを確かめます。

```bash
case "$(uname -m)" in
  arm64) target=macos-arm64 ;;
  x86_64) target=macos-amd64 ;;
esac
bash core/cef/build_macos.sh "$target"
bash core/apple/verify-runtime.sh macosx
bash core/apple/verify-services.sh macosx
bash core/apple/stage.sh "$target"
npm run build:js --workspace muon-plugin-sdk
npm run build:js --workspace muon-ui
npm exec --workspace muon-ui -- vitest run --project ui common-test/apple-build.test.ts
tar -C ui/dist -xzf ".run/apple/$target.tgz"
mac=$(mktemp -d)
npm pack --ignore-scripts --workspace muon-ui --pack-destination "$mac"
node core/apple/smoke.mjs "$target" "$mac"/muon-ui-*.tgz
bash sdk/scripts/check-apple-plugins.sh macos
plugins="$PWD/sdk/.build/apple-plugins/macos"
npm pack --ignore-scripts --workspace muon-plugin-sdk --pack-destination "$plugins"
node core/apple/smoke.mjs "$target" "$mac"/muon-ui-*.tgz "$plugins"/*.tgz
```

[動作確認スクリプト](../../../core/apple/smoke.mjs)はリポジトリ外に[Viteのサンプル](../../../core/apple/sample)をコピーし、手元のnpmアーカイブをインストールします。2回とも終了コードが0で、移動後のアプリ、開発起動、HMRの順に `Verified renderer` の値が1、1、2となり、アプリとHelperが終了することを確認します。2回目は `counter` と `echo` の呼び出し、Cのサービス、QuickJSのソース版とバイトコード版の結果も検査します。

手動確認にはログに表示された一時ディレクトリを使います。開発サーバーが停止していることを確かめて回線を切り、Finderから `Moved Sample.app` を起動してください。表示とファイルの読み書きを確認したら回線を戻します。

次にサンプルに入力欄やダイアログの操作を追加し、`muon.json` で試す機能だけを許可します。そのディレクトリで `npm run dev -- -- --muon-target=cef` を実行して、次の操作を試してください。

| 確認する操作 | 合格条件 |
| --- | --- |
| ウィンドウのリサイズ、再表示、終了、日本語の変換と確定、コピーと貼り付け | 描画と入力に欠落がなく、終了後にHelperやサービスホストが残らない |
| ファイルの選択、保存、キャンセル、通知の許可と拒否 | 結果を画面から判別できる。第4・8節の範囲で未実装の機能を実装し、対象外の操作には理由を表示する |
| DevToolsでの調査、Webの編集、権限の削除と再ビルド | 開発時に画面を調査でき、HMRが反映される。削除した権限での呼び出しは拒否される |

不具合や未実装の機能ごとにテストを追加して失敗を確認し、実装後に同じテストと該当するビルド、サンプルの実行を繰り返します。警告も調べて解消してください。`muon-ui` の `build:js` で `ui/dist` が初期化されるため、必ずその後でネイティブ部品を展開します。

各ステップの検証が通るたびに、変更内容に応じて `feat:`、`fix:`、`refactor:`、`chore:`、`doc:` を使い分けてコミットします。

### 11.3 macOS版の配布と作業の中断

分岐時点の[Apple向けの設定検査](../../../ui/apple/pack.ts)では署名の入力を確認できますが、[packの本体](../../../ui/common/pack.ts)は設定がそろっていても停止します。DMGとIPAの作成はこれから実装する作業です。

1. まずmacOS向けの処理を実装します。第4・7節の順序でプラグインやサービスを署名し、署名後のハッシュを設定に反映してから外側のアプリを署名します。CEFの各プロセスでHardened Runtimeに必要な権限を確認し、配布用ではCDPと開発サーバーへの接続を無効にします。
2. KeychainにDeveloper ID Application証明書と対応する秘密鍵を用意します。作業者Aが[公証用の認証情報を登録する手順](https://developer.apple.com/documentation/security/customizing-the-notarization-workflow)に従って `xcrun notarytool store-credentials muon-notary` を実行します。外部サンプルの `macos.signing.identity` と `macos.signing.notaryProfile` に署名者と登録名を設定します。
3. 作業者Aに対象のDMGをAppleの公証サービスへ送信してよいか確認します。承認後、外部サンプルのディレクトリに移って `npx muon pack --target macos --type dmg` を実行し、署名、DMG作成、[公証](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution)、チケットの添付まで進めます。`xcrun stapler validate` でDMGを、`codesign --verify --deep --strict` で中のアプリを検査します。

完了条件は、11.2の検証が通り、公証が受理され、別のMacでDMGから取り出したアプリを初回からオフラインで開けることです。再署名後にもプラグインとサービスを呼び出し、許可と拒否の結果を比較します。資格情報や別のMacが用意できない場合は、実施済みの範囲と不足しているものを作業者Aに伝え、未確認のまま次へ進みません。

macOSの結果と最後のコミットIDを報告し、次の案内を出して、ここで必ず作業を中断します。Simulatorでの検証を含め、iOSの作業はまだ始めません。

> macOS版の検証と実装が完了しました。ここで作業を中断します。次の11.4に沿って、テスト用iPhone、接続ケーブル、Apple Account、署名に使うチーム、Macと通信できるネットワークを準備してください。準備ができたら「iPhoneの準備が完了したので再開してください」とお知らせください。

### 11.4 作業者Aが中断中に行うiPhoneの準備

1. [Xcodeの対応表](https://developer.apple.com/xcode/system-requirements/)でiPhoneのiOSバージョンを確認します。Xcodeの「Settings」から[「Components」](https://developer.apple.com/documentation/xcode/downloading-and-installing-additional-xcode-components)を開き、iOSの開発環境とiPhone Simulator用のランタイムを追加します。
2. XcodeにApple Accountを登録します。iPhoneをケーブルで接続してMacを信頼し、Xcodeでペアリングを開始します。iPhoneの「設定」→「プライバシーとセキュリティ」で[デベロッパモード](https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device)を有効にし、再起動後に確認します。
3. [Xcodeの実機実行手順](https://developer.apple.com/documentation/xcode/running-your-app-on-simulated-or-physical-devices)に従い、別の小さなテストアプリでチームと固有のBundle IDを指定して開発署名と起動を確認します。配布検証用には配布方法に合う証明書、プロビジョニングプロファイルと端末登録を別途用意します。
4. MacとiPhoneを相互に通信できるテスト用LANにつなぎます。開発用TLS証明書の信頼とSafariのWeb Inspectorを設定できる端末を使います。準備が終わったら、作業者Aから再開を指示してください。

### 11.5 再開後のSimulatorでの確認

作業者Aから準備完了と再開の指示を受けたら、11.1の再開手順で `feature/plan31-2` に戻ります。Apple SiliconのMacで11.2を再実行し、同じHEADの `.run/apple/macos-arm64.tgz` を用意してください。

次のコマンドでSDKと実機を確認し、テスト専用のSimulatorを選びます。サンプルは `org.muon.sample` をインストールし直すため、同じIDで保存したデータが必要な環境は避けてください。

```bash
xcodebuild -showsdks
xcrun devicectl list devices
xcrun simctl list devices available
MUON_SIMULATOR=$(node core/apple/select-simulator.mjs)
echo "$MUON_SIMULATOR"
```

表示されたIDがテスト用と異なる場合は `MUON_SIMULATOR` に一覧から選んだIDを設定し直します。`iphoneos` のテストはリンクまでです。実機での実行結果は11.6で記録します。

```bash
export MUON_SIMULATOR
xcrun simctl bootstatus "$MUON_SIMULATOR" -b
bash core/apple/verify-runtime.sh iphoneos
bash core/apple/verify-runtime.sh iphonesimulator
bash core/apple/build-ios.sh
bash core/apple/verify-services.sh iphonesimulator
bash core/apple/stage.sh ios
npm run build:js --workspace muon-plugin-sdk
npm run build:js --workspace muon-ui
npm exec --workspace muon-ui -- vitest run --project ui common-test/apple-
npm exec --workspace muon-plugin-sdk -- vitest run test/apple.test.ts
tar -C ui/dist -xzf .run/apple/ios.tgz
ios=$(mktemp -d)
npm pack --ignore-scripts --workspace muon-ui --pack-destination "$ios"
node core/apple/smoke.mjs ios "$ios"/muon-ui-*.tgz
bash sdk/scripts/check-apple-plugins.sh ios
plugins="$PWD/sdk/.build/apple-plugins/ios"
npm pack --ignore-scripts --workspace muon-plugin-sdk --pack-destination "$plugins"
node core/apple/smoke.mjs ios "$ios"/muon-ui-*.tgz "$plugins"/*.tgz
tar -C ui/dist -xzf .run/apple/macos-arm64.tgz
both=$(mktemp -d)
npm pack --ignore-scripts --workspace muon-ui --pack-destination "$both"
node core/apple/smoke.mjs ios "$both"/muon-ui-*.tgz "$plugins"/*.tgz
unset MUON_SIMULATOR
```

iOS単独のnpmアーカイブでは権限を削除した後の再インストールと読み出しの拒否を確認します。MacのCEFも収めたアーカイブではFilesからファイルを往復できることを確認します。両方でHMR、中断・復帰、プラグインとサービスの呼び出しが通れば、実機の作業に進めます。

### 11.6 iPhone実機での実装と配布

分岐時点の[ビルドと起動](../../../ui/apple/ios.ts)と[Files](../../../ui/apple/files.ts)はSimulator向けです。以下の実機での動作を順に実装し、各項目でnpmアーカイブを作り直します。検証用のCLIはリポジトリ外のサンプルにそのアーカイブをインストールして実行してください。生成したXcodeプロジェクトを手作業で修正する手順は残しません。

1. `xcrun devicectl` でペアリング済み端末の列挙、選択、再選択、インストール、起動を実装します。サンプルの `ios.bundleId` をテスト用の固有IDに変更し、`ios.signing.teamId` と `ios.signing.style` を設定します。実機を選んで `npx muon build --target ios` を実行し、`iphoneos` と `ios-arm64` 用の部品を使った開発署名済みのアプリが起動することを確認します。
2. [サンプルのVite設定](../../../core/apple/sample/vite.config.js)は `127.0.0.1`、[開発起動処理](../../../ui/apple/build.ts)はローカルURLを使います。iPhoneから到達できるMacのアドレスを選べるようにします。`npm run dev -- -- --muon-target=ios` で実機を起動し、ローカルネットワークの許可、TLS、HMR用WebSocket、Safariからの調査を確認します。Webの編集では再インストールせず、権限、署名、ネイティブ部品の変更時には再ビルドします。
3. WKWebViewで同梱アセットをオフライン表示し、許可した通信と不正なオリジンからの呼び出しの拒否を確かめます。バイナリの転送量、所要時間、メモリ使用量を記録します。署名済みのアプリでFFIコールバックを繰り返し、11.2と同じプラグインとサービスを呼び出してください。中断・復帰後とプロセス終了後の再起動時にも結果を比較します。
4. `npx muon files --target ios` で実機のアプリのファイルを一覧表示し、取得と転送を試します。端末や署名の制限で操作できない場合は画面に理由を表示します。
5. `ios.exportMethod` に応じて `npx muon pack --target ios --type ipa` から `.xcarchive` とIPAを作れるようにします。手動署名では `ios.signing.provisioningProfile` も指定します。例えば[登録済み端末への配布](https://developer.apple.com/documentation/xcode/distributing-apps-to-your-development-devices)なら `release-testing` を選びます。App Store Connectへの送信や公開は行いません。

完了条件は開発起動から配布用アプリの実機へのインストールまでを再現し、再署名後もプラグインとサービスが動作することです。開発用の署名、接続許可、証明書設定、Web InspectorとFilesの開発機能が配布物に残っていないことを検査します。署名や端末の制約で確認できない項目は、原因を作業者Aに伝えて解消してから再検証します。

### 11.7 最終確認とPR作成の承認

最後の変更をコミットしたら、そのHEADで11.5を冒頭のmacOS版の再ビルドからやり直します。`"$both"` にある `muon-ui` を新しいViteプロジェクトに導入し、同じプロジェクトでmacOSとiPhoneの開発起動、ビルド、パッケージ作成を再現してください。第1節の設定とCLIだけで作業できることが条件です。

機種、OS、CPU、Xcode、SDK、実行コマンドと結果、署名と公証の検査結果をまとめます。秘密鍵、認証情報、端末ID、生ログ、ビルド成果物はコミットにもPRにも含めません。

手元で実施できないCPUやLinux・Windows・Androidを含む第8段階の統合検証とテスト一式は、対象と再現手順を明記して対応ホストを持つ担当者に引き継ぎます。作業者AはCIを手動で起動しません。未実施の項目は第10節の全体の完了判定に残します。

```bash
git status --short --branch
git log --oneline "$base"..HEAD
git diff --check "$base"...HEAD
git diff --stat "$base"...HEAD
git rev-parse HEAD
```

作業ツリーがクリーンで、両OSの完了条件を満たしたら、コミット一覧、差分、検証結果、未実施の項目、送信先を作業者Aに示します。現在の[CI設定](../../../.github/workflows/ci.yml)ではpushやPRでジョブが自動起動する可能性も伝えてください。

> この内容で、作業者Aの個人フォークへ `feature/plan31-2` をpushし、`kekyo/muon-ui` の `develop` 向けにPRを作成してよいですか。フォークがなければ作成してよいですか。

明示的な承認があるまで待ちます。作業者Aが承認しなかった場合はローカルのコミットを保持したまま終了してください。

承認後はGitHub CLIを用意し、`gh auth login` で作業者Aのアカウントにログインします。GitHubで[個人フォーク](https://docs.github.com/en/pull-requests/how-tos/create-pull-requests/creating-a-pull-request-from-a-fork)を用意し、Gitからそのフォークに書き込めることを確認してください。次はフォーク名が `muon-ui` の場合です。`plan31-fork` を登録済みならURLを確認し、追加の行を省きます。PRのタイトルと本文は英語で書き、本文を `../plan31-2-pr.md` に保存します。

```bash
gh auth status
owner=$(gh api user --jq .login)
git remote add plan31-fork "https://github.com/$owner/muon-ui.git"
git remote get-url plan31-fork
git push --set-upstream plan31-fork feature/plan31-2
gh pr create --repo kekyo/muon-ui --base develop \
  --head "$owner:feature/plan31-2" \
  --title "Complete macOS and iPhone support for plan31" \
  --body-file ../plan31-2-pr.md
```

[PR作成コマンド](https://cli.github.com/manual/gh_pr_create)が返したURLを開き、送信元、対象ブランチ、先頭コミットが承認内容と一致することを確認します。作業者AにURLとコミットIDを報告して終了します。権限不足などで作成できなければローカルのブランチを保持し、未完了の操作と原因を伝えます。強制pushやマージは行いません。
