# muon内蔵プラグインリファレンス

この章では、プラグイン名前空間と関数パスを分かりやすく示すため、`window.muon.*` 形式でAPIを表記しています。
これは `plugin.mode: "simple"` で実際に公開されるオブジェクト階層でもあります。
既定の `validate` モードでは、対応するvirtual moduleから関数をインポートして使用します。

Android WebViewバックエンドは、この章にあるデスクトップAPIの一部だけを公開します。Androidで利用できる関数とプラットフォーム固有の挙動は、[Android WebViewバックエンドの制約](./limitation.md#android-webviewバックエンド)と[Androidガイド](./android.md#設定とmuon-api)を参照してください。公開されない関数をno-opへ置き換えることはありません。

例えば `window.muon.executor.spawn` は、`plugin.plugins[].imports` またはVite `pluginAccess.plugins[].imports` で `muon.executor.spawn` を許可したうえで、
`muon:executor` から `spawn` をインポートします:

```ts
import { spawn } from "muon:executor";
```

## CEF版のHTTP・WebSocketサーバー

`window.muon.server.createServer(options)`は、作成元ページに属するloopbackサーバーを作成します。validateモードのimport元は`muon:server`、必要な許可は`muon.server.createServer`です。HTTPはFetch形式、WebSocketは接続ハンドルで扱います。任意のBearer認証を指定でき、MCPの公開にも利用できます。Androidには対応しません。[起動例・認証・生存期間・MCP連携](./local-server.md)

## 通知とAndroid固有機能

Android・Windows・Linuxのローカル通知は`muon.notifications`で操作します。Androidのシステムバー、通知権限・チャンネル、OS設定画面は`muon.android`以下にあります。CEF版には`muon.android`を公開しません。

| simpleモードの名前空間 | validateモードのimport元 | 用途 |
| --- | --- | --- |
| `window.muon.notifications` | `muon:notifications` | 通知の投稿、取り消し、操作イベント |
| `window.muon.android.systemBars` | `muon:android.systemBars` | システムバーと安全領域 |
| `window.muon.android.notifications` | `muon:android.notifications` | Androidの通知権限とチャンネル |
| `window.muon.android.settings` | `muon:android.settings` | アプリに関するOS設定画面 |

通知APIは`notifications.enabled: true`でビルドしたアプリだけに含まれます。関数の許可も必要です。validateモードでは、例えば`muon.notifications.post`を`imports[].allow`へ指定します。通知を無効にするビルドでは、通知関数のimportと許可設定も削除してください。[通知のビルド設定](./muon-json-reference.md#notificationsキー)

### 共通通知API

| 関数 | 戻り値 | 動作 |
| --- | --- | --- |
| `post(options)` | `Promise<void>` | 同じアプリ内の`id`を指定して投稿・更新する |
| `cancel(id)` | `Promise<void>` | 指定した通知を取り消す。存在しないIDも成功する |
| `getCapabilities()` | `Promise<MuonNotificationCapabilities>` | 環境が対応する機能と理由を取得する |
| `getStatus(category?)` | `Promise<MuonNotificationStatus>` | 現在の投稿可否を取得する |
| `watchEvents(listener)` | `Promise<MuonNotificationWatcher>` | このページで新しく受け取った操作を購読する |
| `getPendingEvents()` | `Promise<readonly MuonNotificationEvent[]>` | 未受領イベントを古い順に取得する。取得だけでは削除しない |
| `acknowledgeEvent(eventId)` | `Promise<void>` | 処理済みイベントの受領を確認し、未受領一覧から削除する |

`post()`の必須項目は文字列の`id`、`title`、`body`です。`category`は用途を表す識別子で、省略時には`notifications.defaultCategory`を使用します。Androidでは登録済みチャンネルと対応付けます。CEFでは任意の用途分類を指定でき、Android用のチャンネル設定は不要です。

```ts
import { getCapabilities, post } from "muon:notifications";

const capabilities = await getCapabilities();
await post({
  id: "order-42",
  title: "Order ready",
  body: "Your order is ready to collect.",
  category: "orders",
  data: { orderId: 42 },
  ...(capabilities.actions.state === "supported"
    ? { actions: [{ id: "view", title: "View order" }] }
    : {}),
});
```

`id`と`category`は最大128、`title`は最大1024、`body`は最大4096 UTF-16コード単位です。`body`は空文字でも構いません。`data`にはJSONで表せる値を渡せます。上限はUTF-8で16 KiB、深さ64で、省略時のイベントデータは`null`です。関数や循環参照は保存できません。`actions`は最大3件で、各`id`と`title`は空でない最大128コード単位の文字列です。操作IDは通知内で重複できません。

`post()`は暗黙に権限を要求しません。無効化を検出した場合、Androidで未登録の分類を指定した場合、非対応の追加ボタンなどを指定した場合はPromiseを拒否します。成功はOSへの投稿要求が完了したことを表し、バナーの表示やユーザーの閲覧を保証しません。OSの通知抑止や保持方針も適用されます。[Androidの通知権限](https://developer.android.com/develop/ui/views/notifications/notification-permission)、[Linuxの通知仕様](https://specifications.freedesktop.org/notification/latest/)

`getCapabilities()`の各項目は`{ state, reason }`です。`state`は`supported`、`unsupported`、`unknown`のいずれかで、説明が不要な`reason`は`null`です。

| 項目 | 確認する機能 |
| --- | --- |
| `interaction` | 実行中のアプリへの通知操作の配送 |
| `launch` | 終了済みアプリの起動と操作の配送 |
| `persistence` | 通常のプロセス終了後の通知保持 |
| `actions` | 名前付き追加ボタン |
| `appStatus` | アプリ全体の投稿可否の取得 |
| `categoryStatus` | 用途分類別のOS設定の取得 |

機能への対応と現在の投稿可否は別です。`getStatus()`は`app`と`category`を返し、投稿可否の`state`は`enabled`、`disabled`、`unknown`です。引数を省略した場合の`category`は`null`で、既定分類を暗黙には調べません。分類を指定した場合はその`id`も返します。Linuxでは全体・分類別、Windowsでは分類別の状態を取得できず、`unknown`になる場合があります。`unknown`を許可済みと解釈しないでください。

### 通知イベントと受領確認

イベントは`{ eventId, id, type, actionId, data }`です。通常の通知クリックは`type: "activate"`と`actionId: null`、追加ボタンは`type: "action"`と指定した操作IDを返します。`"default"`という操作IDも通常クリックと区別します。`data`は操作された投稿時点の値です。

購読を開始してから未受領一覧を読み、`eventId`で重複を除いて処理してください。コールバックが正常終了しても自動では受領確認しません。アプリの処理が完了した後に`acknowledgeEvent(eventId)`を呼びます。アプリの処理と受領確認の間に終了すると再配送されるため、注文の確定など重複実行できない処理には、保存した`eventId`を使ったアプリ側の重複対策も必要です。

`watchEvents()`は既存イベントを再配送せず、新しい操作だけを通知します。リスナーは購読ごとに順番に呼ばれます。戻り値の`close()`で解除でき、ページ破棄でも解除されます。解除しても通知と未受領イベントは残ります。複数ページに同じイベントが届く場合があり、受領確認はアプリ全体へ作用します。すでに開始したコールバックは取り消しません。

保存には上限があります。未操作の投稿と未受領イベントは合計256枠で、満杯の場合は新しい投稿を拒否します。未操作の投稿は投稿後30日、未受領イベントは受信後30日で期限切れになります。OSやユーザーが通知を消しただけでは枠を解放しないため、不要になったIDは`cancel()`で取り消してください。同じIDの更新は未操作の旧投稿を無効にし、受信済みイベントは保持します。古い投稿への遅れた操作から新しいイベントを作ることはありません。

Linuxでは更新中に新旧通知が一時的に並ぶ場合があります。OSへの投稿とローカル保存は一つの原子的な処理ではありません。AndroidのAPK更新ではOSが既存通知を削除する場合があり、自動再投稿はしません。同じアプリIDとデータを維持する更新では、保存済みの未受領イベントを取得できます。アンインストールやデータ消去は保持の対象外です。[Androidのパッケージ変更と通知削除](https://android.googlesource.com/platform/frameworks/base/+/1cdfff555f4a21f71ccc978290e2e212e2f8b168/services/core/java/com/android/server/notification/NotificationManagerService.java#2010)

CEFの起動対応条件、更新・削除の手順は[通知の配布登録](./package-install-location-advanced-topics.md#通知の配布登録)を参照してください。

### Androidのシステムバーと安全領域

| 関数 | 戻り値 | 動作 |
| --- | --- | --- |
| `configure(options)` | `Promise<void>` | 上下のバーの表示、アイコン色、コンテンツ配置を要求する |
| `getState()` | `Promise<MuonAndroidSystemBarsState>` | 要求値`requested`とOSの報告値`actual`を取得する |
| `getInsets()` | `Promise<MuonAndroidSystemBarsInsets>` | 初回の画面情報を待ち、現在の余白を取得する |
| `watchInsets(listener)` | `Promise<MuonAndroidInsetsWatcher>` | 初回と以降の余白変化を購読する。`close()`で解除する |

`configure()`は部分更新です。`statusBar`と`navigationBar`へ`visible`と`icons: "light" | "dark"`を指定し、省略した値は維持します。`contentLayout`は`safe-area`または`edge-to-edge`です。非対応項目や不正値は拒否し、要求全体を部分的には適用しません。API 24・25ではナビゲーションバーの濃色アイコンを指定できません。

`requested`はアプリの要求値で、ユーザーのスワイプによる一時表示では変わりません。`actual`はAndroidの公開APIが報告する値です。初期化前は各バーの`visible`と`icons`が`null`になります。画面上の描画を測定した値ではなく、一時表示を「非表示」と報告する場合があります。API 29以前ではAndroidXのInsets情報に基づく近似も含まれます。[WindowInsets.isVisible](https://developer.android.com/reference/android/view/WindowInsets#isVisible(int))、[AndroidのInsetsController](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/core/java/android/view/InsetsController.java)

`browser.enterFullscreen()`は上下を非表示、`exitFullscreen()`は上下を表示する要求として状態を共有します。これらの操作はアイコン色と配置方式を変更しません。`configure()`の完了は要求の適用であり、OSアニメーションの終了ではありません。

Insetsは画面の端からの距離で、`top`、`right`、`bottom`、`left`をCSSピクセルで返します。`systemBars`は表示中のバー、`displayCutout`はノッチなどの欠けた領域、`systemGestures`はジェスチャー予約領域、`ime`はソフトウェアキーボードです。`safeArea`はバーとカットアウトの辺ごとの最大値です。キーボードとジェスチャー領域は自動では合算しません。

`safe-area`ではネイティブ側が安全領域を確保し、Web側の追加余白`contentSafeArea`は0になります。`edge-to-edge`ではWeb側で配置します。CSS変数`--muon-safe-area-top`、`--muon-safe-area-right`、`--muon-safe-area-bottom`、`--muon-safe-area-left`は`contentSafeArea`に対応し、回転やズームで更新されます。Android版では、この変数と同じ余白をCSSの`env(safe-area-inset-*)`で重ねて加えないでください。

```css
.app-controls {
  padding: var(--muon-safe-area-top, 0px)
    var(--muon-safe-area-right, 0px)
    var(--muon-safe-area-bottom, 0px)
    var(--muon-safe-area-left, 0px);
}
```

起動時の配置とバー設定は[Androidガイド](./android.md#システムバーと安全領域)を参照してください。

### Androidの通知権限とチャンネル

| 関数 | 動作 |
| --- | --- |
| `getCapabilities()` | Android固有の`channels`の対応状況を取得する |
| `ensureChannel(options)` | チャンネルを登録し、OSに保存された設定を返す |
| `getChannel(id)` | 現在のチャンネル設定を返す。未登録なら`null` |

通知の権限は `muon.permissions.getState("notifications")` で照会し、`muon.permissions.request("notifications")` で要求します。API 33 未満ではどちらも `"not-required"` を返します。OS 設定で通知を無効にした場合もあるため、投稿できるかを調べるときは `muon.notifications.getStatus()` の `app.state` を確認してください。[Android の通知権限](https://developer.android.com/develop/ui/views/notifications/notification-permission)

チャンネルはAPI 26以降で利用できます。登録には`id`、`name`、`importance: "min" | "low" | "default" | "high"`を指定し、`description`は省略できます。既存チャンネルのユーザー設定は上書きしません。戻り値は`{ id, name, description, importance, enabled }`で、無効化された重要度は`none`です。API 24・25ではチャンネル操作を拒否し、ビルド時に宣言した用途分類だけに投稿できます。[Androidのチャンネル仕様](https://developer.android.com/develop/ui/views/notifications/channels)

### AndroidのOS設定画面

`isAvailable(target)`は画面そのものの利用可否を返します。`open(target, options?)`は前面Activityから画面を開き、`{ requestedTarget, target, fallbackUsed }`を返します。設定変更の有無を返すAPIではありません。復帰後に権限や状態を再取得してください。

`target`には`"app-details"`、`"notifications"`、`{ type: "notification-channel", channelId }`を指定できます。チャンネル画面はAPI 26以降の登録済みIDが必要です。通知専用画面がない場合、`{ fallback: "app-details" }`を明示したときだけアプリ情報へ切り替えます。API 24・25の通知専用画面は非対応です。Activityが利用できない場合や遷移先がない場合はPromiseを拒否します。[Androidの設定画面アクション](https://developer.android.com/reference/android/provider/Settings)

## muon.sqlite名前空間

Linux、Windows、macOS、Android、iOSでアプリのSQLiteデータベースを開けます。[muon.jsonの設定](./muon-json-reference.md#sqliteキー)でデータベースを登録し、画面に `pageAccess` と `muon.sqlite.open` を許可してください。`simple` モードでは `window.muon.sqlite.open()` を使います。`validate` モードでは次のように書きます。

```ts
import { open } from "muon:sqlite";

async function readNotes(signal: AbortSignal) {
  await using db = await open("notes", { busyTimeoutMs: 2000, signal });
  await db.execute(
    "CREATE TABLE IF NOT EXISTS notes(id INTEGER PRIMARY KEY, title TEXT NOT NULL)",
    [],
    { signal },
  );
  await db.execute("INSERT INTO notes(title) VALUES(?)", ["買い物"], { signal });
  const sql = "SELECT id, title FROM notes WHERE id > ? ORDER BY id";
  for await (const note of db.query<{ id: bigint; title: string }>(sql, [0], { signal })) {
    console.log(note.id, note.title);
    if (note.title === "買い物") break;
  }
}
```

### open(name, options?)

`open()` は呼び出すたびに独立した接続を作り、`Promise<MuonSqliteDatabase>` を返します。`options` の各項目は省略できます。

| 項目 | 既定値 | 動作 |
| --- | --- | --- |
| `readOnly` | `read` 権限なら `true`、`read-write` なら `false` | `true` で読み取り専用にします。`read` 権限で `false` を指定すると `permission-denied` になります。 |
| `create` | 読み取り専用なら `false`、それ以外は `true` | `false` でファイルがなければ `not-found` になります。読み取り専用では `true` を指定できません。 |
| `busyTimeoutMs` | `5000` | ロックを待つ上限をミリ秒で指定します。0〜2,147,483,647の整数を指定でき、0なら待ちません。 |
| `foreignKeys` | `true` | この接続で外部キー制約を検査します。 |
| `synchronous` | `"full"` | `"normal"` は同期回数を減らしますが、[電源断などで直近の更新を失う場合があります](https://www.sqlite.org/pragma.html#pragma_synchronous)。 |
| `cacheSizeKiB` | SQLiteの既定値 | 接続ごとのページキャッシュ容量の目安をKiB単位で指定します。1〜2,147,483,647の整数を指定できます。 |
| `integerMode` | `"bigint"` | `"number"` にすると、整数列が安全な整数の範囲を超えたときに `invalid-input` になります。 |
| `signal` | 画面では指定なし | `AbortSignal` で接続処理を中断できます。接続後の操作には個別に渡します。 |

### 接続を使う

| 操作 | 結果 |
| --- | --- |
| `query<T>(sql, params?, options?)` | 読み取り位置を保持するカーソル `MuonSqliteCursor<T>` を返します。最初の `next()` で検索を始め、`for await...of` で1行ずつ取り出せます。 |
| `get<T>(sql, params?, options?)` | 先頭の1行だけを返します。0件なら `undefined` です。 |
| `all<T>(sql, params?, options?)` | 全件を配列に集めます。件数が少ない検索向きです。 |
| `execute(sql, params?, options?)` | 更新またはテーブル作成を1文実行し、`changes` と `lastInsertRowId` を `bigint` で返します。 |
| `transaction(statements, options?)` | `{ sql, params? }` の配列を順に実行し、確定後に各文の結果を同じ順序で返します。途中で失敗すると全体を取り消します。 |
| `release(options?)` | 接続とそのカーソルを解放します。繰り返し呼べます。 |

SQLは1項目につき1文です。`?` の順に `params` の値を渡してください。`null`、文字列、`Uint8Array`、符号付き64ビットの `bigint`、有限の `number` を使えます。整数の `number` は安全な範囲に限ります。結果行は列名をキーとするオブジェクトです。重複する列名には `AS` で別名を付けてください。型引数 `T` は実行時に検査しません。

検索は読み取り専用です。更新では `RETURNING` を使えません。トランザクションの開始や終了、`ATTACH`、`DETACH`、`VACUUM`、`PRAGMA`、拡張機能の読み込みも許可していません。

`query()` は呼び出し元が読み進めるたびに、最大64行、通常は256 KiB以内のまとまりで取得します。単独で256 KiBを超える行は1行で受け取ります。列名などを含めて1行が1 MiBに収まらない場合は `size-limit` です。画面ではBLOBを16進数に変換するため、転送時には元の2倍の長さになります。SQLの並べ替えや呼び出し元が保持した行には別にメモリが必要です。

### 接続とカーソルを解放する

接続とカーソルは `Releaseable` と `AsyncReleaseable` を実装しています。[`await using` と `using`](https://www.typescriptlang.org/docs/handbook/variable-declarations.html#await-using-declarations) の違いは、スコープを抜けるときに解放の完了を待つかどうかです。例外が起きたときも同じように解放します。

| 宣言 | スコープを抜けるときの動作 |
| --- | --- |
| `await using` | `[Symbol.asyncDispose]()` を呼び、解放が終わるまで待ちます。 |
| `using` | `[Symbol.dispose]()` で解放を開始し、完了を待たずに次の処理へ進みます。 |

明示的に解放するときは `await db.release()` を使います。`for await...of` を `break` や例外で抜けたときはカーソルだけが解放され、同じ接続を再利用できます。手動で `next()` を呼ぶ場合も `await using cursor = db.query(sql)` と書くか、`finally` で `await cursor.release()` を呼んでください。

カーソルが残る接続で別のSQLを実行すると `cursor-active` になります。並行して更新する場合はもう1つ接続を開いてください。

### 操作の中断とエラー

各操作の `options.signal` で待機や実行を中断できます。画面で受け取るのは `signal.reason` または `AbortError` です。更新はコミットに入る前なら取り消し、入った後は確定結果を返します。`release({ signal })` は待機を取り消しても解放を続けます。完了を待つには再び `release()` を呼んでください。

ロックの競合は `busy`、制約違反は `constraint`、SQLの構文エラーは `sql-error` です。画面とサービスが同時に使う場合は[更新の見え方と競合](./services.md#画面とsqliteを共有する)も確認してください。

## muon.services名前空間

`window.muon.services`は、`muon.json`に登録したサービスを操作します。`validate`モードでは`muon:services`からimportします。利用には`muon.services.*`などの許可が必要です。

| 関数 | 戻り値 | 内容 |
| --- | --- | --- |
| `acquire(id)` | `Promise<MuonServiceHandle>` | 起動を待って、そのページが所有する参照を取得します。 |
| `getState(id)` | `Promise<MuonServiceState>` | 参照を増やさずに設定と実行状態を取得します。 |
| `watchState(id, listener)` | `Promise<MuonServiceWatcher>` | 参照を増やさずに状態を監視します。`close()`で監視を終了します。 |
| `setAutostart(id, enabled)` | `Promise<void>` | 利用者の設定を保存し、ホストの常駐参照を変更します。他ページの参照は維持します。 |

ハンドルは`call(method, args, options?)`、`subscribe(event, listener)`、`release()`を持ちます。取得ごとに独立した参照になり、ページ破棄時にも回収されます。引数の型、コールバックの寿命、イベント、OFF後の動作は[サービスのガイド](services.md)を参照してください。

## muon.share名前空間

Androidでは `await muon.share.send({ title, text, files })` で共有先を選ぶ画面を開きます。`files` はアプリのファイル領域にあるファイルのパスです。共有用のコピーに一時的な読み取り権限を付けて渡します。`status` が `opened` なら選択画面の起動を要求できました。選択の取り消し、引き渡し、相手側での処理結果は判定できません。

受信するには `muon.json` に、例えば `"share": { "receive": { "mimeTypes": ["text/plain", "image/*"], "multiple": true } }` を追加します。`muon.activation` の `share` イベントで `text` と `documents` を受け取ります。添付ファイルは最大32件です。表示名を保存先のパスに使わず、アプリで保存先を指定します。

`getCapabilities()` で `send` と `receive` の対応状況を個別に確認できます。LinuxとWindowsのCEFではどちらも未対応です。

## muon.activation名前空間

ファイルやURLを開く操作を受け取るには、`muon.json` に対象を宣言します。

```json
{
  "activation": {
    "fileTypes": [{ "name": "Text", "extensions": ["txt"], "mimeTypes": ["text/plain"] }],
    "urlSchemes": ["myeditor"]
  }
}
```

LinuxではデスクトップエントリーにMIME型を登録します。Windowsでは配布先で `Register-Muon.ps1` を実行し、現在の利用者に対して関連付けを登録します。解除時には同じ場所で `-Remove` を付けて実行します。Androidではビルド時にIntentフィルターを生成します。受信時にデスクトップでは拡張子、AndroidではプロバイダーのMIME型を確認します。

`await muon.activation.getCapabilities()` を呼ぶと、ファイル（`openFiles`）と独自URL（`openUrl`）を開く設定の有無、起動中の受信（`whileRunning`）、終了後の起動（`launch`）を個別に調べられます。LinuxとWindowsでは設定があっても、OSへの登録を確認できないため `launch.state` は `unknown` です。未処理の操作はプロセス終了時に失われるため、`persistence.state` は `unsupported` です。

`await muon.activation.watchEvents(listener)` で購読し、`getPendingEvents()` で未処理分を取得します。両方から届いた操作は `eventId` で識別します。`type` が `open-files` の場合は `documents` にページ専用の読み取り専用参照が入ります。`unavailable` が真なら、読めなかった文書を再選択できます。`open-url` の `url` は外部から来た文字列です。遷移や通信の前にアプリで内容を確認してください。

処理するウィンドウを選び、処理後に `acknowledgeEvent(eventId)` を呼びます。同じIDで複数回呼べます。購読の `close()` や再読み込みでは未処理分を消しません。最大64件をプロセス内に保ちます。参照はページごとに発行し、不要になったら `release()` で解放します。権限を個別に指定する場合は `muon.activation` の `read`、`copyTo`、`release` も指定します。

## muon.app名前空間

`getState()` でアプリ全体の状態を取得します。`windowCount` は全ウィンドウの数、`visibleWindowCount` は表示しているウィンドウの数です。`foreground` は少なくとも1枚が表示中か、`active` はいずれかがアクティブかを表します。取得できない値は `null` です。

`await muon.app.watchState(({ type, state }) => …)` は、最初の状態とその後の変化を `changed` で通知します。戻り値の `close()` で購読を終了します。Androidでは最後のActivityが停止したときに `suspending`、最初のActivityが再開したときに `resumed` も届きます。`getCapabilities()` でこれらの通知と `memoryPressure` の対応状況を確認できます。プロセス終了前に通知が届く保証はありません。

## ファイルのドロップ

`muon.browser.getFileDragCapabilities()` は、受け取り（`receive`）と送り出し（`send`）の対応状況を個別に返します。Linux・WindowsのCEFではファイルを受け取れます。Androidでは文書選択を使います。どちらも送り出しには対応していないため、外部へ保存する場合は `muon.documents.exportFile()` を使います。

CEFで `await muon.browser.watchFileDrops(({ documents, x, y }) => …)` を呼ぶと、ドロップを確定したページに読み取り専用の文書参照が届きます。座標の単位は表示領域の左上を原点とするCSSピクセルです。ドラッグを取り消した場合、ファイル入力欄で受け取った場合やページ側で処理済みの場合は通知しません。

`read()` で一度に読めるのは64 MiBまでです。`copyTo()` は保存先と同じ場所に一時ファイルを作ります。validateモードでは第2引数に `{ fs }` を渡します。`fs` には `muon:fs` の `writeFile`、`copyFile`、`unlink` が必要です。購読の `close()` で通知を止め、各文書の `release()` で参照を解放します。

## muon.browser名前空間

`window.muon.browser` は、現在のmuonブラウザウインドウとページ表示を操作します。

| 関数                  | 引数                | 戻り値          | 説明                                                             |
| :-------------------- | :------------------ | :-------------- | :--------------------------------------------------------------- |
| `reload()`            | なし                | `Promise<void>` | 現在のページを再読み込みします。                                 |
| `hardReload()`        | なし                | `Promise<void>` | キャッシュを無視して現在のページを再読み込みします。             |
| `toggleFullscreen()`  | なし                | `Promise<void>` | フルスクリーン状態を切り替えます。                               |
| `enterFullscreen()`   | なし                | `Promise<void>` | フルスクリーン状態にします。                                     |
| `exitFullscreen()`    | なし                | `Promise<void>` | フルスクリーン状態を解除します。                                 |
| `zoomIn()`            | なし                | `Promise<void>` | ページのズームレベルを上げます。                                 |
| `zoomOut()`           | なし                | `Promise<void>` | ページのズームレベルを下げます。                                 |
| `resetZoom()`         | なし                | `Promise<void>` | ページのズームレベルを初期値へ戻します。                         |
| `show()`              | なし                | `Promise<void>` | 現在のウインドウを表示します。                                   |
| `hide()`              | なし                | `Promise<void>` | 現在のウインドウを非表示にします。                               |
| `focus()`             | なし                | `Promise<void>` | 現在のウインドウをフォーカスします。                             |
| `blur()`              | なし                | `Promise<void>` | 現在のウインドウのフォーカスを外します。                         |
| `minimize()`          | なし                | `Promise<void>` | 現在のウインドウを最小化します。                                 |
| `maximize()`          | なし                | `Promise<void>` | 現在のウインドウを最大化します。                                 |
| `restore()`           | なし                | `Promise<void>` | 最小化または最大化されたウインドウを通常状態に戻します。         |
| `getWindowBounds()`   | なし                | `Promise<MuonWindowBounds>` | 現在のトップレベルウインドウ領域を取得します。             |
| `setWindowBounds(bounds)` | `bounds: MuonWindowBounds` | `Promise<void>` | 現在のトップレベルウインドウ領域の変更を要求します。     |
| `setContextMenuItems(items, handler?)` | `items: MuonBrowserContextMenuItem[]`, `handler?: (command) => void` | `Promise<void>` | ネイティブコンテキストメニューへ追加するカスタム項目を登録します。 |
| `clearContextMenuItems()` | なし | `Promise<void>` | 登録済みカスタムコンテキストメニュー項目を解除します。 |
| `createTray(options, handler?)` | `options: MuonBrowserTrayOptions`, `handler?: (event) => void` | `Promise<string>` | ブラウザ所有のシステムトレイ項目を作成します。 |
| `setTrayMenu(id, items, handler?)` | `id: string`, `items: MuonBrowserTrayMenuItem[]`, `handler?: (event) => void` | `Promise<void>` | システムトレイ項目のメニューとイベントハンドラを置き換えます。 |
| `setTrayIcon(id, iconPath)` | `id: string`, `iconPath: string` | `Promise<void>` | システムトレイ項目のPNGアイコンを置き換えます。 |
| `setTrayTooltip(id, tooltip)` | `id: string`, `tooltip: string \| null` | `Promise<void>` | システムトレイ項目のツールチップを設定または解除します。 |
| `removeTray(id)` | `id: string` | `Promise<void>` | システムトレイ項目を削除します。 |
| `setTitleBarVisibility(visible)` | `visible: boolean` | `Promise<void>` | タイトルバーの表示/非表示を切り替えます。                         |
| `setTitleBarIcon(path)` | `path: string \| null` | `Promise<void>` | 現在のウインドウのタイトルバーアイコンを設定または解除します。 |
| `close()`             | なし                | `Promise<void>` | 現在のウインドウを閉じます。                                     |
| `shutdown(exitCode?)` | `exitCode?: number` | `Promise<void>` | サービスを含むアプリ全体を終了します。`exitCode` を省略した場合は `0` です。 |
| `recycle()`           | なし                | `Promise<void>` | muonプロセスを終了し、起動元が対応している場合は自動再起動します。 |

- `reload()`, `hardReload()`, `close()`, `shutdown()`, `recycle()` はページコンテキストの破棄やプロセス終了を伴うため、返されたPromiseを観測する前にJavaScript側の実行環境が消えることがあります。
- `recycle()` は `muon-launcher` や `muon run` など、起動元がリサイクル終了コードに対応している場合だけ自動再起動します。`shutdown(88)` はリサイクル用の予約終了コードのため拒否されます。
- `close()` は、対象ウインドウが所有しているモーダルファイルダイアログを中断してからウインドウを閉じます。
- `getWindowBounds()` と `setWindowBounds()` の bounds はブラウザ表示領域ではなく、muonカスタムタイトルバーやネイティブフレームを含むトップレベルウインドウ領域です。
  座標とサイズの単位はCEF Viewsと同じDIP screen coordinatesです。
  `setWindowBounds()` では `x`, `y`, `width`, `height` に32bit符号付き整数範囲のsafe integerを指定し、`width` と `height` は1以上である必要があります。
  Waylandではトップレベルウインドウの配置がcompositorに管理されるため、位置やサイズの要求が無視または調整されることがあります。
  厳密な位置制御が必要な場合はX11バックエンド（例: `--ozone-platform=x11`）を使用して下さい。
- `setContextMenuItems()` はブラウザウインドウ単位で1つの登録を保持し、再度呼び出すと置き換えます。
  main frame navigation、ブラウザ終了、`clearContextMenuItems()` で登録は解除されます。
  通常項目は `id`, `label`, `enabled`, `placement`, `when` を指定でき、セパレータは `type: "separator"` を指定します。
  `placement` は `"start"`, `"afterEdit"`, `"end"` のいずれかで、省略時は `"end"` です。
  `when` には `editable`, `selection`, `link`, `image`, `canCopy`, `canPaste` のboolean条件を指定出来ます。
  `id` は空文字、制御文字、`muon.` 始まり、`standard.` 始まりを使用出来ません。
- `createTray()` はブラウザウインドウ単位でトレイ項目を保持し、main frame navigation、ブラウザ終了、`removeTray()` で削除されます。
  live中のトレイ項目はブラウザウインドウごとに16個、プロセス全体で64個までです。上限を超える作成要求はネイティブリソースを確保する前に拒否されます。
  `options.id` を省略するとmuonが一意なIDを生成して返します。
  `id` は空文字、制御文字、`muon.` 始まり、`standard.` 始まりを使用出来ません。
  メニュー項目は通常項目、`type: "separator"`、`type: "checkbox"`、`type: "radio"` に対応します。
- `setTitleBarVisibility()` はmuonカスタムタイトルバーの表示/非表示を切り替えます。
  Linux X11のネイティブタイトルバーでは、ウインドウマネージャーへネイティブ装飾の表示/非表示ヒントを設定します。
  このヒントはウインドウマネージャー依存であり、非対応環境では反映されないことがあります。
- `setTitleBarIcon()` はアイコンのアセットパスを受け取り、`null` を指定すると現在のウインドウのタイトルバーアイコンを解除します。
  `path` には `"asset://main/icons/app.png"` のような `asset://main/` URL、または `"icons/app.png"` のような `main` からの相対アセットパスを指定します。
  PNGはエンコード済みデータが1 MiB以下、幅・高さが各256 px以下、総画素数が65,536以下である必要があります。この制限は`createTray()`と`setTrayIcon()`で指定するPNGにも適用されます。
  `"muon"` タイトルバーではSVGなどブラウザが表示できる画像形式を指定出来ます。
  `"native"` タイトルバーではPNG以外を指定するとPromiseが拒否されます。

```js
await window.muon.browser.zoomIn();
await window.muon.browser.resetZoom();
const bounds = await window.muon.browser.getWindowBounds();
await window.muon.browser.setWindowBounds({
  ...bounds,
  width: 960,
  height: 640,
});
await window.muon.browser.setContextMenuItems(
  [
    {
      id: "app.searchSelection",
      label: "Search Selection",
      placement: "afterEdit",
      when: { selection: true },
    },
    { type: "separator", placement: "end" },
  ],
  (command) => {
    console.log(command.id, command.selectionText);
  },
);
const trayId = await window.muon.browser.createTray(
  {
    id: "main",
    icon: "icons/app.png",
    tooltip: "Ready",
    menu: [
      { id: "open", label: "Open" },
      { type: "separator" },
      { id: "quit", label: "Quit" },
    ],
  },
  async (event) => {
    if (event.type === "activate" || event.id === "open") {
      await window.muon.browser.show();
      return;
    }
    if (event.type === "menu" && event.id === "quit") {
      await window.muon.browser.shutdown(0);
    }
  },
);
await window.muon.browser.setTrayTooltip(trayId, "Running");
await window.muon.browser.setTitleBarVisibility(false);
await window.muon.browser.setTitleBarIcon("icons/app.png");
await window.muon.browser.shutdown(0);
await window.muon.browser.recycle();
```

## muon.launcher名前空間

`window.muon.launcher` で、配布アプリのCEF更新を確認し、準備と適用予約のタイミングを制御できます。
初回起動時の同梱、バージョンの選び方、4種類の更新モードについては[CEFバイナリ更新の詳細](./cef-binary-update-details-advanced-topics.md)を参照してください。

| 関数 | 戻り値 | 動作 |
| --- | --- | --- |
| `getSettings()` | `Promise<MuonLauncherSettings>` | 有効な設定を取得します。 |
| `setSettings(settings)` | `Promise<void>` | `MuonLauncherSettingsPatch` で指定した設定を保存します。`null` はその項目を既定値に戻します。 |
| `triggerUpdate()` | `Promise<void>` | 次回起動時にCEFと必要なNode.jsのカタログを更新するよう予約します。 |
| `getCefUpdateState()` | `Promise<MuonCefUpdateState>` | 通信を行わず現在の状態を取得します。 |
| `watchCefUpdate(listener)` | `Promise<{ close(): Promise<void> }>` | 現在の状態と以後の変化を通知します。`await subscription.close()` で購読を終了できます。 |
| `checkCefUpdate()` | `Promise<MuonCefUpdateState>` | 今すぐ更新を確認します。その後の自動処理は更新モードに従います。 |
| `prepareCefUpdate(candidateId)` | `Promise<MuonCefUpdateState>` | 指定した候補をバックグラウンドでダウンロードし、検証して展開します。 |
| `scheduleCefUpdate(candidateId)` | `Promise<boolean>` | 次回起動時の適用を予約します。新たに予約を保存できた場合だけ `true` を返します。 |
| `cancelCefUpdate(operationId)` | `Promise<boolean>` | 指定した確認処理や準備処理を中止できた場合に `true` を返します。 |

各関数を使用するページには、プラグインの権限設定で該当する関数の呼び出しを許可してください。
設定で自動処理の範囲を広げる場合は、その処理を行う権限も必要です。
`cefVersionPolicy` と `cefExactVersion` はCEF専用です。Node.jsのバージョンはサービスの要件に従って決まります。

### アプリの都合に合わせて更新を案内する

`muon.json` で `launcher.defaultVersionPolicy` を `compat-latest`、`launcher.cefUpdateMode` を `prepare-only` にした例です。
ファイルの保存が完了したときなどに `offerCefUpdate()` を呼びます。`askCefUpdate()` はアプリが用意する確認ダイアログです。

```ts
async function offerCefUpdate() {
  const { launcher, browser } = window.muon;
  const state = await launcher.getCefUpdateState();
  if (state.phase !== "ready" || !state.candidate) return;

  const { id, version } = state.candidate;
  const choice = await askCefUpdate(state.currentVersion, version);
  if (choice !== "restart" && choice !== "next-start") return;

  const scheduled = await launcher.scheduleCefUpdate(id);
  if (scheduled && choice === "restart") await browser.recycle();
}
```

「今すぐ再起動して更新」なら `restart`、「次回起動時に更新」なら `next-start` を返します。
「今回は見送る」を選んだ場合やダイアログを閉じた場合は予約しません。確認中に候補が変わった場合や、別の画面で予約済みの場合も再起動しません。
予約の保存に失敗するとPromiseが拒否されるため、呼び出し側でエラーを表示できます。

### ダウンロード前に確認する

`check-only` では、状態が `available` のときに `candidate.version` と `candidate.sizeBytes` を表示できます。
`manual` では、先に `await launcher.checkCefUpdate()` を呼びます。利用者の同意を得たら `await launcher.prepareCefUpdate(candidate.id)` を呼び、戻り値の `phase` が `ready` になったことを確認してから予約します。

進捗は `watchCefUpdate()` で購読できます。ダウンロード中は `receivedBytes` と、総量が分かる場合は `totalBytes` を参照できます。
ページを閉じると購読が終了します。アプリが動いていれば準備は続くため、新しいページでも状態を取得できます。

## muon.environments名前空間

`window.muon.environments` は、muonプロセスの環境情報と、ユーザーセッション開始時にUIを表示する設定を扱います。サービスの自動起動は`muon.services.setAutostart()`で別に管理します。いずれかのサービスが自動起動ONなら、UIの自動表示をOFFにしてもOSの起動登録を維持します。

| 関数                    | 引数               | 戻り値                            | 説明                                                                                                            |
| :---------------------- | :----------------- | :-------------------------------- | :-------------------------------------------------------------------------------------------------------------- |
| `getVariables()`        | なし               | `Promise<Record<string, string>>` | 現在のプロセス環境変数を返します。                                                                              |
| `getConfigValues()`     | なし               | `Promise<Record<string, string>>` | トップレベルのアプリケーション `config` の実効値を返します。                                                    |
| `getCommandLine()`      | なし               | `Promise<string[]>`               | muon起動時に記録されたコマンドラインを返します。利用可能な場合は `argv[0]` も含みます。                         |
| `getProcessId()`        | なし               | `Promise<number>`                 | ネイティブmuonプロセスIDを返します。                                                                            |
| `getRuntimeInfo()`      | なし               | `Promise<MuonRuntimeInfo>`        | 現在のバックエンドに応じたruntime情報を返します。                                                               |
| `getAutostart()`        | なし               | `Promise<boolean \| undefined>`   | ユーザーセッション開始時にUIを自動表示する設定を返します。判別不能な場合は `undefined` です。 |
| `setAutostart(enabled)` | `enabled: boolean` | `Promise<void>`                   | UIの自動表示を有効または無効にします。サービスの自動起動設定は変更しません。 |

- `getRuntimeInfo()` は `backend` で分岐する型を返します。
  `backend === "cef"` の場合は、従来のmuon-coreビルド情報、参照CEF情報、実行中CEF情報を返します。`muonCore` には `version`, `gitCommitHash`, `buildDate`, `gitCommitDate` が含まれ、日付はISO 8601形式です。
  `backend === "android-webview"` の場合は、Android OS version/API level、ABI、application ID/version、WebView provider package/versionを返します。CEF固有fieldは存在しません。
- Android WebViewバックエンドで公開されるenvironment関数は、`getVariables()`, `getConfigValues()`, `getProcessId()`, `getRuntimeInfo()`です。`getCommandLine()`, `getAutostart()`, `setAutostart()`は公開されません。
- Androidはapp processを再生成できるため、process IDやruntime情報をinstallation IDまたは永続的なsession IDとして使用しないでください。
- `getAutostart()` と `setAutostart()` は、起動時のlaunch sourceに応じたプラットフォームバックエンドを使用します。
  POSIX desktopではXDG Autostart、Windowsでは現在のユーザーのRun registry entryを使用します。

Windowsの自動起動では、引用符を含む登録コマンド全体が260 UTF-16コード単位以内である必要があります。UTF-16はWindowsの文字列表現で、日本語文字の多くは1単位、絵文字の多くは2単位として数えます。上限を超える場合は`setAutostart(true)`が`Windows Run command is too long`でrejectされ、登録は作成されません。[Runキーの上限](https://learn.microsoft.com/en-us/windows/win32/setupapi/run-and-runonce-registry-keys)

```js
const variables = await window.muon.environments.getVariables();
const config = await window.muon.environments.getConfigValues();
const processId = await window.muon.environments.getProcessId();
const runtimeInfo = await window.muon.environments.getRuntimeInfo();

if (runtimeInfo.backend === "android-webview") {
  console.log(runtimeInfo.apiLevel, runtimeInfo.webViewVersion);
} else {
  const commandLine = await window.muon.environments.getCommandLine();
  const autostart = await window.muon.environments.getAutostart();
  console.log(runtimeInfo.muonCore.version, runtimeInfo.cefRuntime.version);
  console.log(commandLine);
  if (autostart !== true) {
    await window.muon.environments.setAutostart(true);
  }
}
```

`validate` モードでは、import元に `muon.environments.getConfigValues` を許可して、`muon:environments` virtual moduleを使用します:

```ts
import { getConfigValues } from "muon:environments";

const config = await getConfigValues();
const baseUrl = config.apiBaseUrl;
```

## muon.executor名前空間

`window.muon.executor` は、muon外部の機能を実行する機能を集約しています。
例えば、子プロセスを起動したり、動的ライブラリ内の指定した関数を呼び出せます。

これらの機能は非常に強力であり、かつmuonやCEFのセキュリティ境界面による保護がありません。
任意のパスの実行ファイルを実行出来たり、任意の動的ライブラリのネイティブコードを制限なく実行出来ます。

使用する際は細心の注意が必要です。これらの機能が必要でない場合は、`muon.json` のホワイトリストに乗せないようにして下さい。

| 関数                | 引数                                | 戻り値                         | 説明                                       |
| :------------------ | :---------------------------------- | :----------------------------- | :----------------------------------------- |
| `spawn(options)`    | `options: MuonExecutorSpawnOptions` | `Promise<MuonExecutorProcess>` | 子プロセスを起動し、操作用ハンドルを返します。 |
| `loadLibrary(path)` | `path: string`                      | `Promise<MuonAdhocLibrary>`    | `.so` / `.dll` を読み込み、アドホックFFI用ハンドルを返します。 |

### 子プロセスの実行

`MuonExecutorSpawnOptions`:

| プロパティ | 型                             | 説明                                                                                                          |
| :--------- | :----------------------------- | :------------------------------------------------------------------------------------------------------------ |
| `command`  | `string`                       | 実行ファイルのパス、または `PATH` から解決する実行ファイル名です。必須で、空文字列やNUL文字は使用出来ません。 |
| `args`     | `readonly string[]`            | コマンドライン引数です。シェル解釈は行われず、各要素がそのまま子プロセスへ渡されます。                        |
| `cwd`      | `string`                       | 子プロセスの作業ディレクトリです。                                                                            |
| `env`      | `Record<string, string>`       | 環境変数の上書き値です。現在のプロセス環境とマージされます。キーは空文字列、`=`, NUL文字を含められません。    |
| `daemon`   | `boolean`                      | デーモンとして起動するかを指定します。省略時は `false` です。                                                  |
| `onStdout` | `(chunk: Uint8Array) => void`  | 標準出力のチャンクを逐次受け取ります。指定した場合、`wait()` の結果に `stdout` は含まれません。                |
| `onStderr` | `(chunk: Uint8Array) => void`  | 標準エラーのチャンクを逐次受け取ります。指定した場合、`wait()` の結果に `stderr` は含まれません。              |

`MuonExecutorProcess`:

| プロパティ/関数      | 型                                                   | 説明                                                                                 |
| :------------------- | :--------------------------------------------------- | :----------------------------------------------------------------------------------- |
| `processId`          | `number`                                             | 起動した子プロセスIDです。                                                           |
| `writeStdin(data)`   | `(data: string \| BufferSource) => Promise<void>`    | 標準入力へ逐次書き込みます。文字列はUTF-8としてエンコードされ、呼び出し順に処理されます。 |
| `closeStdin()`       | `() => Promise<void>`                                | 未完了の書き込みを処理した後、標準入力を閉じます。                                   |
| `wait()`             | `() => Promise<MuonExecutorSpawnResult>`             | ルートプロセスの終了を待ちます。同じPromiseを再利用します。                          |
| `kill()`             | `() => Promise<void>`                                | 接続中のハンドルが管理するプロセスツリー全体の終了を要求します。                     |
| `release()`          | `() => Promise<void>`                                | ネイティブハンドルを解放します。プロセスの扱いは `daemon` によって異なります。       |

`MuonExecutorSpawnResult`:

| プロパティ  | 型           | 説明                                                                 |
| :---------- | :----------- | :------------------------------------------------------------------- |
| `processId` | `number`     | 起動した子プロセスIDです。                                           |
| `exitCode`  | `number`     | 子プロセスの終了コードです。非0終了でもPromiseは解決されます。       |
| `stdout`    | `Uint8Array` | `onStdout` が指定されていない場合に、標準出力として収集されたバイト列です。 |
| `stderr`    | `Uint8Array` | `onStderr` が指定されていない場合に、標準エラーとして収集されたバイト列です。 |

`daemon: false` の場合、muonは起動したプロセスツリーを所有します。
ルートプロセスの自然終了、`release()`、コンテキストの解放、またはmuonの終了時に、残っているプロセスツリーを終了します。

`daemon: true` の場合、`release()`、コンテキストの解放、またはmuonの終了時にシグナルを送らず、実行中のプロセスツリーをデタッチします。
`wait()` はどちらのモードでもルートプロセスの終了を基準として解決され、ハンドルを自動的に解放します。
従って `daemon: true` では、ルートプロセスの終了後も残っている子孫プロセスはデタッチされます。
ただし、ハンドルが接続されている間の `kill()` は、どちらのモードでもプロセスツリー全体を終了します。

ハンドルの解放時にはmuon側の標準入出力とコールバックも閉じられます。
デタッチされたプロセスは標準入力のEOFや、標準出力・標準エラーへの書き込み失敗を観測する場合があります。
解放したプロセスへ再接続することは出来ません。

Linuxでは、起動時に作成した同一プロセスグループ内をプロセスツリーとして扱います。
プロセス自身がそのグループから離脱した場合は管理対象外です。
WindowsではJob Objectに属するプロセスが管理対象です。

Windowsでは、`command`に長い実行ファイルパスを指定できます。引数は`args`へ分けてください。単なるコマンド名の場合は従来どおり検索されます。`cwd`には、解決後に260 UTF-16コード単位未満となる作業ディレクトリを指定してください。子プロセス自身が受け取る引数や扱うファイルの上限は、そのプログラムの仕様に従います。[Windowsのプロセス起動と作業ディレクトリ](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-setcurrentdirectory)

```js
const child = await window.muon.executor.spawn({
  command: "node",
  args: ["script.js"],
  onStdout: (chunk) => console.log(new TextDecoder().decode(chunk)),
});

await child.writeStdin("input text");
await child.closeStdin();

const result = await child.wait();
console.log(result.exitCode);
```

例えば、muonの終了後もプロセスを継続させる場合は `daemon: true` を指定します:

```js
const service = await window.muon.executor.spawn({
  command: "node",
  args: ["service.js"],
  daemon: true,
});

await service.release();
```

### 動的ライブラリのロードと実行

`loadLibrary()` は、指定された動的ライブラリをロードし、ライブラリ内のエントリポイントを呼び出し可能にします。

返されたハンドル (`MuonAdhocLibrary`) を使用して、ライブラリ内の関数エントリポイントを特定して、JavaScriptの関数オブジェクトを取得できます。
この関数オブジェクトを通じて、動的ライブラリの機能を呼び出せます。

`MuonAdhocLibrary`:

| 関数                              | 型                                                           | 説明                                                              |
| :-------------------------------- | :----------------------------------------------------------- | :---------------------------------------------------------------- |
| `getFunction(name, signature)`    | `<T>(name: string, signature: MuonAdhocSignature) => Promise<T>` | native symbolを解決し、async JavaScript proxy関数を返します。       |
| `release()`                       | `() => Promise<void>`                                       | 新規呼び出しを拒否し、実行中呼び出しの完了後にライブラリを解放します。 |

対象のエントリポイントの関数がどのようなシグネチャ（引数と戻り値の型）を想定しているかは、 `getFunction()` の引数で指定する必要があります。
従って、不明なシグネチャのエントリポイントを呼び出すことは出来ません。

`MuonAdhocSignature` は `{ argTypes, returnType }` で、型定数には `voidType`, `boolType`, `int8Type`, `uint8Type`, `int16Type`, `uint16Type`, `int32Type`, `uint32Type`, `int64Type`, `uint64Type`, `float32Type`, `float64Type`, `stringType`, `pointerType`, `bufferViewType`, `usizeType` を指定出来ます。
64bit整数と `usize` はJSONではdecimal stringとして運ばれ、JavaScript側の引数には `number`, `bigint`, `string` を渡せます。

以下の例は、 `libc.so` 内の `malloc` と `free` を呼び出す例です:

```ts
import {
  loadLibrary,
  pointerType,
  usizeType,
  voidType,
} from "muon:executor";

type MallocType = (size: MuonAdhocIntegerValue) => Promise<MuonNativePointer>;
type FreeType = (p: MuonNativePointer) => Promise<void>;

// libc.soをロードする
const library = await loadLibrary("libc.so");
try {
  // mallocへの関数オブジェクトを得る
  const malloc = await library.getFunction<MallocType>("malloc", {
    argTypes: [usizeType],
    returnType: pointerType,
  });

  // freeへの関数オブジェクトを得る
  const free = await library.getFunction<FreeType>("free", {
    argTypes: [pointerType],
    returnType: voidType,
  });

  // 呼び出す
  const p = await malloc(123n);
  await free(p);
} finally {
  await library.release();
}
```

- すべてのエントリポイント関数は、一般的な戻り値のシグネチャ、つまり同期的な戻り値を想定します。
  しかしJavaScript側では、 `getFunction()` が返す関数オブジェクトが必ず `Promise<T>` を返します。
  つまり、内部では同期的にエントリポイント関数を呼び出していますが、JavaScript側では必ず `await` で `Promise<T>` が完了するのを待機する必要があります。
- エントリポイント関数の呼び出しは、一時ワーカースレッドで実行されるため、関数が呼び出しを長時間ブロックしてもmuonの動作に支障はありません。
  但し、`loadLibrary()` でロードしたライブラリを `release()` で解放する場合は、これらの関数呼び出しの `Promise` がすべて完了している必要があります。完了していない場合は `release()` が待機させられます。

> 注釈: この機能は、非常に簡易的でアドホックな利用を想定しています。
> 例えば、戻り値や引数のポインタは、 `MuonNativePointer` として扱われ、muonは所有権を管理しません。
> また、 `getFunction()` で扱う型メタデータ定義には、任意の構造を持つ構造体などを定義できません。
> 複雑なコールバック所有権や、寿命の長いあるいは厳密な管理が必要なインスタンスを扱う場合、構造体によるデータのやり取りが必要な場合は、通常のmuonプラグインとして実装することを検討して下さい。

## muon.fs名前空間

`window.muon.fs` は、ローカルファイルシステムを操作します。
各関数の `path`, `source`, `destination`, `target` は、ファイル位置を表す文字列です。
多くの関数は最後の引数に `{ signal?: AbortSignal }` を指定出来ます。
すでにabort済みのsignalを渡した場合は即座にrejectされ、処理中にabortされた場合は可能な範囲でネイティブ処理のキャンセルを要求します。

Linux環境ではGIO/GVfsを利用するため、通常の `muon.fs` 関数に渡すファイル位置引数にはローカルパスまたはURIを指定出来ます。
GTKファイルダイアログで `gtk.localOnly: false` の場合にGVfs上のURIが選択結果として返ったときも、そのURIを通常の `muon.fs` 関数へ渡せます。
Linux以外の環境では、通常の `muon.fs` 関数はローカルファイルシステム上のパスを扱います。
Android WebViewバックエンドの現在の実装は、Android OSが許可する実際のfilesystem pathだけを扱います。`content://` URIは現在rejectされ、直接指定する対応は後続作業です。`muon.fs.dialogs`も、そのURIを扱う契約が実装されるまではAndroidへ公開されません。

Windowsでは、通常表記の長いパスを読み書き、列挙、コピー、移動、削除、監視などに使用できます。長いパスのための管理者操作やOS設定の変更は不要です。相対パスは既存の基準ディレクトリから解決されます。`symlink()`の相対ターゲットは、リンク内に相対表記で保存されます。

`realpath()`は同じ対象を表せる場合に通常の絶対パスを返します。入力で明示した`\\?\`や、末尾空白・ピリオドなどの名前を正確に表すために必要な接頭辞は保持します。`readlink()`が返す相対ターゲットも相対のままです。返却パスは接頭辞を手動で除かず、次の`muon.fs`操作へ渡してください。`readdir()`が返す名前も文字を削らずに扱ってください。[Windowsの配置制約とパス長](./limitation.md#windowsの長いパス)

| 関数                                             | 引数                                                                                                                 | 戻り値                    | 説明                                                                                                                                                       |
| :----------------------------------------------- | :------------------------------------------------------------------------------------------------------------------- | :------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `readFile(path, options?)`                       | `path: string`, `options?: { position?: number, length?: number, signal?: AbortSignal }`                             | `Promise<ArrayBuffer>`    | バイナリファイルを読み込みます。`position` は読み取り開始バイト位置、`length` は要求する読み取りバイト数です。どちらも非負のsafe integerである必要があります。 |
| `writeFile(path, data, options?)`                | `path: string`, `data: BufferSource`, `options?: { position?: number, signal?: AbortSignal }`                        | `Promise<void>`           | バイナリデータを書き込みます。`position` 省略時はファイル全体を置き換え、指定時はそのバイト位置へ書き込みます。                                            |
| `readTextFile(path, encoding, options?)`         | `path: string`, `encoding: "utf8" \| "utf-8"`, `options?: { signal?: AbortSignal }`                                  | `Promise<string>`         | UTF-8テキストファイルを読み込みます。ファイルはNUL文字を含まない有効なUTF-8で、raw byte数が設定上限以内である必要があります。                                |
| `writeTextFile(path, data, encoding, options?)`  | `path: string`, `data: string`, `encoding: "utf8" \| "utf-8"`, `options?: { signal?: AbortSignal }`                  | `Promise<void>`           | UTF-8テキストとしてファイル全体を置き換えます。                                                                                                            |
| `stat(path, options?)`                           | `path: string`, `options?: { signal?: AbortSignal }`                                                                 | `Promise<MuonFsStats>`    | シンボリックリンクをたどってメタデータを返します。パスが存在しない場合はrejectします。                                                                     |
| `lstat(path, options?)`                          | `path: string`, `options?: { signal?: AbortSignal }`                                                                 | `Promise<MuonFsStats>`    | シンボリックリンクをたどらずにメタデータを返します。                                                                                                       |
| `exists(path, options?)`                         | `path: string`, `options?: { signal?: AbortSignal }`                                                                 | `Promise<boolean>`        | パスが存在し、検査可能なら `true` を返します。検査時のファイルシステムエラーは `false` になります。                                                        |
| `access(path, options?)`                         | `path: string`, `options?: { mode?: readonly ("read" \| "write" \| "execute")[], signal?: AbortSignal }`             | `Promise<boolean>`        | パスが存在し、指定したアクセスモードがすべて許可されている場合に `true` を返します。`mode` 省略時は存在確認のみです。                                      |
| `readdir(path, options?)`                        | `path: string`, `options?: { withFileTypes?: false, signal?: AbortSignal }`                                          | `Promise<string[]>`       | ディレクトリエントリ名を返します。                                                                                                                         |
| `readdir(path, options)`                         | `path: string`, `options: { withFileTypes: true, signal?: AbortSignal }`                                             | `Promise<MuonFsDirent[]>` | ディレクトリエントリ名とメタデータを返します。                                                                                                             |
| `mkdir(path, options?)`                          | `path: string`, `options?: { recursive?: boolean, signal?: AbortSignal }`                                            | `Promise<void>`           | ディレクトリを作成します。`recursive` 省略時は `false` です。                                                                                              |
| `rm(path, options?)`                             | `path: string`, `options?: { recursive?: boolean, force?: boolean, signal?: AbortSignal }`                           | `Promise<void>`           | ファイルまたはディレクトリを削除します。ディレクトリツリーの削除には `recursive: true` が必要です。`force: true` はパス未存在エラーを抑制します。          |
| `unlink(path, options?)`                         | `path: string`, `options?: { signal?: AbortSignal }`                                                                 | `Promise<void>`           | ファイルまたはシンボリックリンクを削除します。ディレクトリの場合はrejectします。                                                                           |
| `rmdir(path, options?)`                          | `path: string`, `options?: { signal?: AbortSignal }`                                                                 | `Promise<void>`           | 空ディレクトリを削除します。                                                                                                                               |
| `rename(oldPath, newPath, options?)`             | `oldPath: string`, `newPath: string`, `options?: { signal?: AbortSignal }`                                           | `Promise<void>`           | パスをリネームまたは移動します。                                                                                                                           |
| `getCapabilities()` | なし | `Promise<MuonFsCapabilities>` | 空き容量の取得、コピーの進捗通知、途中での中断に対応するかを返します。 |
| `getSpace(directory, options?)` | `directory: string`, `options?: MuonFsOperationOptions` | `Promise<MuonFsSpace>` | 指定したディレクトリがあるボリュームの総容量と空き容量を返します。 |
| `copyFile(source, destination, options?)` | `source: string`, `destination: string`, `options?: MuonFsCopyFileOptions` | `Promise<void>` | 通常ファイルをコピーします。`overwrite` の既定値は `true` です。 |
| `appendFile(path, data, options?)`               | `path: string`, `data: BufferSource`, `options?: { signal?: AbortSignal }`                                           | `Promise<void>`           | バイナリデータをファイル末尾へ追加します。ファイルが存在しない場合は作成します。                                                                           |
| `appendTextFile(path, data, encoding, options?)` | `path: string`, `data: string`, `encoding: "utf8" \| "utf-8"`, `options?: { signal?: AbortSignal }`                  | `Promise<void>`           | UTF-8テキストをファイル末尾へ追加します。ファイルが存在しない場合は作成します。                                                                            |
| `truncate(path, length?, options?)`              | `path: string`, `length?: number`, `options?: { signal?: AbortSignal }`                                              | `Promise<void>`           | ファイルを指定バイト長へ切り詰め、または拡張します。`length` は非負のsafe integerです。省略時は `0` です。                                                 |
| `truncate(path, options)`                        | `path: string`, `options: { signal?: AbortSignal }`                                                                  | `Promise<void>`           | `options` を第2引数に渡し、ファイルを0バイトに切り詰めます。                                                                                               |
| `realpath(path, options?)`                       | `path: string`, `options?: { signal?: AbortSignal }`                                                                 | `Promise<string>`         | 正規化された絶対パスを返します。パスまたは構成要素が存在しない場合はrejectします。                                                                         |
| `readlink(path, options?)`                       | `path: string`, `options?: { signal?: AbortSignal }`                                                                 | `Promise<string>`         | シンボリックリンクのリンク先を返します。                                                                                                                   |
| `symlink(target, path, type?, options?)`         | `target: string`, `path: string`, `type?: "file" \| "dir" \| "junction"`, `options?: { signal?: AbortSignal }`       | `Promise<void>`           | シンボリックリンクを作成します。`type` 省略時は `"file"` です。`"dir"` と `"junction"` はディレクトリリンクを作成します。                                  |
| `symlink(target, path, options)`                 | `target: string`, `path: string`, `options: { signal?: AbortSignal }`                                                | `Promise<void>`           | `options` を第3引数に渡し、ファイルリンクを作成します。                                                                                                    |
| `watch(path, listener, options?)`                | `path: string`, `listener: (event: MuonFsWatchEvent) => void \| Promise<void>`, `options?: { signal?: AbortSignal }` | `Promise<MuonFsWatcher>`  | 指定したパスと、ディレクトリならその直下の項目を監視し、watcherを返します。                                                              |

Linux、Windows、Androidでは空き容量の取得、進捗通知、コピーの中断に対応しています。`getCapabilities()` の戻り値にはそれぞれ `space`、`copyProgress`、`copyCancellation` があり、対応する機能の `state` は `"supported"` です。

`getSpace()` は総容量 `total` と利用可能な容量 `available` をバイト単位の `bigint` で返します。取得できなかった値は `null` です。空きがない場合は `available` が `0n` になります。コピー中に空き容量が変わることもあるため、書き込みエラーも処理してください。

`copyFile()` の `onProgress({ transferred, total })` はコピー済みのバイト数と総バイト数を `bigint` で受け取ります。総量が不明なときは `total` が `null` になります。途中の通知はまとめて届くことがあります。保存先の置き換えが失敗することもあるので、完了は `await` で確認してください。

```ts
const controller = new AbortController()
cancelButton.onclick = () => controller.abort()
await muon.fs.copyFile(source, destination, {
  overwrite: false,
  signal: controller.signal,
  onProgress: ({ transferred, total }) => showProgress(transferred, total),
})
```

ローカルファイルを上書きするときはコピーが終わってから保存先を置き換えます。中断や失敗で置き換えに至らなかった場合は元のファイルが残ります。GVfsなどを経由するリモートの保存先では、途中まで書き込まれた内容が残ることがあります。

- `readFile()` は、ネイティブ層で1回の操作ごとに読み取り上限を強制します。既定値は64 MiB (`67108864` byte) です。
  明示した `length` が上限を超える場合は、ファイルへのアクセス前に `Promise` をrejectします。
- `length` を省略した場合は `position` からファイル末尾までの全byteが上限内である必要があり、上限まで暗黙に切り詰めることはありません。
  `length` が設定上限内で、 `position` がファイル末尾以降の場合は空の `ArrayBuffer` を返します。`length: 0` の場合もファイルへアクセスせず空の `ArrayBuffer` を返します。
- `readTextFile()` も、ネイティブ層で1回の操作ごとに独立したraw byte読み取り上限を強制します。既定値は64 MiB (`67108864` byte) です。
  上限ちょうどのソースは読み取れますが、上限を超えるソースは切り詰めず、UTF-8/NUL検証や文字列化の前に `Promise` をrejectします。

上限は `muon.json` の内蔵プラグイン設定で変更できます。JavaScript APIのシグネチャは変わりません。

```json
{
  "plugin": {
    "plugins": [
      {
        "name": "internal",
        "config": {
          "fs.readFile.maxBytes": "67108864",
          "fs.readTextFile.maxBytes": "67108864"
        }
      }
    ]
  }
}
```

`fs.readFile.maxBytes` と `fs.readTextFile.maxBytes` は、それぞれbyte単位の符号なし10進整数文字列です。空文字列、符号、空白、小数点、指数表記、単位suffixは使用できず、値は `uint64_t` の範囲内である必要があります。先頭ゼロと `"0"` は有効です。
`fs.readFile.maxBytes` が `"0"` の場合は空のrangeだけが成功し、 `fs.readTextFile.maxBytes` が `"0"` の場合は空のソースだけが成功します。不正値は既定値へフォールバックせず、内蔵プラグインの初期化を失敗させます。
2つの上限は独立しており、それぞれ対応する関数だけに適用されます。どちらも複数操作を合計したquotaではありません。

`MuonFsStats`:

| プロパティ/メソッド | 型                                                                                                          | 説明                                                          |
| :------------------ | :---------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------ |
| `type`              | `"file" \| "directory" \| "symlink" \| "blockDevice" \| "characterDevice" \| "fifo" \| "socket" \| "other"` | エントリ種別です。                                            |
| `size`              | `number`                                                                                                    | 通常ファイルのバイトサイズです。それ以外では `0` です。       |
| `mtimeMs`           | `number`                                                                                                    | 最終更新時刻です。Unix epochからのミリ秒で表されます。        |
| `readonly`          | `boolean`                                                                                                   | 書き込み権限ビットが1つも設定されていない場合に `true` です。 |
| `isFile()`          | `() => boolean`                                                                                             | `type === "file"` の場合に `true` を返します。                |
| `isDirectory()`     | `() => boolean`                                                                                             | `type === "directory"` の場合に `true` を返します。           |
| `isSymbolicLink()`  | `() => boolean`                                                                                             | `type === "symlink"` の場合に `true` を返します。             |

- `MuonFsDirent` は `MuonFsStats` に `name: string` を加えた型です。
- `name` は読み取ったディレクトリからの相対エントリ名です。

`MuonFsWatchEvent`:

| プロパティ  | 型                                | 説明                                                               |
| :---------- | :-------------------------------- | :----------------------------------------------------------------- |
| `eventType` | `"rename" \| "change" \| "error"` | 通知種別です。作成と削除は `"rename"` として通知されます。         |
| `filename`  | `string \| null`                  | 変更されたエントリ名です。監視対象そのものの変更では `null` です。 |
| `message`   | `string`                          | `eventType === "error"` の場合のエラーメッセージです。             |

- Android版はOSから変更通知が届くまで待機します。監視対象を同じパスで置き換えたり、削除してから作り直したりしても監視を続けます。OSに未処理の通知がたまりすぎた場合は、最後に確認した状態と現在の状態の差分を通知します。監視を続けられない場合は `error` を通知して監視を終了します。[inotifyの通知と制限](https://man7.org/linux/man-pages/man7/inotify.7.html)
- デスクトップ版は定期的にパスの状態を調べ、前回との差分を通知します。
- `MuonFsWatcher` は `close(): Promise<void>` を持ちます。
- `close()` は複数回呼んでも問題ありません。
- `watch()` の `listener` が例外を投げたりrejectされた `Promise` を返した場合、そのエラーは無視されます。
  watcher作成前にabortされた場合は `watch()` がrejectされ、作成後にabortされた場合はwatcherが閉じられます。
- 同時に保持できるfilesystem watcherは、デスクトップ版ではJavaScriptの実行コンテキストごと、Android版ではWebViewごとに16個までです。
  デスクトップ版で上限を超えた場合、`watch()` は初回スナップショットを開始する前に `"Filesystem watcher limit exceeded"` でrejectされます。

```js
await window.muon.fs.writeTextFile("/tmp/muon-note.txt", "hello\n", "utf8");
const text = await window.muon.fs.readTextFile("/tmp/muon-note.txt", "utf8");

const entries = await window.muon.fs.readdir("/tmp", { withFileTypes: true });
for (const entry of entries) {
  console.log(entry.name, entry.isDirectory() ? "dir" : entry.type);
}

const watcher = await window.muon.fs.watch("/tmp/muon-note.txt", (event) => {
  console.log(event.eventType, event.filename);
});
await watcher.close();
```

## muon.documents名前空間

`muon.documents` はOSの選択画面で利用者が選んだ項目を開きます。LinuxとWindowsではローカルファイルを、Androidでは[システムの文書プロバイダー](https://developer.android.com/training/data-storage/shared/documents-files)で選んだ文書を扱います。どちらも `MuonDocument` を通して操作できます。

| 操作 | 戻り値 | 用途 |
| --- | --- | --- |
| `getCapabilities()` | 機能ごとに `state` と `reason` を持つオブジェクト | `open`、`multiple`、`write`、`directory`、`list`、`importFile`、`exportFile` の対応状況を調べる |
| `open(options?)` | 文書参照または `null` | 原本を開く |
| `openMultiple(options?)` | 文書参照の配列 | 複数の原本を開く。選択を取り消すと空配列を返す |
| `openDirectory(options?)` | フォルダー参照または `null` | `list()` で子項目の参照を取得する |
| `importFile(destination, options?)` | `boolean` | 選択した文書を指定パスにコピーする |
| `exportFile(source, options?)` | `boolean` | 指定パスのファイルを選択先に書き出す |

どの操作も `Promise` を返します。取り込みと書き出しの結果は選択を取り消した場合が `false`、コピーが完了した場合が `true` です。

Androidでパスを指定できるのはアプリのファイル領域内です。書き出すときは利用者が指定した場所に新しい文書を作成します。プロバイダーへの書き込みが中断した場合、途中までの内容が残ることがあります。

```ts
await using doc = await muon.documents.open()
if (doc?.readable) {
  const text = new TextDecoder().decode(await doc.read())
  const edited = await edit(text)
  if (doc.writable && edited !== null) {
    await doc.write(new TextEncoder().encode(edited))
  }
}
```

`name` は表示用です。`size` は選択時のバイト数を示す `bigint` です。`size` と `mimeType` が不明なときはそれぞれ `null` を返します。`directory` が `true` の項目には `list()` を使います。参照は取得したページだけで有効です。使い終えた参照は子項目も含めて個別に `release()` または `await using` で解放してください。解放やページの破棄、OSによる許可の取り消し後は再選択が必要です。

Androidでの `read()` と `write(data)` の上限は各8 MiBです。大きな文書には `copyTo(destination, options?)` や取り込み・書き出しを使えます。コピーの進捗表示と中断には `muon.fs.copyFile()` と同じ `onProgress` と `signal` を指定します。取り込み先の上書きを避けるときは `overwrite: false` を指定してください。

simpleモードでは `window.muon.documents`、validateモードでは `muon:documents` を使います。許可を関数ごとに指定する場合は選択操作と `muon.documents.release` に加えて、必要な操作だけを許可します。読み取りは `muon.documents.read`、原本の編集は `muon.documents.write`、子項目の列挙は `muon.documents.list`、取り込みは `muon.documents.copyTo`、書き出しは `muon.documents.copyFrom` です。

## muon.fs.dialogs名前空間

`window.muon.fs.dialogs` は、ネイティブファイルダイアログを表示します。
この名前空間の関数はファイルやディレクトリを作成・変更せず、ユーザーが選択したパスまたはURIを返すだけです。

Windowsの選択結果は、OSのシェルにより8.3形式の短い別名や`\\?\`付きのパスになる場合があります。指定した初期フォルダーと文字列表記が同じとは限りません。返されたパスをそのまま`muon.fs`へ渡してください。ファイルI/Oとシェルの長いパス対応は別の制約です。[Microsoftのシェルに関する説明](https://learn.microsoft.com/en-us/windows/win32/fileio/maximum-file-path-limitation)

| 関数                          | 引数                                | 戻り値                    | 説明                                                                          |
| :---------------------------- | :---------------------------------- | :------------------------ | :---------------------------------------------------------------------------- |
| `selectFile(options?)`        | `options?: MuonFsOpenDialogOptions` | `Promise<string \| null>` | ファイルを1つ選択するダイアログを表示します。キャンセル時は `null` です。     |
| `selectFiles(options?)`       | `options?: MuonFsOpenDialogOptions` | `Promise<string[]>`       | 複数ファイルを選択するダイアログを表示します。キャンセル時は空配列です。      |
| `selectDirectory(options?)`   | `options?: MuonFsOpenDialogOptions` | `Promise<string \| null>` | ディレクトリを1つ選択するダイアログを表示します。キャンセル時は `null` です。 |
| `selectDirectories(options?)` | `options?: MuonFsOpenDialogOptions` | `Promise<string[]>`       | 複数ディレクトリを選択するダイアログを表示します。キャンセル時は空配列です。  |
| `selectSaveFile(options?)`    | `options?: MuonFsSaveDialogOptions` | `Promise<string \| null>` | 保存先ファイルを選択するダイアログを表示します。キャンセル時は `null` です。  |

共通オプション:

| プロパティ    | 型                                                           | 説明                                                                                                                                                             |
| :------------ | :----------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `signal`      | `AbortSignal`                                                | ダイアログ操作を中断するsignalです。                                                                                                                             |
| `title`       | `string`                                                     | ダイアログタイトルです。                                                                                                                                         |
| `defaultPath` | `string`                                                     | 初期表示パスまたはURIです。GTKでは `gtk.localOnly: false` の場合にGVfs URIも受け付けます。                                                                       |
| `buttonLabel` | `string`                                                     | 決定ボタンのラベルです。                                                                                                                                         |
| `modal`       | `boolean`                                                    | 呼び出し元ブラウザビューをダイアログ表示中に無効化するかどうかです。省略時は `true` です。`true` の場合、所有ウインドウが閉じられるとダイアログはabortされます。 |
| `showHidden`  | `boolean`                                                    | バックエンドが対応している場合、隠しファイルを表示します。                                                                                                       |
| `filters`     | `readonly { name: string, extensions: readonly string[] }[]` | ファイル種別フィルタです。`extensions` は `"png"`, `".png"`, `"*.png"`, `"*"` のように指定出来ます。各filterには空ではない `name` と1つ以上の拡張子が必要です。  |
| `gtk`         | `MuonFsGtkDialogOptions`                                     | GTK固有オプションです。                                                                                                                                          |
| `win32`       | `MuonFsWin32DialogOptions`                                   | Win32固有オプションです。                                                                                                                                        |

`MuonFsSaveDialogOptions` では、共通オプションに加えて以下を指定出来ます。

| プロパティ         | 型        | 説明                                                           |
| :----------------- | :-------- | :------------------------------------------------------------- |
| `defaultName`      | `string`  | 保存ダイアログに表示する初期ファイル名です。                   |
| `confirmOverwrite` | `boolean` | 既存ファイルを置き換える前に確認します。省略時は `true` です。 |

GTK固有オプション:

| プロパティ      | 型                  | 説明                                                                                                 |
| :-------------- | :------------------ | :--------------------------------------------------------------------------------------------------- |
| `localOnly`     | `boolean`           | ローカルファイルだけに制限します。省略時は `false` で、GVfsロケーションからURIが返ることがあります。 |
| `createFolders` | `boolean`           | 対応している保存・フォルダ選択ダイアログでフォルダ作成を許可します。                                 |
| `mimeTypes`     | `readonly string[]` | 追加のMIME typeフィルタです。各要素は空ではない文字列です。                                          |

Win32固有オプション:

| プロパティ           | 型        | 説明                                                                   |
| :------------------- | :-------- | :--------------------------------------------------------------------- |
| `forceFilesystem`    | `boolean` | ファイルシステムに裏付けられたshell itemだけを選択できるようにします。 |
| `noDereferenceLinks` | `boolean` | ショートカットやリンクの参照先ではなく、リンク項目自体を返します。     |
| `dontAddToRecent`    | `boolean` | 選択した場所を最近使ったドキュメントに追加しません。                   |
| `noValidate`         | `boolean` | 通常のshell検証を通らないパス入力を許可します。                        |
| `strictFileTypes`    | `boolean` | 入力されたファイル名を設定済みファイル種別に制限します。               |
| `pathMustExist`      | `boolean` | 選択パスが存在することを要求します。                                   |
| `fileMustExist`      | `boolean` | 選択ファイルが存在することを要求します。                               |

```js
const path = await window.muon.fs.dialogs.selectFile({
  title: "Open image",
  filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg"] }],
});

if (path !== null) {
  const image = await window.muon.fs.readFile(path);
  console.log(image.byteLength);
}
```
