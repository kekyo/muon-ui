# CEFのダウンロードと更新

デスクトップ版のmuonではアプリを再配布せずにCEFを更新できます。
配布物を小さくしたい場合は既定の設定でビルドします。利用者が初めて起動するときにランチャーがCEFを取得します。

初回起動時のCEFダウンロードを省くには、[配布用ビルド](./muon-cli-advanced-topics.md#配布用ビルド)で `--include-cef` を指定します。
同梱した場合も、[更新方針と更新モード](./cef-binary-update-details-advanced-topics.md)の設定に従って、画面が開いた後にバックグラウンドで新しいCEFを準備できます。
既定ではmuon-coreが検証に使ったバージョンに固定されます。新しい版を探すには `launcher.defaultVersionPolicy` に `same-major-latest` または `compat-latest` を指定してください。

アプリが更新を案内するタイミングを決めるには、[muon.launcher](./muon-built-in-plugin-reference.md#muonlauncher名前空間) を使います。
例えば `launcher.cefUpdateMode` を `prepare-only` にすると、ダウンロードと展開が完了した後、利用者が作業を保存してから適用を予約できます。
自動更新の場合も切り替えは次回の起動時です。

デスクトップアプリに[Node.jsサービス](services.md)を定義すると、各サービスの`package.json`にある`engines.node`を満たすNode.jsランタイムも準備します。
`muon build`と`muon pack`は、サービスのコードと実行時の依存パッケージ、必要なNode.jsのバージョン条件を収録します。実行ファイルはランチャーが準備します。

## ダウンロードしたファイルの再利用

開発時や配布後の起動時に取得したCEFとNode.jsのアーカイブはキャッシュに保存します。

- ローカルのキャッシュは、Linuxでは `~/.cache/muon/` ディレクトリ内に、Windowsでは `$HOME\.cache\muon\` ディレクトリ内に配置されます。
- `MUON_CACHE_DIR` 環境変数を指定すると、キャッシュディレクトリを変更できます。

キャッシュにはカタログ、検証情報、ダウンロード済みアーカイブが入ります。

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

Node.jsのリリース情報には公式の `https://nodejs.org/dist/index.json` を使用し、選択したアーカイブは同じリリースの `SHASUMS256.txt` に記載されたSHA-256で検証します。
Node.jsサービスを使う場合は、対象プラットフォーム向けの公式リリースから、各サービスの`engines.node`とmuonの対応範囲をすべて満たすものを選びます。
どのサービスも`engines.node`を指定していなければ、条件に合う最新のLTSを使います。該当するLTSがなければ準備は失敗します。
いずれかのサービスが`engines.node`を指定している場合も、条件に合う最新のLTSを優先します。該当するLTSがなければ、条件を満たす全リリースから最新のものを選びます。

`muon build` の出力や通常インストーラー用のruntimeでは、配布された `dist-muon/<target>` ディレクトリは読み取り専用の元データとして扱われます。
エンドユーザーがアプリケーションを起動すると、`muon-launcher` は実行に必要なアプリのファイルをユーザーステートディレクトリ配下の `runtime/` へステージングし、
そこへCEFバイナリと、必要な場合はNode.jsランタイムを展開してから `muon-core` を起動します。
Node.jsランタイムはアプリケーションルートと区別された `runtimes/node/` に配置され、内容は `LICENSE` と `bin/node`（Windowsでは `bin/node.exe`）だけです。
公式アーカイブに含まれるnpmやCorepackなどのファイルはruntimeへ配置されません。
CEFプロファイルは同じアプリケーションステートルートの `profile/` に配置されます:

- Linux: `$XDG_STATE_HOME/<appId>/runtime/` と `$XDG_STATE_HOME/<appId>/profile/`、または `$HOME/.local/state/<appId>/runtime/` と `$HOME/.local/state/<appId>/profile/`
- Windows: `%LOCALAPPDATA%\<appId>.<arch>\runtime\` と `%LOCALAPPDATA%\<appId>.<arch>\profile\`。`<arch>` は `amd64` または `i686` です。

ランチャーが保存するCEFの更新設定は、Node.jsのバージョン選択には影響しません。

`muon pack --type zip` と `muon pack --type tgz` / `tar.gz` のポータブル配布物は例外です。
展開した `<packageName>/<target>` 直下にあるアプリランチャーを起動すると、`muon-launcher` は同じディレクトリ直下へCEFと必要なNode.jsランタイムをin-placeで準備し、`muon-core` もそのディレクトリをカレントディレクトリとして起動します。
ポータブル配布物ではビルド時に `browser.profilePath` が `profile` に固定されるため、CEFプロファイルは展開先直下の `profile/` に作成されます。
runtimeとprofileのためにユーザーステートディレクトリは使用しません。
ただし、ダウンロード済みCEFおよびNode.jsアーカイブのキャッシュは従来通り `MUON_CACHE_DIR` または既定の `~/.cache/muon/` 系ディレクトリに保存されます。

通常のLinux debパッケージも、上記の通常インストーラーと同じユーザーステートディレクトリのruntimeを使用します。
`muon pack --type deb --linux-sandbox=setuid`で生成したdebパッケージだけは例外で、root所有のprivileged helperがsystem runtimeへCEFと必要なNode.jsランタイムを準備します。
このsystem runtimeの配置には管理者権限が必要ですが、その代わりLinuxのCEFで必要となる`cef-sandbox`が完全に有効化されます。

Muon 0.10.0 から 0.41.0 までのいずれかで setuid 方式の deb を配布した場合は、修正版の `muon-runtime-helper` を含む Muon で deb を作り直し、利用者にパッケージの更新を案内してください。CEF の自動更新では、deb に同梱した `muon-runtime-helper` は更新されません。更新後の初回起動時にシステム用のランタイムを再構築するため、通常より起動に時間がかかることがあります。
