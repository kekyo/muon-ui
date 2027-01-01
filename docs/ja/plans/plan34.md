# 文書の入出力とOS連携を拡充する計画（plan34）

## 1. 目的と対象

muonで作ったエディターを例に考えます。ファイル選択画面から開いた文書、デスクトップからドロップした文書、他のアプリから受け取った文書を、同じコードで読み書きできるようにします。アプリが起動していないときにOSから届いた操作も、画面の準備ができてから受け取れます。

別リポジトリ `pransfer` の `docs/ja/plans/plan1.md` 第8節と、追記「接続・認証・同期とクライアント構成の再検討」第6・7節、「Androidへの展開について」第3・5・7節を参照しました。ここではエディター、画像ビューアー、ファイル管理アプリなどに共通して必要な機能を扱います。

| 優先度 | muonで扱う課題 | 実装の順序 |
| --- | --- | --- |
| 高 | 大きなファイルのコピー、文書の選択・編集・取り込み・書き出し、ドラッグ＆ドロップ | 第1～3段階 |
| 高 | アプリの状態の取得と監視、ファイルやURLによる起動、OSの共有機能による送受信 | 第4～6段階 |
| 中 | サービスのファイル操作、画面を閉じた後の処理、HTTP接続先の実行時承認とサブドメイン指定、ローカル通知 | 第7段階 |
| 中 | ネットワーク状態の監視、秘密情報の保管、アプリが所有するトレイ | 第8段階で個別に検討 |

各段階で、アプリが機能ごとに対応状況を調べられるようにします。以下の新しいAPI名、型、設定例は設計案です。既存のAPIと区別して、実装する段階で確定します。

### アプリ側に残す判断

muonは、利用者が選んだ文書へのアクセス、OSから届いた操作の受け渡し、サービスが利用できる入出力手段を提供します。文書を複製するか、どこに何を保存するか、いつ処理を再開するかはアプリが決めます。

WebRTC、P2P通信、シグナリング、暗号化・署名・鍵管理・ハッシュ計算、分割転送・再送・同期、グループや参加者の管理、BANは対象外です。アプリのジョブ、永続キュー、再試行の方針もmuonに組み込みません。QRコードの生成・読み取り、特定のプッシュ通知サービスとの連携、AABの生成はこの計画に含めません。

### 対象環境

基準は `develop` の `0d905974` です。今回の実装対象はLinux・WindowsのCEF版とAndroidのWebView版です。すでに[plan31](./plan31.md)の第8段階までのApple向け実装と[plan32](./plan32.md)のSQLite対応が入っています。

共通APIの設計にはmacOS・iOSの制約も反映します。両OSで実装する範囲を決めるのは、`feature/plan31-2` で進める実機検証と署名・配布対応がマージされた後です。今回の作業はそのマージを待たずに進められます。[plan33](./plan33.md)のmacOS向けNode.jsサービスも独立した計画です。

## 2. 共通の設計方針

### 文書へのアクセス

`muon.fs` はパスを指定するファイル操作を引き続き扱います。LinuxではGIOが扱えるGVfsのURIも使えます。

新設する `muon.documents` で扱うのは、OSを通じて利用者が選んだ項目への「文書参照」です。参照ごとに許可された操作と有効期間が決まります。アプリはパスを取得できない場合も同じ操作を使えます。

| 文書を取得する操作 | アプリが受け取るもの | 典型的な使い方 |
| --- | --- | --- |
| ファイルを選ぶ | 選んだ文書の参照 | 元の文書を開いて編集する |
| ウィンドウにドロップする | 文書の参照とドロップ位置 | 指定位置に画像を挿入する |
| OSの「このアプリで開く」を選ぶ | 起動イベントと文書の参照 | 新しいタブに開く |
| 他のアプリから共有する | 共有イベントとテキストや文書の参照 | 内容を確認して必要なものだけ取り込む |

どの経路でも、読み取り専用の文書を編集可能とは扱いません。参照を使って直接読む方法と、アプリの保存領域へコピーしてから使う方法を用意します。文書を開くたびに全体をコピーする必要はありません。

### アプリと画面の寿命

ウィンドウの非表示、ページの再読み込み、アプリのバックグラウンドへの移行、OSによる実行の中断、プロセスの終了を区別します。ページの破棄時に解放するのは、そのページが所有する文書参照や購読です。アプリ宛ての未処理イベントと、サービスが明示的に引き受けた処理には、それぞれの有効期間を定めます。

### 対応状況と権限

