# muon Viteプラグインリファレンス

Androidだけをビルドするには `build.targets: ['android']` を指定します。simpleモードでは`pluginAccess: false`を使い、validateモードでは許可するimport元と関数を設定してください。開発環境の準備、`build.android`とvirtual moduleの対応範囲は[Androidアプリのビルド・配布](./android.md)を参照してください。

muon Viteプラグインの引数 `options` は省略可能で、省略時は開発起動と配布用ビルドのどちらも既定動作を使用します。

```ts
import { defineConfig } from 'vite';
import muon from 'muon-ui/vite';

export default defineConfig({
  plugins: [
    muon({  // muon Viteプラグインのオプション
      build: {
        targets: ['linux-amd64', 'windows-amd64'],
        outputRoot: 'release',
        appName: 'my-app',
      },
    }),
  ],
});
```

## rootキー

| キー             | 型                    | 既定値                      | 概要                                                                 |
| :--------------- | :-------------------- | :-------------------------- | :------------------------------------------------------------------- |
| `muonPath`       | `string`              | 同梱muonランタイム          | 開発起動で使用するmuon-coreランタイムディレクトリです。              |
| `cefPath`        | `string`              | muon-builderの自動取得      | 開発起動で使用するCEFディレクトリ、またはCEF archive rootです。      |
| `stagePath`      | `string`              | `".muon/<public-target>"`   | 開発起動用にmuonランタイムを配置するディレクトリです。               |
| `open` | `boolean` | `true` | `false` でViteサーバーだけを起動します。 |
| `enableDebugger` | `boolean`             | `true`                      | デスクトップではCDPとデバッグ用キー操作、AndroidではWebViewへのCDP転送と `d` キーを有効にします。 |
| `allowInsecureLocalhost` | `boolean` | `muon.json`、次に `false` | 開発起動時にlocalhostの無効なHTTPS証明書エラーを無視するかを上書きします。 |
| `exitWithServer` | `boolean`             | `true`                      | muon-coreの終了や起動失敗に合わせてVite dev serverも終了するかどうかです。 |
| `dev`            | `object`              | `{}`                        | Vite開発起動のmuonプロセスだけに適用する上書き設定です。             |
| `pluginAccess`   | `false \| object`     | `muon.json` の `plugin` 設定 | プラグインAPIの露出方式とvirtual module importの上書き設定です。     |
| `build`          | `boolean \| object`   | `true`                      | `vite build` 後に配布用ディレクトリを生成するかどうか、または生成時のオプションです。 |

- `muonPath`, `cefPath`, `stagePath`, `open`, `enableDebugger`, `allowInsecureLocalhost`, `exitWithServer` は `vite dev` に影響します。
  `muon run` は `muonPath`, `cefPath`, `stagePath`, `enableDebugger`, `allowInsecureLocalhost` と `build.configPath` を読み取り、 `open` と `exitWithServer` は無視します。
  `vite build` ではこれらの開発起動用オプションは無視されます。
- `build: false` は、`--assets` を省略した `muon run` のVite-backed起動ではエラーになります。
  `--assets` を明示した場合はVite-backed起動を使用しないため、指定アセットを従来どおり起動します。
- `muonPath`, `cefPath`, `stagePath` に相対パスを指定した場合は、Vite project rootからの相対パスとして解決されます。
- `muonPath` を省略した場合は、インストール済みのmuonパッケージに同梱された `runtime/<public-target>` を使用します。
- `cefPath` を省略した場合は、muon-builderが `muonPath` のランタイム情報を元に、テスト済みのCEF artifactをダウンロードしてキャッシュします。
- デスクトップアプリにNode.jsサービスを定義すると、`vite dev`はCEFとともに、そのサービスに必要なNode.jsランタイムを準備します。
- `stagePath` を省略した場合は、Vite project root配下の `.muon/<public-target>` が使用されます。
- デスクトップで `enableDebugger` を有効にした場合、開発起動用の上書き設定でCDPが有効化され、muon DevToolsを `F12` で開き、muonを `Ctrl+F12` でリサイクル再起動できるようになります。
  配布ビルドでmuon DevToolsを有効化したい場合は、Viteプラグイン引数ではなく `muon.json` の `cdp` や `browser.keybind` を設定します。
