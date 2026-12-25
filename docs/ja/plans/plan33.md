# macOS向けNode.jsサービスの実装計画（plan33）

## 1. 着手時期と目的

[plan31](./plan31.md) と [plan32](./plan32.md) の両方が完了してから実装に着手します。plan31には `feature/plan31-2` で進めるMacでの動作確認と配布対応も含みます。

実装の基準は両計画の成果を取り込んだコミットです。着手時にそのコミットを記録し、署名・配布手順とSQLiteの保存先、接続の解放手順を再確認します。

Apple SiliconとIntelのMacで、Linux・Windows向けに書いた[Node.jsサービス](../services.md#nodejsで実装する)を同じ設定とAPIで呼べるようにします。利用者がNode.jsをインストールしていないMacでも、配布したアプリを初回からオフラインで起動できることが目標です。

Node.jsを使うアプリに限り、ビルド時に対象CPU用のNode.jsを取得し、署名する前にアプリに入れます。同梱する実行ファイルは一つで、起動する子プロセスはNode.jsサービスごとに一つです。ブラウザーの画面には許可したmuon APIだけを公開します。

| 対象 | plan33で扱う範囲 |
| --- | --- |
| `macos-arm64`、`macos-amd64` | Viteでの開発起動、ローカル用の署名付き `.app`、plan31の手順で作る配布用DMG |
| サービス | Node.jsの単独利用、QuickJS・C/C++との併用、画面との通信、ファイル操作とSQLiteの共有 |
| iOS・Android | 明示指定した対象に `runtime: "node"` がある場合は、該当するサービス名と対象を示して拒否 |
| Linux・Windows | Node.jsの選択条件と通信仕様を共用し、既存のランタイム準備・起動方法を維持 |

macOSのログイン時の自動起動、常駐方式の変更、muonのHTTP・サーバー権限の追加、iOSへのNode.jsの組み込みは別の課題です。plan31の完了時点で利用できる機能と制約をNode.jsサービスにも適用します。

## 2. アプリ開発者から見た使い方

画面とNode.jsサービス `writer` が同じメモを読み書きする例です。`services/writer` に `package.json` を用意し、`muon-plugin-sdk` をインストールします。[SDKのSQLiteサンプル](../../../sdk/examples/services/sqlite.ts)を同じディレクトリに `sqlite.ts` としてコピーします。

```json
{
  "sqlite": {
    "databases": { "notes": { "pageAccess": "read-write" } }
  },
  "plugin": {
    "mode": "simple",
    "plugins": [
      { "name": "internal", "allow": ["muon.services.acquire", "muon.sqlite.open"] }
    ]
  },
  "services": {
    "writer": {
      "runtime": "node",
      "project": "services/writer",
      "entry": "sqlite.ts",
      "io": { "sqlite": { "notes": "read-write" } }
    }
  }
}
```

画面は `window.muon.services.acquire("writer")` でサービスを取得します。サンプルの `set` にバイト列を渡すと、画面の `window.muon.sqlite.open("notes")` で開いた接続から同じ値を読めます。

`validate` モードでは許可したモジュールから `muon:services` と `muon:sqlite` をインポートします。

`project` の基準は `muon.json` のあるディレクトリ、`entry` の基準はサービスのプロジェクトです。開発者はnpm依存を事前にインストールします。muonはビルド中もアプリ起動時も `npm install` や依存パッケージのインストールスクリプトを実行しません。

| 操作例 | 期待する結果 |
| --- | --- |
| `npx muon prepare --target macos-arm64 --config muon.json --json` | CEFを準備し、必要なNode.jsのバージョンと対象CPU、検証済みのキャッシュを確認できる |
| `npm run dev` | Viteで開発中の画面からNode.jsサービスを呼び出せる。保存先には開発用プロファイルを使う |
| `npx muon build --target macos-arm64` | 移動しても単独で起動できる `.app` ができる。Intel向けには `macos-amd64` を指定する |
| `npx muon pack --target macos --type dmg` | plan31で用意した配布用の署名設定を使って、Node.jsを含むアプリを配布できる |

Node.jsサービスを使うアプリで、Macから `--all` または既定の全対象を選んだ場合は、[ビルド対象](../../../ui/common/targets.ts)からiOSを除外し、理由を表示します。iOSを明示した場合はビルド開始前に失敗させます。Mac用の設定ミスや依存の欠落は一括指定でもエラーです。

## 3. 既存コードの変更箇所

調査時点は `feature/plan32` の `e15fe995` です。配布については `feature/plan31-2` の `de8ee4d7` にあるplan31第11.3節も参照しました。現時点の[配布処理](../../../ui/common/pack.ts)はApple向けの署名設定を確認した後で停止します。plan33ではplan31の完了後に利用できる配布処理にNode.jsを組み込みます。

| 箇所 | 現状と変更方針 |
| --- | --- |
| [Apple向けサービスの準備](../../../ui/apple/services.ts) | 両OSでNode.jsを拒否している。macOSでのみ受け入れ、[設定の解決](../../../ui/common/service-config.ts)と[プロジェクトの変換・コピー](../../../ui/cef/node-service.ts)を共用する |
| [Apple向けビルド](../../../ui/apple/build.ts)と[Macアプリの組み立て](../../../ui/apple/mac.ts) | 現在の `prepareApple` はMac向けにCEFを準備する。Node.jsが必要な場合に限り、開発起動、ビルド、配布の各経路で同じランタイムを選ぶ |
| [CMake](../../../core/cef/CMakeLists.txt)と[サービスホスト](../../../core/service-host/muon_service_host_linux.cpp) | macOSではNode.jsの実装をリンクせず、サービス一覧の読み込み時にも拒否する。Node.jsの起動・停止、要求の振り分け、終了待ちを有効にする |
| [子プロセスの制御](../../../node/native/node_process.cpp) | Windows以外の処理にLinux固有の乱数取得と終了監視がある。Mac用に必要な処理を分け、通信形式と状態管理を共有する |
| [Node.jsとホストをつなぐモジュール](../../../node/src/service-bridge.ts) | `node-service-bridge.mjs` がサービスを読み込み、ホストからの呼び出しとサービスからの入出力要求を仲介する。このモジュールをMac用のnpm配布物にも入れる |

## 4. Node.jsの選択と準備

### アプリで使うバージョンを選ぶ

[プロジェクトの解決処理](../../../ui/cef/node-project.ts)で各サービスの `engines.node` と[muon側の対応範囲](../../../node/package.json)の共通部分を求めます。条件が両立しない場合はダウンロードや出力先の変更に入る前に、該当するプロジェクトと条件を表示します。

Mac向けの取得処理は既存のApple向けビルダーに合わせてTypeScriptで実装します。[デスクトップ用の選択処理](../../../builder/src/prepare_node.c)と同じ入力例をテストに使い、次の規則をそろえます。

1. [Node.jsの配布一覧](https://nodejs.org/dist/index.json)から、対象CPU用のアーカイブがあり、全プロジェクトの条件を満たす正式版を選びます。プレリリースは除外します。
2. 条件に合う最新の長期サポート版（LTS）を優先します。該当するLTSがなく、少なくとも一つのサービスが `engines.node` を明示している場合に限り、条件に合う最新の正式版を選びます。
3. 候補がなければ対象CPUとバージョン条件を示して終了します。ビルドに使ったMacの `process.execPath` や利用者の `PATH` に依存させません。

| muonの対象 | 配布一覧の `files` | アーカイブ名 | 実行時の `process.arch` |
| --- | --- | --- | --- |
| `macos-arm64` | `osx-arm64-tar` | `node-v<version>-darwin-arm64.tar.gz` | `arm64` |
| `macos-amd64` | `osx-x64-tar` | `node-v<version>-darwin-x64.tar.gz` | `x64` |

OSの表記は配布一覧で `osx`、ファイル名で `darwin` です。[公式リリースのファイル名とチェックサムの例](https://nodejs.org/en/blog/release/v22.14.0)を使って対応関係を試験します。例のバージョンには固定しません。

### 取得したファイルを検証して再利用する

[CLIのprepare処理](../../../ui/common/cli.ts)から設定ファイルの場所を渡します。設定がない場合やNode.jsサービスがない場合に準備するのはCEFだけです。明示した設定ファイルが読めない場合はエラーにします。

- 公式配布元の `SHASUMS256.txt` から選んだアーカイブ名に一致する1件を取得し、SHA-256を照合します。対応行の欠落や重複、照合の失敗があれば、そのファイルは使いません。
- `~/Library/Caches/muon/node` に対象、バージョン、ハッシュを区別して原本を置きます。一時ファイルで検証してから確定し、並行ビルドや中断で前の正常なキャッシュを壊さないようにします。再利用時もハッシュを検査します。
- `prepare` で選んだバージョンと配布情報を保存し、同じ条件のビルドでは再取得せずに使えるようにします。`prepare --force` では配布一覧を更新します。オフラインで必要なキャッシュがなければ、準備が必要な対象とコマンドを示します。
- 展開には [tar-vern](https://github.com/kekyo/tar-vern) を使い、対象の `bin/node` とライセンスなど、配布に必要な通常ファイルだけを取り出します。対象ファイルの重複、リンク、展開先を外れるパスは拒否します。
- 実行ファイルのCPUと必要なmacOSの最低バージョンを、署名前にバイナリから確認します。Node.jsの要件がplan31の下限を上回る場合は、該当アプリの [LSMinimumSystemVersion](https://developer.apple.com/documentation/bundleresources/information-property-list/lsminimumsystemversion) とビルド結果に反映します。Node.jsを使わないアプリの下限は変えません。

## 5. アプリ内の配置と署名

### npmパッケージとアプリを分けて組み立てる

[Node.js用のビルド](../../../node/vite.config.ts)で生成した `node-service-bridge.mjs` を、Mac用の `muon-ui` パッケージの `runtime/<target>/` に入れます。変更箇所は[Mac用ビルド](../../../core/cef/build_macos.sh)、[成果物の収集](../../../core/apple/stage.sh)、[統合時の検査](../../../core/apple/payload.mjs)です。単独のMac用パッケージとUbuntuで統合したパッケージの両方で確認します。

アプリを作る段階でサービスの条件が決まるため、`muon-ui` パッケージにはNode.js本体を含めません。Node.jsサービスを使う場合に限り、[サービス一覧の生成処理](../../../ui/cef/services.ts)にMac用の配置先を渡します。

以下はplan33で提案するアプリ内の配置です。

| アプリ内の相対位置 | 内容 |
| --- | --- |
| `Contents/MacOS/muon-service-host` | サービスを管理する既存のホスト |
| `Contents/Helpers/node` | 対象CPU用のNode.js実行ファイル。アプリ内に一つだけ置く |
| `Contents/Resources/node-service-bridge.mjs` | 各子プロセスが最初に実行する共通モジュール |
| `Contents/Resources/services/node/<id>/` | 変換したESモジュール、`package.json`、実行時のnpm依存とアセット |
| `Contents/Resources/muon-services.json` | サービスごとの設定、権限、各ファイルの相対位置 |
| `Contents/Resources/licenses/node/` | 同梱したNode.jsのライセンスと配布情報 |

サービス一覧の `executable` は `../Helpers/node`、`bridge` は `./node-service-bridge.mjs`、`project` は `./services/node/<id>` です。`entry` は変換後のプロジェクトを基準にします。ホストは起動時に実際のアプリの場所から絶対パスを求め、実行ファイルとモジュールが所定の配置先にあることを検査します。ビルド元の絶対パスは記録しません。

[ブリッジの起動処理](../../../node/src/service-project.ts)が子プロセスの作業ディレクトリをプロジェクトに変更します。ここは署名済みアプリの一部です。サービスが永続データを書き込むときは `context.dataDirectory` や `context.sqlite` を使います。

[既存の重複検査](../../../ui/cef/node-project.ts)をVite経由とビルドAPIの両方に適用します。サービスのソースが画面用アセットに混入したり、出力先の削除や再帰コピーに巻き込まれたりする構成はエラーです。サービスを `asset://main/` から配信しません。大文字と小文字だけが異なるサービスIDが同じ配置先を指す場合も検出します。

### 署名と依存パッケージ

[Appleのコード署名手順](https://developer.apple.com/library/archive/technotes/tn2206/_index.html)に沿って実行コードとリソースを配置し、内側から署名します。開発用のアドホック署名に配布用証明書は不要です。配布用にはplan31のDeveloper ID署名とHardened Runtimeの設定を引き継ぎます。

1. アプリごとの一時ディレクトリにNode.jsを展開します。実行権限を確認し、署名するのはこのコピーだけです。
2. JavaScriptのnpm依存と隣接アセットはプロジェクトからの相対位置を保ちます。[ネイティブアドオン](https://nodejs.org/api/addons.html)を含む場合は、対象CPU、選んだNode.jsとの互換性、依存ライブラリの参照先を確認します。ビルド元でしか解決できない依存があればパッケージ名とパスを示します。
3. ネイティブコードは `Contents/Frameworks` 以下にサービス単位で分け、元の読み込み位置からアプリ内の相対リンクで参照する案を[Node-API](https://nodejs.org/api/n-api.html)の小さなサンプルで検証します。ロード、署名検査、移動後の実行がすべて通る配置を採用します。検証できない構成はビルド時に拒否し、アドオンの自動再ビルドや外部ライブラリの自動取得は行いません。
4. 依存ライブラリとアドオン、Node.js、サービスホストなどを署名し、サービス一覧と署名後のファイルに基づく検査情報を確定してから、外側のアプリを署名します。Node.jsの実行時コンパイルに必要な[権限](https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.security.cs.allow-jit)は署名後の実行試験で確認し、必要なものだけをNode.jsに付けます。
5. `codesign --verify --deep --strict` と起動試験を行います。署名後のアプリ内には書き込まず、更新は再ビルドと再署名で行います。準備や署名の失敗時には直前の正常なアプリを残します。

## 6. 子プロセスの起動から終了まで

画面からの呼び出しはCEFと `muon-service-host` を経由してNode.jsの子プロセスに届きます。サービスの起動から停止までが一つの実行世代です。同じ世代への複数の参照は一つの子プロセスを共有します。

### 起動と通信

[既存のNode.jsホスト](../../../core/service-host/muon_node_service_host.cpp)が起動、初期化、要求の振り分け、停止期限を管理します。[プロセス制御のインターフェイス](../../../node/native/node_process.h)を保ち、OSごとに異なる部分を分離します。

- [Macのサービスホスト起動処理](../../../core/service-host/muon_service_process_macos.cpp)を参考に、`posix_spawn` で同梱したNode.jsを直接起動します。引数は同梱したブリッジの絶対パスです。標準出力と標準エラーをサービスの通信路から分けます。
- [既存のブリッジ入口](../../../node/src/cli.ts)に合わせて、親子間専用のソケットの片端を子のファイル記述子3に渡します。`MUON_NODE_FD` と `MUON_NODE_TOKEN` は子ごとに設定します。ホストがブラウザーの終了を検出するための通信路や他サービスのソケットは継承させません。
- セッションごとに32バイトの乱数を得る処理には、Macで利用できる [SecRandomCopyBytes](https://developer.apple.com/documentation/security/secrandomcopybytes%28_%3A_%3A_%3A%29) を使います。取得に失敗した場合は起動を中止します。トークンはログと配布物に残しません。
- `node-service/1` の初期化、メッセージの長さを先頭に付ける形式、呼び出し、コールバック、イベント、キャンセルを共用します。Macでの読み書きは[既存のソケット通信](../../../core/service-host/muon_service_transport_linux.cpp)と同じくcardioで非同期に待ちます。通信相手が閉じたときの書き込み失敗は該当サービスに返します。

### 終了と再取得

Linuxでは `pidfd_open` で子プロセスの終了を監視しています。Macで使うのは[Dispatchのプロセス終了通知](https://developer.apple.com/library/archive/documentation/General/Conceptual/ConcurrencyProgrammingGuide/GCDWorkQueues/GCDWorkQueues.html)です。通知を受けたホストはディスパッチャー上で `waitpid` を呼び、子の終了状態を一度だけ回収します。

監視の登録前に子が終了した場合にも、ホストが通知を待ち続けないようにします。登録直後の確認には、終了を待たずに戻る [`WNOHANG`](https://github.com/apple-oss-distributions/xnu/blob/main/bsd/sys/wait.h) を指定した `waitpid` を一度だけ使います。

通知と確認が重なった場合も、子を回収するのは一度だけです。監視を開始できなければ、起動した子を停止して回収します。

通常終了では新規の呼び出しを止め、進行中の要求とコールバックを整理し、非同期の `stop()` を待ちます。既存の起動・停止期限、初期化前の終了、通信断、強制終了の各経路で、待機中の呼び出しを一度だけ完了させます。

最後の画面を閉じた場合やCEFが異常終了した場合も、サービスホストが子の終了と入出力の完了を待てるようにします。Node.jsが異常終了した場合は同じホストの別サービスを継続させます。再取得後の新しい世代には古い応答、イベント、データベースハンドルを渡しません。

### 開発起動

[Viteの開発起動](../../../ui/apple/build.ts)でも配布用と同じ手順でNode.jsを選び、開発用プロファイルを使います。画面だけの変更はViteのホットモジュール置換（HMR）で反映します。

サービスのソース、実行時の依存、`engines.node`、権限が変わった場合は再署名が必要です。新しいアプリを一時領域で組み立てて署名し、旧プロセスの終了を待って入れ替えます。開発サーバーの終了時に回収するのは、そのサーバーから起動したプロセスだけです。

## 7. plan32のSQLiteを共有する

[サービスSDK](../../../sdk/src/service-runtime.ts)の `context.sqlite.open()` をそのまま使います。Node.jsの[ブリッジ](../../../node/src/service-bridge.ts)が要求をサービスホストに送り、ホストが[共通のSQLite処理](../../../core/common/src/sqlite/muon_sqlite_session.cpp)に渡します。Node.js専用のSQLite実装やデータベース用npmパッケージを増やす必要はありません。

画面と各サービスは同じプロファイルの `muon-sqlite/notes.db` を別々の接続で開きます。画面には `pageAccess` と `muon.sqlite.open`、各サービスには `services.<id>.io.sqlite.<name>` の許可が必要です。これらはmuonのAPIに適用する権限です。Node.jsの標準ライブラリで直接ファイルを操作するときはプロセスのOS権限が適用されるため、稼働中のデータベースや付随ファイルを直接変更しないよう利用者に説明します。

書き込みを先にログに記録するWALモードで、次の動作を確認します。

- 画面で検索を始め、取得途中にNode.jsから同じ行のバイナリー値を更新します。画面は次の取得単位に進んでも検索開始時の値を読み、再検索では更新した値を読みます。書き込み同士の競合にはplan32の待機時間と `busy` の規則を適用します。
- 画面とサービスで非同期イテレーターから行を逐次取得します。列挙を打ち切った場合や、画面の `AbortSignal` またはサービス側の `call.signal` で中断した場合は、カーソルを解放して同じ接続で再検索できることを確認します。接続を使い終えたら[plan32の解放API](../../../sdk/src/sqlite.ts)に従い、`release()` とスコープ終了時の解放をそれぞれ試します。
- 読み取り専用、未許可のデータベース、更新のロールバック、サービス停止後の解放を試します。Node.jsが処理中に異常終了した場合も、別の接続で更新を再開できることを確認します。

## 8. 実装順序と各段階の完了条件

各段階で利用者から観測できる動作を先にテストにし、変更前の失敗と変更後の成功を確認してコミットします。前の段階で作ったドライバーやアプリも継続して実行します。

### 第1段階　対象のMacでNode.jsを準備する

[ランタイム条件のテスト](../../../ui/cef-test/node-runtime.test.ts)を基に、配布一覧、チェックサム、小さなテスト用アーカイブで第4節の規則を確認します。Macでは `prepare` で取得したアーカイブを一時領域に展開し、試験用プログラムからNode.jsのバージョンとCPUを取得します。

完了条件は両CPUで選択したバージョンと実行結果が一致し、キャッシュだけでも再実行できることです。条件の不一致、対象CPUの欠落、破損、並行取得、中断後の再試行を確認します。Node.jsを使わない構成ではNode.jsの配布元へ接続しないことも確認します。

### 第2段階　MacのサービスホストからNode.jsを呼び出す

[Macのサービス試験](../../../core/cef-test/native/muon_macos_services_test.cpp)に第1段階の実行ファイルとテスト用のサービス一覧を渡します。[既存のNode.js用テスト](../../../node/test/service-bridge.test.ts)と共通の条件で、初期化、メソッド、バイナリー、イベント、コールバック、キャンセルを試します。

一つのホストでNode.js、QuickJS、C/C++の応答を受け取れることを確認します。Node.jsの即時終了、通信断、停止期限の超過を試し、どの経路でも子プロセスとソケットが残らなければ完了です。親からの通信断と子の終了の順序を変えて確認します。

### 第3段階　移動できるアプリを作る

[Apple向け設定のテスト](../../../ui/common-test/apple-services.test.ts)にmacOSでの受け入れとiOSでの拒否を追加します。[ファイルを読むサービス](../../../sdk/examples/services/node-files.ts)と同梱アセットを使い、ローカル署名済みのアプリを作ります。複数のNode.jsサービスでもアプリ内の実行ファイルは一つです。

アプリを空白と日本語のあるパスへ移動します。ビルド元、キャッシュ、外部のNode.jsに頼らず初回起動できることが完了条件です。サービスが返した `process.execPath`、`process.version`、`process.arch` と、隣接ファイルやnpmの間接依存の読み込み結果を検査します。ネイティブアドオンの試験と、署名失敗後も既存のアプリを使える試験を含めます。

### 第4段階　開発起動とSQLiteの共有を確認する

[Apple向け試験アプリ](../../../core/apple/sample/sqlite.js)にMac用のNode.jsサービスを追加し、[起動試験](../../../core/apple/smoke.mjs)から第7節の操作を行います。画面、サービス、設定の変更を別々に試します。

回帰試験の対象にはNode.jsを使わないアプリとiOSも含めます。一括指定でのiOSの除外、明示指定での拒否、Node.jsを含まないアプリでのiOSの選択を確認します。

開発用と通常起動用でプロファイルを分け、それぞれのプロファイル内で画面と各サービスが互いの更新を読み取れることを確認します。再起動後にも保存内容が一致し、旧世代の接続を再利用できず、開発サーバーを終了すると子プロセスも終了すれば完了です。

### 第5段階　配布物で検証し、利用手順を公開する

[Apple向けCI](../../../.github/workflows/apple.yml)では各CPUのMac用パッケージを、[全体のCI](../../../.github/workflows/ci.yml)では統合したnpmパッケージをリポジトリ外のアプリから試します。署名済みアプリの起動を確認する環境は対象CPUのMacです。Ubuntuでは設定と配布物の検査に加えてLinux・Windows・Androidの回帰試験を行います。

plan31の配布手順で、Node.jsを含むアプリのDeveloper ID署名、DMG作成、[公証](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution)とチケットの添付を確認します。公証サービスへ送信するのは承認を得たDMGだけです。別のMacでDMGから取り出したアプリを初回からオフラインで起動し、Node.jsサービスとSQLiteを呼び出します。

[サービス](../services.md)、[muon.json](../muon-json-reference.md)、[SDKサンプル](../../../sdk/examples/README_ja.md)の利用手順と対応環境を日英で更新します。両CPUの検証、`npm test` 全体、リポジトリ外でのnpmパッケージの試験、配布用の署名と公証の検査が通れば完了です。

## 9. 完了時に残す記録

各段階の完了条件と実測結果を照合し、次の記録をこの計画に追記します。

- plan31・plan32の完了時とplan33の検証時のコミット、macOS、CPU、Xcode、Node.jsの選択条件、採用したバージョンとアーカイブのSHA-256
- 開発起動、ローカル署名版、配布版ごとの起動結果、オフラインでの初回起動、アプリ移動後の再起動、子プロセス回収、SQLite共有の結果
- 同じ試験アプリでNode.jsサービスを有効・無効にしたときのアプリ容量と初回起動時間、実行したコマンド、CIの実行先と結果
- 署名・公証の確認結果、未確認の環境と理由。秘密鍵、認証情報、セッショントークンは記録に含めない

Mac用の署名や公証を試せない場合は、ローカル署名で確認済みの範囲と配布版で未確認の項目を分けて記録します。最終的な完了判定は第5段階までの結果がそろってから行います。