[通知API](../../../core/common/renderer/notifications.ts#L69)に合わせて、`muon.documents.getCapabilities()` などから機能別に `state` と `reason` を返します。`state` は `supported`、`unsupported`、`unknown` のいずれか、`reason` は理由を示す文字列か `null` です。複数選択、元の文書への書き戻し、共有の送信と受信、起動中の受け取りと終了後の起動などを個別に調べられるようにします。

| 判断すること | 確認する場所 |
| --- | --- |
| そのページがAPIを呼んでよいか | `muon.json` の許可と[公開する機能の定義](../../../ui/common/capability.ts#L504)。simpleモードとvalidateモードの両方でネイティブ側も検査する |
| 実行環境が操作に対応するか | 各機能の `getCapabilities()`。OS名だけで判定せず、確認できないときは `unknown` を返す |
| 現在その操作が許可されているか | OSの許可状態、個々の文書の読み書き権限、サービスごとの設定。実行時に再確認する |

例えば、文書を開くAPIはsimpleモードでは `window.muon.documents.open()` として公開し、validateモードでは `muon:documents` から `open` をインポートする案です。どちらのモードでも、対応状況を調べるだけで許可を要求したり、アクセス権を与えたりしません。書き戻しに対応していても、開いた文書が読み取り専用なら画面には「別名で保存」を出せます。

## 3. 文書の入出力

### 第1段階　コピーの進捗・中断と空き容量

[`muon.fs.copyFile`](../muon-built-in-plugin-reference.md#muonfs名前空間) は `overwrite` と `signal` を受け取ります。大きなファイルを扱う画面で、コピー中に進捗を表示し、利用者の操作で中断できるようにします。

| 環境 | 現在の実装と変更点 |
| --- | --- |
| Linux | [GIOの呼び出し](../../../core/cef/src/plugins/builtin/muon_builtin_fs.cpp#L1541)は中断に対応しています。[進捗コールバック](https://docs.gtk.org/gio/method.File.copy_async.html)も接続します。 |
| Windows | [現行の呼び出し](../../../core/cef/src/plugins/builtin/muon_builtin_fs.cpp#L2298)では進捗と中断の引数が空です。[CopyFileExW](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-copyfileexw)でコピー中の中断にも対応します。 |
| Android | [分割してコピーする処理](../../../core/android/runtime/src/main/cpp/muon_android_files.cpp#L245)に進捗の通知を加え、既存の中断処理と同一ファイルの検査を利用します。 |

```ts
const space = await muon.fs.getSpace(destinationDirectory)
showSpace(space)
await muon.fs.copyFile(source, destination, {
  overwrite: false,
  signal: controller.signal,
  onProgress: ({ transferred, total }) => showProgress(transferred, total),
})
```

`transferred` と `total` はバイト単位の `bigint` とし、総量が分からないときは `total` を `null` にします。ネイティブ側で途中の通知をまとめ、画面の処理が遅くても通知がたまり続けないようにします。完了・失敗・中断は返されたPromiseで判定し、終了後は進捗を通知しません。ファイル本体はJavaScriptを経由させません。

`getSpace` が返すのは指定先の総容量と利用可能な容量です。取得できない値と空き容量ゼロを区別します。表示後に空き容量が変わることもあるので、書き込み時の容量不足も扱います。

既存ファイルを安全に置き換えられる保存先では、コピーを完了してから置き換え、中断や失敗の際はコピー用の一時ファイルを削除します。保存先によっては一部だけ書き込まれる可能性があるため、置き換えの保証範囲を明記します。

完了条件はコピー用サンプルで空き容量と進捗を表示でき、コピーの途中で中断できることです。コピー結果の内容、空ファイル、同一ファイルの指定、上書き禁止、容量不足、中断後の保存先の状態を確認します。

### 第2段階　文書の選択・編集・取り込み・書き出し

[`muon.fs.dialogs.selectSaveFile`](../muon-built-in-plugin-reference.md#muonfsdialogs名前空間) は保存先のパスかURIを返すだけで、ファイルを作成しません。[Androidの `muon.fs`](../../../core/android/runtime/src/main/cpp/muon_android_files.cpp#L45) は `content://` を拒否します。[AndroidのStorage Access Framework](https://developer.android.com/training/data-storage/shared/documents-files)では、保存先を選ぶ `ACTION_CREATE_DOCUMENT` が新しい文書を作成し、同名の既存文書を上書きしません。

この違いを保つため、既存のダイアログはパスやURIの選択に使い、文書の作成を伴う保存は `muon.documents` で扱います。Androidでは `ACTION_OPEN_DOCUMENT` で選択し、ネイティブ側で `ContentResolver` を通して読み書きします。`content://` を通常のパスに変換したり、`muon.fs` の全操作に渡せるようにしたりする必要はありません。

```ts
interface MuonDocument extends AsyncDisposable {
  readonly name: string
  readonly size: bigint | null
  readonly mimeType: string | null
  readonly readable: boolean
  readonly writable: boolean
  read(options?: ReadOptions): Promise<Uint8Array>
  write(data: BufferSource, options?: WriteOptions): Promise<void>
  copyTo(destination: string, options?: CopyOptions): Promise<void>
  release(): Promise<void>
}
```

1. `open()` と `openMultiple()` で単一・複数の文書を選びます。選択を取り消した場合はそれぞれ `null` と空配列を返します。エディターのサンプルで、選んだ文書の表示と、書き込み可能な原本への保存までを実装します。
2. `importFile()` で選択した文書をアプリの領域に取り込み、`exportFile()` でアプリ内のファイルを利用者が指定した場所に書き出します。取得済みの参照には `copyTo()` を使えます。大きな文書を扱うときは第1段階の進捗と中断を利用します。
3. フォルダーの選択は `openDirectory()` として独立させます。Androidでは `ACTION_OPEN_DOCUMENT_TREE` で許可された範囲を扱います。子項目の列挙と読み書きのうち、利用できる操作を区別します。

文書参照は発行先のページと選択された項目に結び付けます。`release()` または `await using` で解放でき、ページの破棄や許可の失効後に古い参照は使えません。保存先にパスを指定する操作では、その保存先の権限も検査します。

再起動後も内容が必要なら、権限が有効な間に取り込めます。元の文書に再びアクセスするための永続的な許可やブックマークは、失効時の扱いも含めて別途検討します。

完了条件は同じサンプルでローカルファイルとAndroidの文書を開き、原本の編集とコピーの保存を選べることです。読み取り専用の文書、サイズやMIME型が不明な文書、選択の取り消し、権限の失効、別ページからの参照の再利用、フォルダー選択に未対応の環境も確認します。

### 第3段階　OSとのドラッグ＆ドロップ

最初に、ファイルマネージャーからウィンドウへのドロップを扱います。Web標準の [`File.name`](https://w3c.github.io/FileAPI/#file-attrs) から元のパスは得られません。CEFの [`OnDragEnter`](https://cef-builds.spotifycdn.com/docs/147.0/classCefDragHandler.html) はドラッグが領域に入った時点で呼ばれます。[`GetFilePaths`](https://cef-builds.spotifycdn.com/docs/147.0/classCefDragData.html) で候補を取得できても、その時点でページには渡しません。

`muon.browser.watchFileDrops(({ documents, x, y }) => …)` で、利用者がドロップを確定したビューにだけ文書参照と位置を届けます。ドラッグの取り消し、領域外への移動、途中でのページ遷移では参照を発行しません。テキストやHTMLのドロップ、通常のWebのファイル入力と共存させます。

次に、`muon.browser.startFileDrag({ files, operations: ["copy"] })` でアプリから外へファイルを渡す操作を検討します。コピーから始め、操作の取り消しや失敗で元のファイルを削除しません。受け取りと送り出しの対応状況は別々に返します。

完了条件はLinuxのX11・WaylandとWindowsのファイルマネージャーで複数ファイルのドロップと取り消しを試せることです。選択ダイアログと同じ処理で文書を開き、送り出しに対応する環境では外部に作成したコピーの内容を確認します。Androidや一部のデスクトップ環境でドラッグ＆ドロップが使えないときは、文書選択や書き出しを利用できます。

## 4. アプリの状態とOSからの操作

### 第4段階　アプリの状態の取得と監視

`muon.app.getState()` で現在の状態を取得し、`muon.app.watchState()` で変化を監視します。複数のウィンドウを開いているときは、1枚が非表示になっただけでアプリ全体がバックグラウンドに移ったと判定しません。

| 種類 | アプリに伝える内容 |
| --- | --- |
| 取得できる状態 | 前景・背景、アプリがアクティブか、ウィンドウの数と表示状況。観測できない項目は不明とする |
| その時点で届く通知 | 中断に入るときの `suspending`、復帰時の `resumed`、メモリが不足したときの `memoryPressure`。OSから通知を受けられる場合に限る |

OSがプロセスを終了する前に必ず通知が届くとは限りません。状態を保存するタイミングはアプリが決めます。復帰時には現在の状態を読み直し、失効していた文書参照、サービス参照、SQLite接続を必要に応じて取得し直します。

完了条件はサンプルの表示から、別ウィンドウへの切り替え、全ウィンドウの非表示、Androidでのバックグラウンドへの移行と復帰を区別できることです。再読み込み後に古いページのコールバックが呼ばれないことも確認します。

### 第5段階　ファイルやURLによる起動

ファイルの関連付けと独自URLスキームを `muon.json` に宣言します。[CEFで起動済みのアプリに要求を渡す処理](../../../core/cef/src/app/muon_app.cpp#L648)と[Androidの `onNewIntent`](../../../core/android/runtime/src/main/java/dev/muon/runtime/MuonAppActivity.java#L42)は、現在は通知操作に対応しています。ファイルやURLによる起動には、通知とは独立した検証と権限が必要です。

```json
{
  "activation": {
    "fileTypes": [
      { "name": "Text", "extensions": ["txt"], "mimeTypes": ["text/plain"] }
    ],
    "urlSchemes": ["myeditor"]
  }
}
```

Linux・Windowsでは配布時の登録と起動引数の受け渡しに対応します。Androidでは `muon.json` の宣言に応じて[Manifestのテンプレート](../../../ui/android/templates/AndroidManifest.xml.fc)からフィルターを生成し、初回起動と起動中の両方でIntentを処理します。外部から届いたURLはデータとして渡し、ページ遷移、コマンドの実行、通信先の許可に直結させません。

[通知イベントの取得・購読・確認](../../../core/common/renderer/notifications.ts#L157)と同じ手順を `muon.activation` に用意します。イベントの種別は `open-files`、`open-url`、第6段階で追加する `share` です。

1. ネイティブ側は画面の準備前に届いた操作も `eventId` を付けて保持します。
2. ページは `watchEvents()` で購読を開始し、`getPendingEvents()` で未処理分を取得します。両方に届いた同じイベントを `eventId` で識別します。
3. アプリは受け付けるウィンドウを選び、必要な文書を開くか取り込んでから `acknowledgeEvent(event.eventId)` を呼びます。購読だけでは処理済みになりません。

ページの再読み込み後も未処理の操作を取得できるようにします。イベントの記録を残せても、OSが与えた一時的な読み取り権限を同じ期間保持できるとは限りません。再起動後の再配信に対応する場合は、文書を再取得できるかを検査し、失効したときは再選択が必要なことを伝えます。別のページに以前の参照を渡しません。

完了条件はアプリが起動していないとき、画面の準備中、起動後のそれぞれで同じファイルやURLを渡し、サンプルが各操作を1回ずつ表示できることです。複数ウィンドウ、再読み込み、同じIDの再通知と重複した確認、未登録の形式、権限のないページも確認します。

### 第6段階　OSの共有メニューからの送受信

まず `muon.share.send({ title, text, files })` で共有先の選択画面を開きます。選択を取り消した場合と共有先に引き渡した場合を、OSから取得できる範囲で区別します。共有先のアプリが処理を終えたかどうかまでは保証しません。

次に、受け取るデータの種類と複数ファイルの可否を宣言できるようにします。

```json
{
  "share": {
    "receive": { "mimeTypes": ["text/plain", "image/*"], "multiple": true }
  }
}
```

Androidでは[他のアプリからの共有](https://developer.android.com/develop/ui/compose/sharing/receive)に使う `ACTION_SEND` と `ACTION_SEND_MULTIPLE` を受け、`share` イベントに変換します。テキストと各文書の参照を第5段階の手順で渡します。受信時には件数、MIME型、サイズが分かるか、実際に読めるかを調べ、外部から届いた名前をそのまま保存先のパスに使いません。

完了条件はAndroidで共有元と共有先のサンプルを使い、テキストや単一・複数の文書を送受信できることです。アプリの起動前に共有された場合と、文書を読む前に許可が失効した場合も確認します。Linuxのデスクトップ環境やWindowsの配布形態ごとに送受信の可否を調べ、ファイルの関連付けだけで共有に対応したと判定しません。

## 5. サービスとOSの連携

### 第7段階　サービスから利用できる入出力

画面を閉じても処理を続けるアプリ向けに、[既存のサービスAPI](../services.md)を拡張します。以下の各項目は単独でサンプルを起動し、動作を確認できる単位で実装します。

#### 7.1. サービスのファイル操作

[`context.fs`](../../../sdk/src/service-io.ts#L69) には `readBytes`、`readText`、`writeBytes`、`writeText`、`mkdir`、`list`、`rename` があります。ファイルを一括で[読み込む場合](../../../core/common/src/services/muon_service_files.cpp#L304)も[書き込む場合](../../../core/common/src/services/muon_service_files.cpp#L322)も上限は1件あたり1 MiBです。この上限を維持し、領域内の相対パスで `stat`、`unlink`、`copyFile`、`getSpace` を使えるようにします。コピーはネイティブ側で分割して処理します。

サービス専用の `data`、読み取り専用の `assets`、設定で追加した領域の権限を操作ごとに検査します。ネイティブコードで専用領域を直接使う場合は、既存の [`context.dataDirectory`](../../../sdk/src/service-runtime.ts#L80) との使い分けを示します。

画面で選んだ文書をサービスに渡す場合は、対象のサービス、文書、許可する操作、有効期間を明示します。`context.fs.importFile()` と `context.fs.exportFile()` はその受け渡しに使う候補です。サービスが必要とするのがコピーだけなら、取り込み完了後に元の文書へのアクセスを解放します。ページの参照や任意のパスを文字列で渡すだけでは権限を引き継げません。

完了条件は、サンプルのサービスが1 MiBを超えるファイルをコピーでき、同じファイルの一括読み込み、読み取り専用領域への書き込み、領域外へのアクセス、許可していないサービスからの利用を拒否できることです。

#### 7.2. 画面を閉じた後の処理と進捗

サービス参照を解放すると、[その参照に対する呼び出しや購読も終了します](../../../core/common/src/services/muon_service_broker.cpp#L268)。QuickJSのサンプルでは、サービスが処理を引き受けるときに `context.retainWork()` を呼び、受け付けたことを画面に返します。処理の成功・失敗・中断のいずれでも、最後に解放用の関数を呼びます。処理を継続する指定が有効なのは、現在実行中のサービスが停止するまでです。

[購読者ごとのイベント待ち行列](../../../core/common/src/services/muon_service_broker.cpp#L257)の上限は64件です。バイト数にも制限があるため、サンプルでは進捗の通知を間引いて最新値だけを送り、画面を再度開いたときにサービスから現在値を取得します。プロセス終了後の状態の復元には、必要に応じてアプリがSQLiteなどを使います。

Androidの [`context.android.setForegroundServiceTypes()`](../../../core/android/runtime/src/main/java/dev/muon/runtime/MuonNativeService.java#L89) は呼び出すたびに前景サービスの種類を置き換えます。最初の処理で必要な種類を指定し、処理が重なったら実行中の全処理に必要な種類をまとめて指定します。空の配列を渡すのは最後の処理が終わったときです。起動の拒否や[前景サービスの時間制限](https://developer.android.com/develop/background-work/services/fgs/timeout)もサンプルで扱います。

完了条件は画面を閉じた時点で取り消される呼び出しと、サービスが引き受けて継続する処理の違いを観測できることです。処理を二つ重ね、一つの終了で他方が停止せず、最後の解放後に不要なサービスが停止することを確認します。

#### 7.3. サービスのHTTP接続先の指定と承認

WebDAVクライアントで利用者が自分のサーバーを登録する場合、アプリの配布時には接続先が分かりません。そこで、利用者が接続先を登録するときに、どのサービスに通信を許可するかを確認できるようにします。開発者が管理するドメインの下にサーバーが増える場合には、ビルド時にサブドメインをまとめて指定できるようにします。

##### 現在の許可範囲

| 設定 | 対象 | 指定方法 |
| --- | --- | --- |
| [`network.allow`](../external-network.md) | CEFの画面から読み込むURL | パスを含むURLパターン。ワイルドカードを使える |
| [`network.authorizedOrigin`](../../../core/cef/src/network/muon_network_policy.cpp#L60) | CEFで追加の通信を許すオリジン | トップレベルの遷移先やサブリソースの要求元を完全一致で判定する |
| [`services.<id>.io.http.origins`](../../../ui/common/service-io.ts#L108) | サービスの `context.http.request()` など、muonのHTTP APIを通る通信 | サービスごとに最大128件をビルド時に指定し、正規化したオリジンの完全一致で判定する |

HTTPの[オリジン](https://url.spec.whatwg.org/#origin)はURLのスキーム、ホスト、ポートの組み合わせです。例えば `https://Example.org:443/` は `https://example.org` と同じ許可先で、`https://example.org:8443` は別の許可先です。現在の[設定の検査](../../../ui/common-test/quickjs-service-config.test.ts#L393)はパス付きの `https://example.org/api/` や `https://*.example.org` を拒否します。許可したオリジンの中でパスやクエリーを変えることは今も可能です。

画面とサービスは通信の権限を共有しません。[AndroidのWebView](../limitation.md)にはCEF用の通信規則が適用されないため、サービスの許可判定は各OSで共通のC++層に置きます。Node.jsの標準ライブラリやネイティブコードが独自に行う通信は対象外です。

##### 7.3.1. 固定の接続先と共通の許可判定

既存の[サービスI/O設定](../../../core/common/src/services/muon_service_io.h#L38)と利用者の承認情報を分けて管理します。まず固定の許可先との完全一致を確認する処理を共通化し、次の段階で実行時の承認も判定に加えます。

[HTTPクライアント](../../../core/common/src/services/muon_service_http.cpp#L177)が接続先を検査するのは、最初の送信前とリダイレクトのたびです。対象サービスの固定の許可先か、利用者の有効な承認のいずれかに一致するときだけ送信します。TLSの検証、タイムアウト、データ量の上限、中断処理は維持します。

接続先を入力して応答を表示するサンプルを用意します。完了条件は同じ許可先でパスを変えて通信でき、未許可のホスト・ポートやリダイレクト先への送信を拒否できることです。[デスクトップの通信試験](../../../core/service-host/http-driver.ts#L28)と[Androidの通信試験](../../../core/android-test/service-rpc.test.ts#L51)でも確認します。

##### 7.3.2. 今回の起動中に限った承認

開発者は `muon.json` で対象のサービスに限って実行時の承認を有効にします。次は `services.worker.io` の設定案です。`userApprovedOrigins` を省略すると、利用者は接続先を追加できません。

```json
{
  "http": {
    "origins": ["https://api.example.org"],
    "userApprovedOrigins": { "enabled": true, "httpsOnly": true }
  }
}
```

1. 利用者が設定画面でサーバーを選ぶと、許可されたページが `muon.services.requestHttpOrigin("worker", "https://my-server.example.org")` を呼びます。
2. muonはネイティブの確認画面にサービス名と正規化したオリジンを表示し、すべてのパスが対象になることを伝えます。利用者が承認したときだけ、今回の起動中に限ってそのサービスに接続を許可します。初めに対応するのは個別のHTTPSオリジンです。
3. サービスは既存の `context.http.request({ url: "https://my-server.example.org/api/status" })` で通信します。サービスが自分で接続先を追加したり、外部から受け取ったURLを自動で許可したりすることはできません。バックグラウンドで未承認の宛先に接続しようとした場合は、確認画面を開かずに `permission-denied` を返します。

Androidでは、実行時の承認を有効にしたサービスも[INTERNET権限を追加する条件](../../../ui/android/services.ts#L64)に含めます。固定の接続先を一つも指定しない場合にも必要です。サービスの外向きの平文HTTP通信については、引き続きビルド時に個別に指定したホストに限って[Androidのネットワークセキュリティ設定](https://developer.android.com/privacy-and-security/security-config)で許可します。

完了条件はサンプルを再ビルドせずに新しい接続先を承認・拒否でき、承認したサービスだけがその宛先に送信できることです。承認前とアプリの再起動後には送信できず、画面の通信権限も変わらないことを確認します。

##### 7.3.3. 承認の保存・一覧表示・取り消し

確認画面に「次回以降も許可する」を追加し、利用者が選んだ承認だけをアプリとサービスごとに保存します。設定画面から以下のAPIを使えるようにします。

| API案 | 動作 |
| --- | --- |
| `muon.services.getApprovedHttpOrigins(serviceId)` | 利用者が承認したオリジンと、再起動後も有効かどうかを返す |
| `muon.services.revokeHttpOrigin(serviceId, origin)` | そのサービスの承認を取り消し、実行中のサービスにも反映する |

取り消し後の新規要求と次のリダイレクトには、取り消しの結果をすぐに反映します。ビルド時の設定でも許可している宛先は、利用者の承認を取り消しても接続できます。設定画面で取り消せるのは利用者が追加した承認だけです。

完了条件はアプリを再起動しても保存した承認だけが一覧に残り、固定の許可先にない宛先への承認を取り消すと、サービスを再起動せずに送信を拒否できることです。リダイレクトを待っている間に承認を取り消す場合も確認します。

##### 7.3.4. ビルド時のサブドメイン指定

開発者が管理する複数のサーバー向けに、`io.http.origins` の固定の許可先と並べて `https://*.example.org` を指定できるようにします。利用者が実行時にワイルドカードを承認することはできません。

CEFの[URLパターン](../../../core/cef/src/network/muon_network_policy.cpp#L18)では `.` は区切り文字に含まれません。サービス用には、ホスト名の左端の `*` が空でないサブドメイン1階層だけに一致する規則を提案します。スキームとポートは完全一致とします。

| `https://*.example.org` に対する要求先 | 判定案 |
| --- | --- |
| `https://a.example.org/api` | 許可 |
| `https://example.org`、`https://a.b.example.org` | 拒否 |
| `https://a.example.org:8443`、`http://a.example.org` | 拒否 |

[Cloudflare Workers](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/)のように、同じドメインの配下で異なる利用者がサーバーを運営する場合があります。その範囲をまとめて信頼できない場合は、個々の接続先を実行時に承認する方法を使います。

完了条件はサンプルで表の各ケースを区別でき、リダイレクト先にも同じ規則が適用されることです。Androidでワイルドカードによって平文HTTPの許可範囲が広がらないことも確認します。

##### 別途検討する許可方式

- RSSリーダーのように不特定多数のサーバーへ接続する用途には、任意のHTTPS通信を許す `allowAnyHttps` という案があります。サービスが任意の宛先にデータを送れる強い権限になるため、今回の実装は保留します。
- 共有サーバーでパスごとに運営者が異なる場合は、オリジン全体への許可が広すぎることがあります。パス単位での制限は別の課題として扱います。

#### 7.4. サービスからのローカル通知

画面がないときも、許可されたサービスが `context.notifications.post()` と `context.notifications.cancel()` でローカル通知を扱えるようにします。投稿に必要なのはアプリの通知設定、OSの許可、サービスごとの投稿権限です。通知を操作したときは既存の `muon.notifications` のイベントを使います。

Androidの[前景サービスを示す継続通知](../../../core/android/runtime/src/main/java/dev/muon/runtime/MuonNativeService.java#L52)は現在、設定したタイトルと本文を表示します。この通知の進捗更新と、処理の完了を知らせる一般の通知は分けて扱います。

完了条件は画面を閉じた後の投稿、取り消し、通知から画面を開く操作、投稿を許可していない場合の結果を確認できることです。一般の通知を取り消しても前景サービスの継続通知には影響しないことを確認します。

### 第8段階　個別に判断する追加機能

次の三つは独立した候補です。第1～7段階で対応が必要になった機能と既存APIで実現できる範囲を照合し、採否を個別に決めます。

| 候補 | 設計案 | 採用した場合の完了条件 |
| --- | --- | --- |
| ネットワーク状態 | `context.network.getState()` と `watchState()` でオンライン状態、Wi-Fi・モバイル・有線などの接続種別、従量制かどうかを取得する。VPNの利用などで判定できない項目は不明とし、特定のサーバーに接続できるかはアプリが判断する | サンプルで接続の切り替え、切断、復帰と、取得できない項目を区別できる |
| 秘密情報の保管 | `context.secrets.set/get/delete` を使い、サービスごとにOSの保護機能で値を保管する。保護機能が使えない環境では平文での保存を避け、利用できない理由を返す。鍵を外へ取り出せない方式での署名は別の課題とする | 保存・再取得・削除ができ、別サービスからの参照と、保護機能が使えない場合の保存を拒否できる |
| デスクトップのトレイ | 現在の [`createTray()`](../../../core/cef/src/browser/muon_client.cpp#L3368) はブラウザー単位で、ページ遷移や終了時に項目を削除する。所有するウィンドウを隠す方法で足りない場合に、アプリが所有してサービスから操作する `context.tray.create()` を検討する | ウィンドウを閉じてもメニュー操作を受け取れ、画面の再表示とアプリ終了時の項目の削除を確認できる |

## 6. macOS・iOSへの展開

以下は、plan31の残りの作業がマージされた後に確認する項目です。現時点ではパスの取得、許可の持続、バックグラウンドでの実行を共通APIの前提にしないことで、両OSへの対応に備えます。

### macOS

- [現在のダイアログ](../../../core/cef/src/platform/muon_macos_dialogs.mm#L83)は `NSOpenPanel` と `NSSavePanel` から得たURLをパスに変換します。文書参照を実装する際は、[App Sandboxを使う場合のファイルアクセス](https://developer.apple.com/documentation/security/accessing-files-from-the-macos-app-sandbox)を考慮し、選択した文書の利用開始と解放、別プロセスのサービスに渡せる権限、再起動後の再取得を確認します。
- [ファイルのコピー](../../../core/cef/src/plugins/builtin/muon_builtin_fs_macos.inc#L175)には `std::filesystem::copy_file` を使っています。第1段階の進捗表示と途中での中断を実現する方法を検討します。
- Finderからのドロップとドラッグによる書き出し、[AppKitでファイルやURLを開く操作](https://developer.apple.com/documentation/appkit/nsapplicationdelegate/application(_:open:))、共有メニューの送受信を個別に確認します。起動時にも起動後にも同じ形式の文書参照を受け取れるかを試します。
- 現在の[サービスホスト](../../../core/service-host/muon_service_host_linux.cpp#L688)はブラウザーのセッション終了時に停止します。メニューバーの項目からウィンドウを開き直す場合は、最後のウィンドウを閉じたときとアプリを終了したときのサービスの寿命を確認します。

### iOS

- [現在のファイル操作](../../../core/apple/ios/runtime.mm#L142)はアプリのDocuments直下のファイルを扱います。外部の文書は [UIDocumentPickerViewController](https://developer.apple.com/documentation/uikit/uidocumentpickerviewcontroller) で選択し、原本を開く場合とコピーを取り込む場合で、読み書きの権限と解放のタイミングを確認します。フォルダーやドラッグ＆ドロップも操作ごとに対応状況を調べます。
- [現在の実装](../../../core/apple/ios/runtime.mm#L187)では、画面の単位であるシーンがバックグラウンドに移るとページの資源を解放し、[SQLite接続やサービス参照も解放します](../../../core/apple/ios/services.mm#L158)。復帰後は古い参照を使わずに必要なものを再取得します。複数のシーンがある場合は、[URLを受け取るシーン](https://developer.apple.com/documentation/uikit/uiscenedelegate/scene(_:openurlcontexts:))とアプリ全体の状態を区別します。
- 共有シートからの送信と、他のアプリからの受信を分けます。受信に [Share Extension](https://developer.apple.com/library/archive/documentation/General/Conceptual/ExtensibilityPG/Share.html) を使う場合は、拡張用のビルド対象と署名、[App Groups](https://developer.apple.com/documentation/xcode/configuring-app-groups)を使う場合の共有領域、本体の次回起動までに文書を取り込む方法を検討します。本体をその場で起動できることは前提にしません。
- [iOSのバックグラウンド実行方式](https://developer.apple.com/documentation/backgroundtasks/choosing-background-strategies-for-your-app)ごとに、OSが許す処理と中断時の扱いを確認します。Androidの前景サービスと同じ継続動作を保証しません。AndroidのWorkManagerとの連携や、両OSでの定期実行は将来の検討課題です。

### サービスの対応範囲

両OSで利用できるのはC/C++とQuickJSのサービスで、SQLiteにも対応しています。現時点の[Apple向けビルド処理](../../../ui/apple/services.ts#L36)は自動起動、`io.http`、`io.server`、QuickJSからのネイティブプラグイン利用を拒否し、iOSでは `io.fs` も拒否します。

第7段階を移植するときは、各権限を扱えるか、macOSの別プロセスとiOSのアプリ内で同じ操作を提供できるかを個別に確認します。

サービスのHTTP通信に対応した後は、第7.3節の許可判定を両OSで使います。macOSでは承認と取り消しがサービスホストに届くこと、iOSではOSの通信制限も適用されることを確認します。

## 7. 検証の進め方と全体の完了条件

各段階でアプリから観測できる動作をテストにして、実装前に失敗し、実装後に成功することを確認します。ネイティブ処理、型定義、許可設定、サンプル、APIリファレンスを一緒に更新し、項目ごとにサンプルをビルドして起動できる状態でコミットします。

実装時は次の条件を一つずつ照合し、OSと実行環境ごとに結果を記録します。

- 第1～3段階のサンプルで、選択とドロップに同じ文書処理を使えます。コピー中の進捗と中断を確認でき、原本の編集と別の場所への書き出しを選べます。
- 第4～6段階のサンプルで、アプリの状態を観測でき、ファイルやURLによる起動と共有で届いた操作を処理できます。再読み込みや複数のウィンドウによる重複、失効した文書へのアクセスを扱えます。
- 第7段階のサンプルで、サービスの権限内での入出力、画面を閉じた後の継続と停止、ローカル通知を確認できます。HTTP通信は固定の許可先、実行時の承認、保存と取り消し、サブドメイン指定の各条件を満たし、リダイレクト先にも同じ判定を適用します。
- 第8段階は各候補の採否と理由を記録し、採用した項目について表の完了条件を満たします。
- Linux・Windows・Androidで、機能ごとの対応状況と実際の動作が一致します。simple・validateの両モードで、許可されていない操作を拒否します。未対応、判定不能、権限不足、利用者による取り消しをアプリから区別できます。
- 各段階のテストに加えて最後にリポジトリ全体の `npm test` を実行します。OSのダイアログ、ドラッグ＆ドロップ、ファイルの関連付け、共有、バックグラウンドへの移行は対象環境で操作して確認します。

macOS・iOSでの新機能の実装と実機確認、個別アプリの動作は今回の完了条件に含めません。