- `allowInsecureLocalhost` を指定した場合、その値をプロジェクトの `muon.json` より後に読み込む開発用生成configの `network.localAccess.allowInsecureLocalhost` へ書き込みます。
  `vite dev` での優先順位は、明示したViteプラグインオプション、`muon.json`、`false` の順です。
  `muon run` では、`--allow-insecure-localhost` がViteプラグインオプションより優先されます。
  `vite build` はViteプラグインオプションを無視し、配布用ビルドでは `muon.json` から埋め込まれた値を使用します。
- デスクトップだけを起動し、`exitWithServer` を省略または `true` にした場合、muon-coreが通常終了するとVite dev serverも終了します。
  muonのリサイクル再起動ではVite dev serverは終了しません。
- muon-coreの起動に失敗した場合や、終了コード88以外の非ゼロ終了、シグナルによる終了が発生した場合は、Viteのログに終了理由を表示します。実行ファイルを起動できた場合は、そのパスと標準出力・標準エラーの末尾も表示します。保持する診断出力は合計64 KiBまでです。
  既定ではViteも終了し、CLIの終了コードは1になります。すでに非ゼロの終了コードが設定されている場合は、その値を維持します。
- `exitWithServer: false` の場合も異常終了の診断を表示しますが、Viteは起動を続け、CLIの終了コードは変更しません。
  Vite側から停止した場合はmuonも停止し、通常の停止として扱います。

## devキー

`dev.target` で開発時の起動先を選べます。`'cef'` はPCのデスクトップアプリ、`'android'` はAndroid端末です。
省略すると、`build.targets` がAndroidだけの場合にAndroidを起動します。デスクトップとAndroidを両方指定した場合や `build.targets` を省略した場合は、デスクトップで起動します。

今回だけ起動先を変えるには、Viteの `--` より後ろに `--muon-target=android` または `--muon-target=cef` を指定します。コマンドラインの指定が `dev.target` や `dev.targets` より優先されます。
次は `package.json` の `dev` スクリプトが `vite` の場合に、Androidを起動する例です。

```bash
npm run dev -- -- --muon-target=android
```

両方を同時に起動するには `dev.targets` を使います。`dev.target` との併用はできません。次の例ではデスクトップとAndroid端末2台で開発します。

```ts
muon({
  dev: {
    targets: ['cef', 'android'],
    android: { serial: ['SERIAL_NUMBER', 'emulator-5554'] },
  },
})
```

デスクトップとAndroidでは別々のViteサーバーを使います。既定のポートは順に5173と5174です。
複数のAndroid端末は同じサーバーから更新を受け取り、画面の状態は端末ごとに保持します。デスクトップを閉じてもAndroidの開発は続きます。
配布用の `vite build` ではデスクトップとAndroidを一度にビルドできます。

`dev.android.serial` には `adb devices -l` で確認した端末のシリアル番号を文字列または配列で指定します。
仮想デバイス（AVD）を名前で指定するときは `dev.android.avd` を使います。`serial` と `avd` は併用できません。

```ts
muon({ dev: { target: 'android', android: { avd: 'Pixel_6' } } })
```

