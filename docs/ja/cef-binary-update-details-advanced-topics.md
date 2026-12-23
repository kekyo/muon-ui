# CEFバイナリ更新の詳細 (Advanced Topics)

デスクトップ版ではアプリの起動に必要なCEFと、次回の起動に使う更新版を別々に準備します。
実行中のCEFは切り替わりません。アプリを終了するタイミングは、利用者やアプリが決められます。

## 初回起動と更新の設定

初回にCEFをダウンロードせずに起動するには、[配布用ビルド](./muon-cli-advanced-topics.md#配布用ビルド)で `--include-cef` を指定します。
ビルド時にmuon-coreが検証に使ったバージョン（参照版）の実行用ファイルを同梱します。
同梱しない場合は、初回の起動時に参照版をキャッシュから取得し、なければダウンロードします。
Node.jsサービスが必要なアプリでは、Node.jsの準備に別途通信が必要な場合があります。

同梱の有無にかかわらず、`muon.json` の `launcher` で更新先と自動処理の範囲を選べます。
次の設定では、最初の画面が開いた後に同じメジャーバージョンの更新を準備し、アプリが適用を予約するまで待ちます。

```json
{
  "launcher": {
    "defaultVersionPolicy": "same-major-latest",
    "cefUpdateMode": "prepare-only"
  }
}
```

### どのバージョンを使うか

| 選択方針 | 更新先 |
| --- | --- |
| `tested`（既定） | 参照版に固定します。参照版を実行中は `pinned` になり、定期的な更新確認を停止します。 |
| `same-major-latest` | 参照版と同じメジャーバージョンの安定版から、新しい候補を探します。 |
| `compat-latest` | メジャーバージョンをまたいで新しい安定版を探します。 |
| `exact` | [setSettings()](./muon-built-in-plugin-reference.md#muonlauncher名前空間) で `cefVersionPolicy` と `cefExactVersion` を指定し、指定版に固定します。 |

更新候補には対象OSとCPUに合うminimal版を使います。カタログに候補があっても、互換性が確認できるのはダウンロード後です。
参照版以外は、対象OSについてmuon-coreが要求するCEF API番号とハッシュを照合します。互換性を確認できない場合は現在のCEFを使い続けます。

### どこまで自動で進めるか

| `cefUpdateMode` | カタログを確認 | ダウンロード、検証、展開 | 次回起動時の適用を予約 |
| --- | --- | --- | --- |
| `auto`（既定） | 自動 | 自動 | 自動 |
| `prepare-only` | 自動 | 自動 | アプリが予約 |
| `check-only` | 自動 | アプリが開始 | アプリが予約 |
| `manual` | アプリが開始 | アプリが開始 | アプリが予約 |

アプリが利用者に尋ねるタイミングに合わせてモードを選んでください。
ダウンロード前に容量を示す場合は `check-only`、準備完了後に再起動を案内する場合は `prepare-only` が使えます。
[muon.launcherの操作例](./muon-built-in-plugin-reference.md#muonlauncher名前空間)では、ファイルを保存した後に確認ダイアログを表示します。

`getCefUpdateState()` が返す `phase` が `available` ならダウンロードを開始できます。
`ready` なら展開まで完了しています。予約を見送ると、再起動しても現在のCEFを使います。
`scheduled` なら適用予約を保存済みです。画面や常駐サービスがランタイムを使用中の場合は、`blockedReason` が `in-use` になり、交換を次回以降に延期します。

更新後は `currentVersion` と `lastActivation` で結果を確認できます。
`applied` は指定した候補が起動したこと、`rolled-back` は旧版に戻したこと、`failed` は適用に失敗したことを示します。
プロファイルやサービスのデータは切り替え前の状態には戻りません。

`muon.json` を `muon embed-config` で実行ファイルに埋め込む場合、`launcher.defaultVersionPolicy` と `launcher.cefUpdateMode` を `muon-launcher` 起動時にも有効にするには、`muon-core` だけでなく最終的に起動する `muon-launcher` 実行ファイルも指定してください。

```bash
muon embed-config \
  --runtime-path ./dist/runtime/linux-amd64 \
  --launcher-path ./myapp \
  --config ./muon.json
```

## カタログ、バージョン選択、キャッシュ

CEFの自動確認の間隔は `catalogRefreshIntervalSeconds` で指定します。既定値は7日間（604800秒）です。
`0` を指定すると間隔による自動確認を停止します。手動で確認するには `checkCefUpdate()` を呼びます。
CEFの更新に失敗しても実行中のアプリは使い続けられます。

Node.jsサービスを使う場合は、対象プラットフォーム向けの公式リリースから、各サービスの`engines.node`とmuonの対応範囲をすべて満たすものを選びます。[Node.jsの公式リリース一覧](https://nodejs.org/dist/index.json)
どのサービスも`engines.node`を指定していなければ、条件に合う最新のLTSを使います。該当するLTSがなければ準備は失敗します。
いずれかのサービスが`engines.node`を指定している場合も、条件に合う最新のLTSを優先します。該当するLTSがなければ、条件を満たす全リリースから最新のものを選びます。

取得したファイルは共有キャッシュに保存します。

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

CEFアーカイブは外部CEFカタログが提供するSHA1とサイズで検証します。
Node.jsアーカイブはリリースごとの公式 `SHASUMS256.txt` から対象ファイル名に対応する値を一つだけ選び、SHA-256で検証します。
プラグイン、muonが生成するアセットアーカイブ、launcher準備状態の整合性検証にもSHA-256を使用します。

次回起動用のCEFは通常は `runtime/` の隣の `cef-update/` に、ポータブル版では展開先直下の `cef-update/` に保存します。
準備が完了した後は共有キャッシュを削除してもオフラインで適用できます。
`MUON_CEF_CATALOG_URL` で指定した取得元を変更した場合は、以前の候補や予約を使いません。

テストやミラー運用では、`MUON_CEF_CATALOG_URL` 環境変数でカタログファイルのURLを上書き出来ます。artifactのURLはカタログURLと同じディレクトリを基準に解決されます。
Node.jsでは `MUON_NODE_DIST_URL` で既定の `https://nodejs.org/dist` を上書き出来ます。`index.json`、各バージョンの `SHASUMS256.txt`、アーカイブはこのURLを基準に解決されます。

## ランチャー状態と更新要求

`muon-launcher.ini` はランチャーが管理します。設定の変更には `setSettings()` を使ってください。以下は各セクションに保存される設定の例です。

```ini
[runtime]
catalogRefreshIntervalSeconds=604800

[cef]
versionPolicy=same-major-latest
updateMode=prepare-only
lastCatalogUpdateUnix=0

[node]
lastCatalogUpdateUnix=0

[update]
requested=false
requestedAtUnix=0
```

`triggerUpdate()` を呼ぶと、次回起動時のカタログ更新要求が保存されます。
Node.jsのカタログはサービスに必要な場合だけ起動前に、CEFのカタログは画面が開いてから更新します。
`manual` でも明示的な要求は処理します。ダウンロードと適用予約は更新モードに従います。
同じ要求について、対象のカタログをすべて更新できた時点で要求を消します。古いカタログを再利用した場合は要求が残ります。

## ランタイムの配置

実行時の準備では配布元distとCEFをruntimeへ配置し、Node.jsが必要なら公式アーカイブから `runtimes/node/LICENSE` と `runtimes/node/bin/node`（Windowsでは `node.exe`）だけを配置します。
npm、Corepack、その他のNode.jsアーカイブ内ファイルは配置しません。
`muon-core` のビルド時には同じCEF preparerを使って `core/cef/.cef/` にビルド用のCEFツリーを展開します。

準備済みruntimeには `.muon-runtime-ready.json` があり、配布元muon、CEF、Node.jsアーカイブに対応するSHA-256 fingerprintを保持します。
Node.jsが不要な場合のNode.js fingerprintなど、適用されない構成要素には64桁の`0`からなるsentinelを使用します。ポータブル配布物のin-place準備では、配布元muonのfingerprintにも同じsentinelを使用します。
fingerprintが一致するruntimeは再利用されます。

通常のステージングでruntime内容を更新する場合は、muonファイル、CEF、Node.js、`muon-launcher.ini`、ready markerを一時ディレクトリへすべて書き込み、その候補が完成してからruntimeディレクトリとして公開します。fingerprintが一致する場合は既存runtimeを再利用し、launcher状態だけをatomicに置き換えます。
ポータブル配布物のin-place準備では、変更前に既存ready markerを無効化し、CEFとNode.jsの配置およびlauncher状態の保存がすべて成功してから新しいmarkerを公開します。
したがって、準備途中のruntimeや状態だけが先行したruntimeはreadyとして扱われません。

## setuid方式のdeb

`--linux-sandbox setuid` で作成したdebでは、すべてのユーザーがシステムのランタイムを共有します。
ページからのCEF更新操作は `unsupported` です。管理者が定期処理を設定しない場合は、初回の準備後も起動時に更新の確認を待つ場合があります。

管理者が定期処理を使う場合は、初回起動後に次の手順で設定できます。
以下はパッケージ名が `sample-app`、ターゲットが `linux-amd64` の場合です。

1. 管理者が `/var/lib/muon/apps/sample-app/linux-amd64/scheduled` をroot所有、権限 `0700` で作成します。
2. 管理者の定期処理から、rootとして `/usr/lib/sample-app/dist-muon/linux-amd64/muon-runtime-helper` を引数なしで実行します。インストール済みの設定に従って更新版を準備します。
3. 次回の起動時にhelperが候補を再検証し、どのユーザーも利用していない場合に切り替えます。

helperは一般ユーザーのキャッシュや環境変数を参照しません。定期処理を停止する場合は、準備済みの候補を処理したうえで管理者が `scheduled` ディレクトリを取り除くと、起動時の確認に戻ります。