どちらも省略した場合は環境変数 `ANDROID_SERIAL` を使い、未設定なら接続中の端末から選びます。
接続中の端末もなければ、アプリに対応するAVDが起動します。
今回だけ名前を指定する `--muon-avd` と、前回の選択を変更する `--muon-select-device` の使い方は[実機やエミュレーターで開発する](./android.md#実機やエミュレーターで開発する)を参照してください。

開発用アプリIDの既定値は通常版のIDに `.dev` を付けたものです。外部サービスへの登録などで別のIDが必要なら `dev.android.applicationId` を指定してください。

ターミナルで `d` を実行したときに開く[WebViewのDevTools](muon-devtools.md#android)は、`dev.android.devtools` で選べます。
既定値はCEF内蔵のDevToolsを使う `"cef"` です。
`"external"` を選ぶと、WebViewが指定したDevToolsを外部ブラウザーで開きます。ブラウザーの実行ファイルは環境変数 `BROWSER` で指定でき、既定値は `google-chrome` です。

`dev.config` は、`vite dev` で起動するmuonプロセスだけにアプリケーション `config` の値を渡します。
`muon.json` に同じキーがあれば値を上書きし、なければ追加します。Androidでは開発用APKにこの設定を含めます。

```ts
import { defineConfig } from "vite";
import muon from "muon-ui/vite";

export default defineConfig({
  server: {
    proxy: {
      "/api": {
        target: "http://127.0.0.1:5000",
      },
    },
  },
  plugins: [
    muon({
      dev: {
        config: {
          apiBaseUrl: "/api",
        },
      },
    }),
  ],
});
```

```json
{
  "config": {
    "apiBaseUrl": "https://api.example.com"
  }
}
```

アプリケーションコードは、`muon.environments.getConfigValues()` で選択された値を取得します。
`dev.config` は `vite build`、`muon run`、配布物、インストール後のパッケージでは無視され、これらの起動形式では通常の `muon.json` の値を使用します。
`dev.config` の値はすべて文字列で、rendererコードから参照できるため、秘密情報を含めないで下さい。

## Viteサーバーのみを起動する

muonを起動せず、通常のVite dev serverのみを起動する場合は、Viteの引数終端を表す `--` より後ろに `--no-muon` を指定します。

```console
vite dev -- --no-muon
```

ポートなどのViteオプションは `--` より前に指定します。`--` より後ろの引数はViteオプションとして解釈されません。

```console
vite dev --port 3000 -- --no-muon
```

`--no-muon` は `vite dev` の開発用ランタイム準備とmuon起動のみを無効化し、`muon({ open: true })` よりも優先されます。virtual module、watch設定、muon設定の読み込みなど、muon Viteプラグインのその他の機能は有効なままで、`.gitignore` のmuon出力項目も更新されます。`vite build` の動作には影響しません。

`package.json` のscriptが `"dev": "vite dev"` の場合、npmからはViteへ引数終端も渡すため、次のように実行します。

```console
npm run dev -- -- --no-muon
```

Viteサーバーのみを起動するscriptを用意する場合は、引数終端をscript側に含められます。

```json
{
  "scripts": {
    "dev:vite": "vite dev --"
  }
}
```

```console
npm run dev:vite -- --no-muon
```

## pluginAccessキー

`pluginAccess` は、`muon.json` の `plugin` 設定と同じ形で、Vite側から一部を上書きするための設定です。
省略した場合は `muon.json` の `plugin` 設定をそのまま使用し、`plugin.mode` の省略時は `"validate"` として扱います。
`validate`モードでは`window.muon`を公開せず、許可したvirtual moduleをimportして関数を呼び出します。import元の検査はビルド時に行い、ネイティブ側ではcapabilityと許可関数を検査します。同じページ内でcapabilityを取得した別のコードからの呼出しは防ぎません。
Androidでもvalidateモードを使えます。外部プラグインにはABI別ライブラリとメタデータが必要です。ページ条件と対応関数にはAndroid固有の制約があります。[Androidの設定](./android.md#validateモードでimportする)

```ts
muon({
  pluginAccess: {
    mode: "validate",
    pages: ["asset://main/**"],
    plugins: [
      {
        name: "internal",
        imports: [
          {
            sources: ["src/native/**"],
            allow: ["muon.executor.spawn"],
          },
          {
            packages: ["@example/trusted-muon-helper"],
            allow: ["muon.executor.spawn"],
          },
        ],
      },
    ],
  },
});
```

| キー                         | 型                            | 既定値                 | 概要                                                                              |
| :--------------------------- | :---------------------------- | :--------------------- | :-------------------------------------------------------------------------------- |
| `mode`                       | `"validate" \| "simple"`      | `plugin.mode`          | プラグイン名前空間や関数の露出方式です。                                          |
| `pages`                      | `readonly string[]`           | `plugin.pages`         | プラグイン名前空間や関数をページから参照可能にするURLのリストです。               |
| `plugins`                    | `readonly object[]`           | `plugin.plugins`       | 有効化するプラグインとimport許可のリストです。                                    |
| `plugins[].name`             | `string`                      | なし                   | 有効化するプラグイン名です。                                                      |
| `plugins[].allow`            | `readonly string[]`           | なし                   | `simple` モードで公開する関数パスの許可リストです。                               |
| `plugins[].imports`          | `readonly object[]`           | なし                   | `validate` モードで使用するimporterごとのcapability import許可リストです。        |
| `plugins[].imports[].sources`  | `readonly string[]`         | なし                   | Vite project rootからの相対importerパスglobです。                                  |
| `plugins[].imports[].packages` | `readonly string[]`         | なし                   | importerが属するNPMパッケージ名の完全一致リストです。                             |
| `plugins[].imports[].allow`    | `readonly string[]`         | なし                   | そのimporterに許可するプラグイン関数パスglobです。                                |

- 各項目は、`muon.json` の `plugin` と同様です。未定義の既定値は、`muon.json` の各項目にフォールバックします。

## buildキー

`build` に `false` を指定すると、Viteの通常ビルドだけを実行し、muon配布用ディレクトリの生成を無効化します。
この状態では `muon build` と `muon pack` もエラーになり、配布用ビルドは行われません。
`build` にオブジェクトを指定すると、 `vite build` 後のmuon配布用ビルドに追加オプションを渡せます。
`build` に `true` を指定した場合、または省略した場合は、 `{}` 相当として扱われます。

Node.jsサービスを定義すると、`muon build`と`muon pack`はサービスのコードと実行時の依存パッケージを収録します。配布用ランチャーは起動時に、各サービスのバージョン条件を満たすNode.jsを準備します。[サービスの設定](./services.md)

| キー               | 型                  | 既定値                         | 概要                                                                            |
| :----------------- | :------------------ | :----------------------------- | :------------------------------------------------------------------------------ |
| `targets`          | `readonly string[]` | 全ターゲット                   | ビルド対象の公開ターゲットIDのリストです。                                      |
| `allTargets`       | `boolean`           | `targets` 省略時は `true` 相当 | すべてのデスクトップ向けにビルドし、Android SDKがあればAndroidも含めます。 |
| `appName`          | `string`            | `package.json` の `name`      | アプリケーションランチャーのファイル名です。                                    |
| `appId`            | `string`            | `package.json` の `name`      | ランタイムアプリ識別子のbase IDです。Windowsターゲットでは `<appId>.<arch>` が埋め込まれます。 |
| `outputRoot`       | `string`            | `"."`                          | `dist-muon/linux-amd64/` のようなターゲット別出力ディレクトリを作成する親ディレクトリです。 |
| `configPath`       | `string`            | 自動探索                       | ランタイムとランチャーに埋め込むmuon設定ファイルです。                          |
| `iconPath`         | `string`            | `muon.json`またはmuon既定アイコン | 静的アプリアイコンとして使うPNGファイルです。                                |
| `distributionFiles` | `readonly string[]` | `package.json` の `files`        | 配布ディレクトリ直下へ追加コピーするファイルリストです。                    |
| `includeCef` | `boolean` | `false` | デスクトップ版に[初回起動用のCEF](./cef-download-and-update.md)を同梱します。 |
| `windowsResource`  | `object`            | `windows.resource`             | Windows launcherとNSIS installer/uninstallerに埋め込むresource metadataです。   |
| `windowsCodeSigning` | `object \| false`  | `windows.codeSigning`          | Windows実行ファイルに対する外部コードサイニングコマンドです。              |
| `linuxDesktop`     | `object`            | `linux.desktop`                | Linux desktop entryとicon用metadataです。                                      |
| `packageDirectory` | `string`            | インストール済みmuonパッケージ | `runtime/` と `native/` を含むmuonパッケージディレクトリです。                  |

- `targets` と `allTargets` を両方省略すると、すべてのデスクトップ向けにビルドし、Android SDKが見つかればAndroidも含めます。
  `allTargets: true` は `targets` よりも優先されます。`targets` を省略して `allTargets: false` を設定すると、ビルドを実行するPCだけが対象です。
  `targets` には `linux-amd64`, `linux-armhf`, `linux-arm64`, `windows-i686`, `windows-amd64`, `android` のいずれかを指定出来ます。
- `appName` を省略した場合は、 `package.json` にある `name` から生成します。
  `name` が存在しない場合は `muon-app` を使用します。
  scope付きパッケージ名ではscopeを除いた名前を使用し、ランチャー名として使えない文字は `-` に正規化されます。
  Windowsターゲットでは `.exe` が自動的に付与されます。
- `appId` を省略した場合も、 `package.json` にある `name` からbase IDを生成します。
  `@scope/name` は `scope.name` になり、その他の使用できない文字は `-` に正規化されます。
  Linuxターゲットでは生成された値をそのまま `launcher.appId` として `muon-core` とランチャーに埋め込みます。
  Windowsターゲットでは `windows-amd64` に `<appId>.amd64`、`windows-i686` に `<appId>.i686` を埋め込みます。
- `outputRoot` と `configPath` に相対パスを指定した場合は、Vite project rootからの相対パスとして解決されます。
  `configPath` を省略した場合は、Vite project rootから `muon.json5`, `muon.jsonc`, `muon.json` の順に探索します。
  設定ファイルが存在しない場合は `{}` 相当として扱います。
- `iconPath` は Vite project rootからの相対パスとして解決されます。
  `windowsResource.iconPath` と `linuxDesktop.iconPath` は、それぞれのターゲットだけに適用されるoverrideです。
- `distributionFiles` を省略した場合は、 `package.json` にある `files` を候補リストとして使用します。
  指定した場合は、 `package.json` の `files` より優先され、空配列は追加ファイルなしとして扱われます。
  候補パスは相対パスだけを受け付け、絶対パスは使用できません。
  コピーされるのは通常ファイルのみで、コピー先はターゲット別配布ディレクトリ直下の `basename` です。
  ディレクトリ、glob、npm の暗黙include/excludeは展開しません。
  `asset.sourcePath` として解決されたパス配下、`node_modules`、`.git`、出力先配布ディレクトリ配下は除外されます。
  同じ `basename` へコピーされる候補が複数ある場合はエラーになります。
- デスクトップ版をViteプラグインでビルドすると、Viteの `build.outDir` がアセット元として使用され、ZIP内のアセットには `main/` プレフィックスが付きます。
  そのため、ビルド後のアセットは `asset://main/` から参照出来ます。
- `windowsResource` は `muon.json` の `windows.resource` と同じキーを受け付け、CLIの `--windows-*` オプションと同じ優先度で扱われます。
- `windowsCodeSigning` は `muon.json` の `windows.codeSigning` と同じキーを受け付け、`false` を指定すると `muon.json` の署名設定を無効化します。
- `linuxDesktop` は `muon.json` の `linux.desktop` と同じキーを受け付け、CLIの `--linux-*` オプションと同じ優先度で扱われます。

> 注釈: `packageDirectory` については、テストやパッケージ検証向けの引数です。
> 解説は省略します。

## AppImageの生成

`vite build`では配布用ディレクトリを生成します。Linux向けの単一実行ファイルであるAppImageを生成する場合は、プロジェクトのルートで次のコマンドを実行してください。

```bash
npx muon pack --type appimage --target linux-amd64
```

`muon pack`は`vite.config.*`のmuon設定を読み取り、ViteビルドからAppImage生成まで実行します。事前の`vite build`は不要です。配布形式はCLIの`--type`で指定します。Viteプラグインには配布形式を指定する`type`や`pack`オプションはありません。

npmスクリプトに登録する場合は、`package.json`の`scripts`へ次の項目を追加してください。

```json
{
  "scripts": {
    "pack:appimage": "muon pack --type appimage --target linux-amd64"
  }
}
```

`npm run pack:appimage`で実行できます。出力先やARM向けの指定、必要なツールは[AppImageの作成と実行](./muon-cli-advanced-topics.md#appimageの作成と実行)を参照してください。
