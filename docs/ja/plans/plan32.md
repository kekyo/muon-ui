# 画面とmuonサービスでSQLiteを共有する内蔵プラグインの実装計画

## 1. 目的と対象

画面とmuonサービスの双方から、同じアプリの同じSQLiteファイルを読み書きできるようにします。例えば、サービスがサーバーからメモを取り込んでいる間も、画面では保存済みのメモを読み、編集できます。検索結果は1行ずつ取り出せるので、全件分の配列を作る必要はありません。サービスを登録していないアプリでも画面から使えます。

この計画は `develop` の `3b913588` を基にしています。plan31のマージ後にmacOSとiOSを対象に加えました。対象はLinux、Windows、macOSのCEF版とAndroidのWebView版、iOSのWKWebView版です。今回はGitHub ActionsでmacOSとiOS Simulatorの動作を確認します。実機での確認は `feature/plan31-2` の完了後に行います。

| 呼び出し元 | Linux・Windows | macOS・Android・iOS | 接続方法 |
| --- | --- | --- | --- |
| 画面のsimpleモード | 対応 | 対応 | `window.muon.sqlite.open("notes", options)` |
| 画面のvalidateモード | 対応 | 対応 | `import { open } from "muon:sqlite"` |
| QuickJSサービス | 対応 | 対応 | `context.sqlite.open("notes", options)` |
| Node.jsサービス | 対応 | 対応なし | QuickJSと同じAPI |
| C/C++サービス | 対応 | 対応 | Service I/OのC ABI v3とC++20のラッパー |

計画当初のコードにはアプリ向けのSQLite APIがありませんでした。Androidの[通知ストア](../../../core/android/runtime/src/main/java/dev/muon/runtime/MuonNotificationStore.java)は引き続き通知機能だけが使います。

## 2. ファイルの共有とアクセス権

### 接続を分けて同じファイルを使う

画面側のネイティブホストとサービスホストに同じC++実装を組み込み、`open()` ごとに独立した接続を作ります。ファイルの排他制御はSQLiteが担います。

接続を所有するのは、開いたページまたはサービスです。画面を閉じても実行中のサービスの接続は残り、サービスを停止しても画面の接続は使えます。

| 方式 | 判断 |
| --- | --- |
| 画面とサービスがそれぞれ接続する | 標準とします。どちらを先に起動してもよく、両方から書き込みを要求できます。競合時の待機とエラーをAPIで扱います。 |
| 更新をサービスに集める | 更新順序をアプリで管理したい場合に選べます。画面には読み取りだけを許可し、更新はサービスの公開メソッドに渡します。 |
| データベース専用のホストに集約する | 今回は採用しません。すべての操作にプロセス間通信が加わり、ホストの起動、終了、異常終了時の復旧も必要になります。 |

### muon.jsonの例

`notes` はアプリが決めたデータベースの論理名です。この例では画面と同期サービスの両方が `notes` を更新できます。`cache` の更新は同期サービスだけに許可します。

```json
{
  "sqlite": {
    "databases": {
      "notes": { "pageAccess": "read-write" },
      "cache": { "pageAccess": "read" },
      "logs": {}
    }
  },
  "plugin": {
    "mode": "simple",
    "plugins": [
      { "name": "internal", "allow": ["muon.sqlite.open"] }
    ]
  },
  "services": {
    "sync": {
      "runtime": "quickjs",
      "entry": "services/sync.ts",
      "io": {
        "sqlite": {
          "notes": "read-write",
          "cache": "read-write",
          "logs": "read-write"
        }
      }
    }
  }
}
```

`pageAccess` は、そのデータベースを画面から操作するための権限です。SQLiteのページサイズと区別しやすいよう、当初案の `page` から名前を変えました。各サービスには `services.<id>.io.sqlite.<name>` で個別に権限を与えます。

| 指定値 | 許可する操作 |
| --- | --- |
| `"read"` | 既存ファイルの読み取り |
| `"read-write"` | 読み取り、作成、データやテーブル定義の変更 |
| 省略 | アクセス不可。上の例で画面は `logs` を開けません。 |

画面では[既存のプラグイン設定](../muon-json-reference.md#pluginキー)も適用します。APIを使えるページのURLは `plugin.pages` で指定します。`muon.sqlite.open` の許可を記述する場所は、simpleでは `plugins[].allow`、validateでは呼び出し元に対応する `plugins[].imports[].allow` です。

関数を使えるページに対しても、ネイティブ側がデータベースごとに権限を確認します。サービスの権限は画面の設定から独立しており、`muon.services.acquire` や `io.fs.data` の許可だけではSQLiteを開けません。

### 保存先

| 対象 | `notes` の保存先 |
| --- | --- |
| Linux・Windows・macOS | `<browser.profile>/muon-sqlite/notes.db` |
| iOS | アプリの `Library/Application Support/muon-sqlite/notes.db` |
| Android | [`Context.getDatabasePath("muon-sqlite-notes.db")`](https://developer.android.com/reference/android/content/Context#getDatabasePath(java.lang.String)) で取得したアプリ専用のパス |

デスクトップでの基準は[CEFのサービス起動処理](../../../core/cef/src/plugins/builtin/muon_builtin_services.cpp)と[開発時の起動処理](../../../ui/cef/development-services.ts)が使うプロファイルです。Androidでは[サービスごとのファイル保存先](../../../core/android/runtime/src/main/java/dev/muon/runtime/MuonServiceProcess.java)から独立したアプリのデータベース領域を使います。

各ホストは起動時に保存先を決め、サービスIDやプロセスの作業ディレクトリにかかわらず同じ絶対パスを使います。異なるプロファイルでは、同じ論理名でもファイルは別です。

ビルド時に論理名と権限を検査し、未登録名への許可、パス区切り、予約名、大文字小文字だけが異なる名前など、保存先が曖昧になる設定を拒否します。実行時にも許可済みの名前だけを解決し、任意パス、URI、`:memory:`、領域外へのリンクを受け付けません。読み取り専用で未作成のファイルを開くと `not-found` を返します。例の `cache` はサービスが先に作成します。

## 3. 接続時のオプション

画面とサービスで `open(name, options?)` の意味をそろえます。戻り値は `Promise<MuonSqliteDatabase>` です。次の例はvalidateモードで作成済みのメモを読み出します。呼び出し元が接続中でも検索中でも取り消せるように、同じシグナルを両方の操作に渡します。

```ts
import { open } from "muon:sqlite";

interface Note {
  readonly id: bigint;
  readonly title: string;
}

const listNotes = async (category: string, signal: AbortSignal) => {
  await using db = await open("notes", {
    readOnly: true,
    create: false,
    busyTimeoutMs: 1000,
    cacheSizeKiB: 2048,
    signal,
  });
  const sql = "SELECT id, title FROM notes WHERE category = ? ORDER BY id";
  for await (const note of db.query<Note>(sql, [category], { signal })) {
    console.log(note.id, note.title);
  }
};
```

### 設定値と既定の動作

| オプション | 値 | 省略時と動作 |
| --- | --- | --- |
| `readOnly` | `boolean` | 権限が `read` なら `true`、`read-write` なら `false`。書き込み権限がある呼び出し元も読み取り専用にできます。 |
| `create` | `boolean` | 読み取り専用なら `false`、読み書き可能なら `true`。`false` でファイルがなければ `not-found` を返します。 |
| `busyTimeoutMs` | 0以上の整数 | 既定案は5,000ミリ秒。ロック競合時の待機上限で、0なら待ちません。SQL全体の実行期限には使いません。 |
| `foreignKeys` | `boolean` | 既定案は `true`。接続ごとに外部キー制約の検査を設定します。 |
| `synchronous` | `"full"` または `"normal"` | 既定案は `"full"`。書き込み時にストレージへ同期する頻度を選びます。 |
| `cacheSizeKiB` | 正の整数 | 省略時は組み込んだSQLiteの既定値。接続のページキャッシュ容量の目安をKiBで指定します。プロセス全体のメモリ上限にはなりません。 |
| `integerMode` | `"bigint"` または `"number"` | 既定案は `"bigint"`。結果行の整数を `number` で受け取る場合、安全に表現できる範囲を超えた時点でエラーにします。 |
| `signal` | `AbortSignal` と互換のシグナル | 画面では省略時に接続を中断するシグナルはありません。サービスの既定値は `context.signal` です。`open()` 完了後は、その呼び出しに渡したシグナルで接続を閉じません。 |

`read` 権限で `readOnly: false` を指定したときのエラーは `permission-denied`、読み取り専用で `create: true` を指定したときは `invalid-input` です。未知のキー、型違い、範囲外の値はファイルを開く前に拒否します。

権限とオプションから[SQLiteのオープンフラグ](https://www.sqlite.org/c3ref/open.html)を決めます。書き込みを要求した場合は[実際の接続モード](https://www.sqlite.org/c3ref/db_readonly.html)も確認し、OSの制約で読み取り専用になったときは接続を閉じてエラーを返します。

[外部キー](https://www.sqlite.org/pragma.html#pragma_foreign_keys)、[同期頻度](https://www.sqlite.org/pragma.html#pragma_synchronous)、[キャッシュ容量](https://www.sqlite.org/pragma.html#pragma_cache_size)は接続の初期化時に設定します。`normal` は同期回数を減らせる一方で、電源断やOSの異常終了で直近のコミットが失われる可能性があります。

更新内容を別ファイルに記録する方式をWAL（Write-Ahead Logging）と呼びます。[WALの設定はファイルに残る](https://www.sqlite.org/wal.html#persistence_of_wal_mode)ため、全接続でWALを使い、`open()` ごとの `journalMode` 切り替えや任意の初期化SQLは公開しません。書き込み可能な接続で必要なときだけWALに切り替え、初回作成が競合したらモードを再確認します。読み取り専用の接続はモードを検査するだけです。WALが使えない場合は原因を返し、別の方式へ自動で切り替えません。

## 4. 検索と更新のAPI

### データベースハンドル

`options` には操作ごとの `signal` を渡せます。`params` はSQLのパラメーターに渡す値の配列で、指定しなければ空配列です。

| 呼び出し | 戻り値 | 動作 |
| --- | --- | --- |
| `query<T>(sql, params?, options?)` | `MuonSqliteCursor<T>` | 最初の `next()` で読み込みを始め、1行ずつ返します。 |
| `all<T>(sql, params?, options?)` | `Promise<readonly T[]>` | `query()` の結果を呼び出し側で配列に集めます。0件なら空配列です。 |
| `get<T>(sql, params?, options?)` | `Promise<T \| undefined>` | 先頭の1行を取得して読み込みを終了します。0件なら `undefined` です。 |
| `execute(sql, params?, options?)` | `Promise<ExecuteResult>` | 1文の更新やテーブル作成を実行します。 |
| `transaction(statements, options?)` | `Promise<readonly ExecuteResult[]>` | 複数の更新をまとめて実行し、コミット後に指定順で結果を返します。 |
| `release(options?)` | `Promise<void>` | 新しい操作の受け付けを止めて接続を解放します。繰り返し呼べます。 |

接続とカーソルは `Releaseable` と `AsyncReleaseable` を実装します。`using` はスコープを抜けるときに解放を開始し、`await using` は完了まで待ちます。

`MuonSqliteCursor<T>` は `AsyncIterableIterator<T>` としても使えます。`await cursor.release()` はその検索だけを終了し、`await db.release()` は接続とそのカーソルを解放します。

型引数 `T` は列名をキーとする行の型です。省略時は列名とSQLiteの値の組を返します。型引数による実行時の検査は行いません。同じ名前の列が含まれるときは上書きを防ぐためにエラーを返します。呼び出し元はSQLの `AS` で別名を付けられます。

SQLは1項目につき1文とし、[SQLiteのバインド機能](https://www.sqlite.org/c3ref/bind_blob.html)で `?` に順番に値を渡します。個数の不一致や未対応の値はエラーです。[SQLiteの値](https://www.sqlite.org/datatype3.html)を画面とサービスで同じように扱います。

| SQLite | JavaScriptでの値 |
| --- | --- |
| NULL | `null` |
| INTEGER | 符号付き64ビットの `bigint`。入力には安全な整数の `number` も使えます。読み出しには `integerMode` を適用します。 |
| REAL | `number`。入力する小数は有限値に限ります。 |
| TEXT | `string` |
| BLOB | 呼び出し元が保持できる `Uint8Array` |

符号付き64ビットの範囲を超える `bigint` や、安全な整数の範囲を超える整数の `number` は入力エラーです。通信時は[既存のサービス値の変換](../../../sdk/src/service-values.ts)に合わせて整数を型付きの10進文字列で運びます。BLOBはバイナリーとして転送し、JSONだけを使える経路では符号化後の長さも転送量に含めます。

### サービスから複数の更新をまとめる

次の例ではサービスのメソッド内で、メモのタイトルと分類を同期位置と一緒に保存します。`notes` データベースに2つのテーブルと `sync_state` の対象行がある前提です。`context` はサービスの起動時に受け取り、`call` はメソッドの呼び出しごとに受け取ります。

```ts
const db = await context.sqlite.open("notes", {
  create: false,
  foreignKeys: true,
  synchronous: "full",
  signal: call.signal,
});

try {
  await db.transaction([
    {
      sql: "INSERT INTO notes (id, title, category) VALUES (?, ?, ?)",
      params: [id, title, category],
    },
    {
      sql: "UPDATE sync_state SET last_id = ? WHERE name = ?",
      params: [id, "notes"],
    },
  ], { signal: call.signal });
} finally {
  await db.release();
}
```

`ExecuteResult` の2つの値はどちらも `bigint` です。

- [変更行数](https://www.sqlite.org/c3ref/changes.html)を示す `changes` は、テーブル定義の変更では `0n` です。変更行数が0件でもSQLは成功することがあります。
- `lastInsertRowId` は[この接続で最後に挿入した行のID](https://www.sqlite.org/c3ref/last_insert_rowid.html)です。以前の挿入結果が残る場合があるため、今回の更新の成否には使いません。

`transaction()` の引数は `{ sql, params? }` の配列です。ネイティブ側が [`BEGIN IMMEDIATE`](https://www.sqlite.org/lang_transaction.html) で書き込みを開始し、各文を順に実行します。制約違反などのエラーやコミット前のキャンセルがあれば、残りの文の実行を打ち切り、未確定の変更をすべて取り消します。単独の `execute()` にも同じ確定と取り消しの規則を適用します。

JavaScriptのコールバックを待つ間に書き込みロックを保持しないよう、トランザクションの開始から終了までを1回の要求にまとめます。利用者のSQLによる `BEGIN`、`COMMIT`、`ROLLBACK`、`SAVEPOINT` は受け付けません。初版の検索は読み取り専用、更新は結果行を返さない文を対象とします。[RETURNING句](https://www.sqlite.org/lang_returning.html)はSQLiteが結果を一度メモリに蓄えるため、逐次取得の対象から外します。

## 5. 大量の行を逐次取得する仕組み

### 次の行が必要になったときの処理

1. `query()` は非同期ジェネレーターを返します。列挙しなければSQLを実行せず、ネイティブ側にも資源を確保しません。
2. 最初の `next()` でネイティブ側が[SQLを準備](https://www.sqlite.org/c3ref/prepare.html)し、値をバインドします。この文と読み取り位置をまとめてカーソルと呼びます。続けて [`sqlite3_step()`](https://www.sqlite.org/c3ref/step.html) で先頭の行から読み取り、カーソルの識別子と最初のまとまりを返します。
3. JavaScript側は受け取った行を1行ずつ `yield` します。手元の行を使い切り、呼び出し元がさらに要求したときだけ次のまとまりを取得します。ネイティブ側は同じ文を続けて実行します。
4. 最後の行を読み終えたらネイティブ側で[文を解放](https://www.sqlite.org/c3ref/finalize.html)します。途中で [`for await...of` を抜けたとき](https://developer.mozilla.org/ja/docs/Web/JavaScript/Reference/Statements/for-await...of)は、ジェネレーターの `finally` で解放を待ちます。手動で `next()` を使う場合は `await using` でカーソルを宣言するか、途中で `await cursor.release()` を呼びます。

1行ごとにプロセス間を往復すると、結果の行数だけ通信が発生します。そこで1回の応答の目安を64行または符号化後256 KiBのうち先に達したほうとし、収まらない行は次回に回します。列名や型情報も転送量に含めた初期案で、値は実測して決めます。

単独で256 KiBを超える行は1行で送ります。その行だけでも経路の上限を超える場合は切り捨てず `size-limit` を返します。`get()` で要求する行は先頭の1行だけです。

[サービスSDK](../../../sdk/src/service-runtime.ts)で要求に含められるバイナリー本体の上限は1 MiBです。SQLite側でも値をコピーする前に[文字列、BLOB、行のサイズ](https://www.sqlite.org/c3ref/c_limit_attached.html)を制限し、要求と応答が各経路で送れる大きさかを検査します。更新の引数または結果が上限を超える場合はコミット前に失敗させます。

### メモリと読み取り状態

`query()` ではmuonが保持する行を転送中のまとまりと次回に回す行に限ります。行数に比例して全結果を保持するのは、呼び出し元が `all()` を選ぶか、取り出した行を自分で蓄積したときです。SQLite自身はSQLによって作業領域を使います。例えば適切な索引がない `ORDER BY` や `GROUP BY` では[一時的な索引](https://www.sqlite.org/tempfiles.html)を作ることがあります。

WALでは読み取り開始時点の確定内容を参照します。これは論理的なスナップショットで、muonがファイル全体をメモリに複製する必要はありません。ただし、読み取りが長引くと、WALの変更を本体に書き戻すチェックポイントが進まず、[WALファイルが大きくなることがあります](https://www.sqlite.org/wal.html#avoiding_excessively_large_wal_files)。

1行ごとに通信を待つ処理では、例えば `WHERE id > ? ORDER BY id LIMIT ?` で[一意なキーを使って分割取得](https://www.sqlite.org/rowvalue.html#scrolling_window_queries)し、読み取りを終えてから通信できます。分割した場合は次の検索に他の接続の更新が反映されるため、同じ時点の結果が必要な処理には1回の `query()` を使います。

## 6. キャンセルと接続の寿命

### シグナルの渡し方

画面では [`AbortSignal`](https://developer.mozilla.org/ja/docs/Web/API/AbortSignal) を受け取ります。サービスではブラウザーやNode.jsの `AbortSignal` と互換の [`ServiceCancellationSignal`](../../../sdk/src/service-connection.ts) を使い、QuickJSにもDOMの型定義を要求しません。C/C++では[既存の要求構造体](../../../sdk/include/muon_service_io.h)の `signal` に対応させます。

サービスで通常の操作に使う既定のシグナルは `context.signal` です。呼び出しの取り消しをSQLにも伝えるときは `call.signal` を渡します。[サービスの停止処理](../../../sdk/src/service-runtime.ts)が始まった後に新しく保存するときは、`stop(info)` が受け取った `info.signal` が必要です。

| タイミング | キャンセル時の処理 |
| --- | --- |
| 接続やSQLの開始前、実行待ち | 取り消し済みならファイルを作成せずSQLも実行しません。`query()` は最初の `next()` で拒否します。待機中は対象の要求だけを待ち行列から取り除きます。 |
| `open()` の途中 | 初期化を打ち切り、開いた接続を閉じます。別の接続がすでに使い始めた可能性があるため、新規ファイルも削除しません。 |
| SQLの準備、実行、ロック待ち | 対象の処理に中断を伝えます。ロック待ちの期限までキャンセルを保留しません。 |
| 行の取得中、次の `next()` を待つ間 | 未配信の行を破棄し、次の要求を待たずにカーソルの解放を始めます。保留中または次の `next()` に取り消しを通知します。 |
| `get()`、`all()` の実行中 | カーソルを解放し、途中までの結果を成功として返しません。 |
| `execute()`、`transaction()` の確定時 | コミットに入る前に受理した中断はロールバックします。コミットに入った後は確定結果を待ち、成功済みの更新をキャンセル扱いに変えません。 |
| `release()` の実行時 | シグナルで中止できるのは呼び出し元の待機だけです。解放処理は完了まで続き、再度 `release()` を呼ぶとその完了を待てます。 |

画面では[既存のファイルAPI](../../../ui/muon.d.ts)と同様に `signal.reason`、理由を取得できなければ `AbortError` で拒否します。サービスのエラーコードは `cancelled` です。各操作は一度だけ完了し、完了時にはリスナーを外します。

更新中に中断を要求した場合はネイティブ側から確定の成否を受け取ってから結果を返します。ページの破棄や通信断、親のサービス呼び出しの取り消しで応答を受け取れない場合、呼び出し元には更新結果が分からないことがあります。更新は自動再送しません。

### ネイティブ側での中断と解放

同じ接続の操作は直列に実行します。列挙中のループ内で同じハンドルの更新を待つと、列挙が終わるまで更新が始まらず、双方が待ち続ける恐れがあります。このため列挙中のハンドルに別のSQLを渡すと `cursor-active` で拒否します。並行して更新するには別のハンドルを開きます。

カーソルの継続、解放、キャンセル、接続の終了は通常のSQLの待ち行列を通さずに受け付けます。`yield` で停止中も中断通知を受け取れるよう、列挙の開始から終了までリスナーを登録します。中断時は次の `next()` や `finally` を待たずに解放を要求し、重複した解放は一度にまとめます。

接続やカーソルの作成直後に中断されると、呼び出し元が識別子を受け取れない場合があります。ホストは所有者と要求IDからも作成した資源を特定できるようにし、応答を渡せなかったときに回収します。

[`sqlite3_interrupt()`](https://www.sqlite.org/c3ref/interrupt.html) は接続単位で作用します。実行中の要求IDと接続の寿命を照合し、割り込みが戻るまで接続を閉じたり次のSQLに回したりしません。長いSQLの準備と実行には[進捗コールバック](https://www.sqlite.org/c3ref/progress_handler.html)でも取り消しを伝えます。[ロック待ちのコールバック](https://www.sqlite.org/c3ref/busy_handler.html)は待機期限と中断通知の両方を扱います。別のタイムアウト設定でこのコールバックを上書きしません。

失敗時は[トランザクションが残っているか](https://www.sqlite.org/c3ref/get_autocommit.html)を調べ、残っていればロールバックします。解放やロールバックにはキャンセル済みのシグナルを使いません。接続状態を復旧できなければそのハンドルを閉じます。

ページ破棄、サービスの停止・再起動、ホストの終了時には、ネイティブ側が所有者ごとに未完了の操作を中断し、実行の終了を待って文と接続を順に解放します。JavaScriptの `finally` が呼ばれない場合も対象です。古いページやサービスの実行世代から新しい接続を操作できないようにします。

## 7. 同時アクセスの制約と対処

### 読み取りと書き込みの組み合わせ

対象は同一端末のローカルファイルです。[WALで並行して読み書きする](https://www.sqlite.org/wal.html#concurrency)にはデータベースと同じディレクトリの `-wal`、`-shm` ファイルを各プロセスが利用できる環境が必要です。ネットワークファイルシステム上の共有は対象外です。

| 画面 | サービス | 別々の接続での動作 |
| --- | --- | --- |
| 読み取り | 読み取り | それぞれが読み取りを開始した時点の確定内容を参照します。 |
| 読み取り | 書き込み | 更新中も画面は直前の確定内容を読めます。コミット後に新しく検索すると更新が見えます。 |
| 書き込み | 読み取り | 上と同じ規則を適用します。 |
| 書き込み | 書き込み | 同じファイルに書き込めるのは一度に1接続です。競合を解消できなければ `busy` を返します。 |

`busyTimeoutMs` は書き込み順序や成功を保証しません。SQLiteがデッドロックを避けるため、[待機せずに競合を返す場合](https://www.sqlite.org/c3ref/busy_handler.html)もあります。

書き込みが集中する処理は短い単位にまとめ、必要ならサービスに集約します。テーブルの作成や移行もアプリ側で担当を決めて通常の更新と競合しないようにします。

[SQLiteが書き込みを直列化](https://www.sqlite.org/isolation.html)しても、画面が編集を始めた後でサービスが同じ行を更新する場合があります。古い内容で上書きしたくないアプリは、読み取った版番号を更新条件に含めます。

```sql
UPDATE notes SET title = ?, version = version + 1
WHERE id = ? AND version = ?
```

`changes === 0n` なら対象の行が削除されたか版番号が変わっています。SQL自体は成功しているので、ロック競合の `busy` とは区別できます。画面で最新の行を再取得し、利用者に確認を促すこともできます。

### 計画前にSQLite単体で観測した動作

LinuxでSQLite 3.55.0のコマンドライン版を2プロセスから起動し、WALを使う同じ一時ファイルを開きました。片方で更新してコミットを保留すると、もう片方からは更新前の値を読めました。読み取りの途中で別の接続がコミットしても、読み取りを終えて次の検索を始めるまで値は変わりませんでした。

別の試行では両プロセスがそれぞれ500回ずつ同じカウンターを加算し、更新元と更新後の値も同じトランザクションで記録しました。

| 1回のトランザクションに含めた加算 | ロックの待機上限 | その試行の結果 |
| --- | --- | --- |
| 1件 | 1秒 | 一方が最初の書き込みで失敗し、他方の500件が反映されました。 |
| 1件 | 5秒 | 一方の500件に続いて他方の500件が反映されました。 |
| 50件 | 1秒 | 両方の計1,000件が反映されました。 |

いずれも `PRAGMA integrity_check` の結果は `ok` でした。この観測からmuon経由の処理時間や待機に必要な秒数は決められません。実装後の試験では競合と解放の順序を制御して再現します。

## 8. 既存コードへの組み込み

### 共通実装と権限の検査

[SQLite公式のAmalgamation](https://www.sqlite.org/amalgamation.html)からバージョンと取得物のハッシュを固定します。検証に使った3.55.0を候補とし、[複数接続でのWALリセットに関する修正](https://www.sqlite.org/wal.html#the_wal_reset_bug)を含む版を選びます。取得元、ビルド設定、配布時の表記を記録し、外部ソースには手を加えません。

[共通C++コード](../../../core/common/src)に論理名の解決、接続とカーソルの管理、SQLの実行、値の変換、キャンセル処理を追加します。[CEF](../../../core/cef/CMakeLists.txt)、[デスクトップのサービスホスト](../../../core/service-host/Makefile)、[Androidの画面とサービス](../../../core/android/runtime/src/main/cpp/CMakeLists.txt)でSQLiteのバージョンとビルド設定をそろえ、同じプロセス内で対象ファイルを扱うSQLite実装を一つにします。

[`sqlite3_stmt_readonly()` だけでは `ATTACH` などを判別できません](https://www.sqlite.org/c3ref/stmt_readonly.html)。そこでSQLの準備と再準備の際に[認可コールバック](https://www.sqlite.org/c3ref/set_authorizer.html)を使います。拒否する操作は読み取り専用の接続での更新、別ファイルを開く `ATTACH`、ファイルに書き出す [`VACUUM INTO`](https://www.sqlite.org/lang_vacuum.html)、利用者によるトランザクション操作、管理対象の設定を変更する `PRAGMA` です。拡張ライブラリの読み込みも無効にします。

権限の適用範囲はmuonのSQLite APIです。[サービスのOS権限](../services.md)で直接ファイルを操作できるNode.jsやnativeコード、広いファイル権限を与えた画面には別のアクセス経路があります。使用中のファイルを通常のファイルAPIで読み書きしたり、異なるSQLite実装で同一プロセスから開いたりすると[ロックを損なう恐れ](https://www.sqlite.org/howtocorrupt.html)があります。

### 画面とサービスをつなぐ処理

| 箇所 | 変更内容 |
| --- | --- |
| [設定の解決](../../../ui/common/service-io.ts)と[サービス定義](../../../ui/common/service-config.ts) | `sqlite.databases` とサービスごとの許可を照合し、[デスクトップ](../../../ui/cef/services.ts)と[Android](../../../ui/android/services.ts)の配布物、開発起動、常駐起動に同じ設定を渡します。 |
| [画面の関数許可と仮想モジュール](../../../ui/common/capability.ts) | `muon.sqlite.open` を追加します。[画面の型](../../../ui/muon.d.ts)と[仮想モジュールの型](../../../ui/muon-virtual-modules.d.ts)をそろえ、ハンドル操作の内部関数は公開しません。 |
| [CEFの内蔵プラグイン](../../../core/cef/src/plugins/builtin)と[AndroidのRPC](../../../core/android/runtime/src/main/cpp/muon_android_rpc_jni.cpp) | ページごとにハンドルを所有させます。[Androidの関数一覧](../../../core/android/function-paths.ts)と[画面側の呼び出し](../../../core/android/renderer/android-api.ts)にも同じAPIを追加します。 |
| [Apple向けの設定](../../../ui/apple/services.ts)と[iOSのサービスホスト](../../../core/apple/ios/services.mm) | 画面と各サービスの権限は別々です。macOSでは別プロセスで動く画面とサービスが同じプロファイルを使います。iOSでは同一プロセス内で接続を分け、アプリがバックグラウンドに移ると画面の接続を解放します。 |
| [サービスSDK](../../../sdk/src/service-runtime.ts)と[Service I/O](../../../core/common/src/services/muon_service_io.cpp) | `context.sqlite` と `sqlite.*` の処理を追加します。[QuickJS](../../../core/common/src/services/muon_quickjs_service_host.cpp)、[Node.js](../../../node/src/service-bridge.ts)、[native](../../../core/common/src/services/muon_native_service_host.cpp)から共通の処理を呼びます。 |
| [C ABI v3](../../../sdk/include/muon_service_io.h)と[C++20](../../../sdk/include/muon_service_io_cpp.h) | 操作名、JSONの引数、バイナリー本体、シグナルを使います。Cではコールバック中に必要なデータをコピーし、C++では `muon::request_service_io` の結果を使います。 |

内部の操作は `sqlite.open`、`sqlite.query`、`sqlite.next`、`sqlite.release`、`sqlite.execute`、`sqlite.transaction`、`sqlite.close` です。画面とサービスで型変換と列挙のコードを共有し、`get()` と `all()` にも同じ列挙処理を使います。後続の要求では接続とカーソルの識別子に加え、元のページまたはサービスのIDと実行世代をホスト側で照合します。

SQLの実行とロック待ちには既存のcardioによる非同期処理を使い、画面やサービスのイベント処理を止めずに完了を呼び出し元のディスパッチャーに通知します。[サービスの中断通知](../../../core/common/src/services/muon_service_http.h)と終了時の処理を利用し、通常の要求が上限に達していても解放できるようにします。

[サービスのエラー判定](../../../sdk/src/service-io.ts)に `busy`、`cursor-active`、制約違反の `constraint`、SQLの誤りを示す `sql-error` を追加します。権限、引数、容量、キャンセルには既存のコードを使います。画面にも対応するコードを返し、診断にはバインドした値や保存先の絶対パスを含めません。

## 9. 実装順序と完了条件

各段階では利用者から観測できる結果を先にテストにし、実装前に失敗、実装後に成功することを確認してコミットします。前の段階のドライバーやサンプルを次の段階でも実行できるようにします。

1. [共通のテストドライバー](../../../core/common-test/Makefile)で接続と更新を実装します。Linuxで一時DBの作成、再接続、テーブル作成、バインド、1行取得ができ、権限の引き上げ、未登録名、範囲外の値、別ファイルへの操作を拒否できれば完了です。接続オプションの既定値と明示値も確認します。
2. 同じドライバーに逐次取得、トランザクション、キャンセルを追加します。2プロセスで第7節の組み合わせを再現し、失敗時のロールバックを確認します。大量の行の取得を打ち切るとカーソルと転送用メモリが解放され、同じ接続で再検索できれば完了です。
3. LinuxのCEF版で画面から使えるようにします。サービスのないサンプルでsimpleとvalidateの両方からメモを保存し、再起動後に読めることを[Playwrightによる画面試験](../../../core/cef-test/plugin-e2e/runtime-api.ts)で確認します。権限拒否、ページの再読み込み、キャンセル後の再検索までできれば完了です。
4. [SDK](../../../sdk/test/service-runtime.test.ts)と[デスクトップのサービス試験](../../../core/cef-test/service-consumer.test.ts)に同じメモの例を追加します。QuickJS、Node.js、C/C++の各サービスが画面と相互に更新を読めること、画面を閉じても常駐サービスが保存できること、停止後に旧世代の接続を使えないことを確認します。Windowsでも開発起動と配布アプリで同じ結果が得られれば完了です。
5. AndroidのWebViewとサービスホストに組み込みます。[QuickJSサービスの試験](../../../ui/android-test/quickjs-services-e2e.test.ts)と[nativeサービスの試験](../../../core/android-test/package.json)で、別プロセスから同じファイルを扱い、画面の再作成、サービスの停止と再起動、権限拒否を確認します。通知ストアとアプリのDBが互いに影響せず、配布APKでもメモを読み戻せれば完了です。
6. SDKとアプリのサンプル、[内蔵プラグイン](../muon-built-in-plugin-reference.md)、[設定](../muon-json-reference.md)、[サービス](../services.md)の利用者向け資料を更新します。配布するnpmパッケージからサンプルをビルドし、対象OSで実行します。`npm test` 全体と各環境の統合試験を行い、結果と実測した転送量、メモリ使用量を記録します。
7. macOSとiOSに組み込み、[試験アプリ](../../../core/apple/sample/sqlite.js)をApple SiliconとIntelのMac、iOS Simulatorで実行します。画面が行を逐次取得している間にQuickJSとCのサービスが同じファイルを更新し、再検索とアプリの再起動で更新内容を読めれば完了です。権限のない接続の拒否とクエリの中断後の再利用も確認します。iPhone向けにはビルドとリンクまで行います。

### 統合試験で確認する条件

| 観点 | 合格条件 |
| --- | --- |
| 読み書きの競合 | 別プロセスがロックを取得したことを合図に、読み取り、待機上限0での失敗、解放後の成功を確認します。待機時間の長短や書き込み順序で合否を決めません。 |
| 結果の大きさ | 行幅と転送上限を固定して件数を増やしても、`query()` が全件を保持せず、消費を止めると次の取得も止まります。行数とバイト数の境目、単独で大きい行、空の結果、`get()`、`all()` も確認します。 |
| 値の往復 | NULL、空文字列、空のBLOB、UTF-8文字列、64ビット整数の両端が一致します。`number` に変換できない整数は精度を落とさず拒否します。 |
| キャンセル | 開始前、待機列、ロック待ち、SQL実行中、列挙の中断、コミット直前と直後、終了処理を個別に再現します。完了は各1回で、中断が他の要求に及ばず、未確定の更新が残りません。 |
| 所有者と解放 | `break`、例外、`return()`、`cursor.release()` でカーソルだけが解放され、接続は再利用できます。`db.release()`、ページ破棄、サービス停止時は接続も解放されます。別のページや旧世代の識別子では操作できません。 |
| 権限と保存先 | 読み取り専用、サービス専用、画面専用を区別し、別プロファイルからは同名でも別のDBを開きます。SQLやリンクを使った許可外のファイル操作も拒否します。 |

第1節の全対象で同じメモを画面とサービスの双方から読み書きし、大量の検索結果を逐次処理できることが全体の完了条件です。検索の中断後も次の操作を続けられ、コミット済みの変更は再起動後にも読み戻せることを確認します。

## 10. 今後の検討事項

サービスが更新した結果を画面に自動で反映する `db.watch()` は別途検討します。SQLiteの[更新フック](https://www.sqlite.org/c3ref/update_hook.html)は接続単位なので、別プロセスの変更を知らせるには通知の経路が必要です。初版では必要に応じて[サービスのイベント](../services.md)で更新を知らせ、画面で再検索できます。

任意の既存ファイルを開くAPI、バックアップと復元、JavaScriptのコールバックを受け取るトランザクション、専用のDBホストも今回の実装範囲から外します。

## 11. 実装後の確認結果

### 同じファイルを複数の接続から使う試験

SQLite 3.55.0を組み込んで、[SDKのメモアプリ](../../../sdk/examples/sqlite-application)をnpmパッケージからビルドしました。Linux（amd64）、Windows（amd64、i686）、Android（x86_64）で画面とQuickJSサービスからメモを1件ずつ保存し、アプリを再起動して2件とも読み戻せました。

| 試験 | 確認できたこと |
| --- | --- |
| [共通ドライバー](../../../core/common-test/muon_sqlite_test.cpp) | 別プロセスの書き込み中も、確定済みの値を読めました。書き込みは待機上限を0にすると `busy` になり、ロックの解放後に成功しました。待機中のキャンセル、制約違反時のロールバック、コミット前後の中断結果も確認しました。 |
| [LinuxのCEF画面](../../../core/cef-test/sqlite.test.ts) | サービスを登録せず、simpleとvalidateの両方で保存と再起動後の読み出しに成功しました。権限を与えていないDBへのアクセスは拒否され、列挙の中断後は同じ接続を再利用できました。 |
| [デスクトップのサービス](../../../core/cef-test/service-consumer.test.ts) | LinuxとWindowsのamd64で開発起動と配布版を、Windowsのi686で配布版を試しました。画面とQuickJS、Node.js、Cの各サービスが同じBLOBを更新でき、画面を閉じた後に常駐サービスが保存した時刻も、次に開いた画面で確認できました。 |
| [C++20のサービス](../../../core/common-test/muon_native_service_host_test.cpp) | 画面とサービスで更新を相互に読み取れました。サービスを再起動すると、停止前の接続は使えなくなりました。 |
| [Androidの配布アプリ](../../../ui/android-test/service-consumer-e2e.test.ts) | Android API 37、メモリーページサイズ16 KiBのエミュレーターで署名済みAPKとAABからのインストールを試しました。WebView、QuickJS、Cの間でBLOBを読み書きし、次の起動でも値が一致しました。 |

Linuxのarm64とarmhfでは、配布用にビルドしたSQLiteと共通ドライバーをリンクし、QEMU上で2プロセスの競合や中断を含む試験を実行しました。両方とも合格しています。これらの環境でのCEF画面の動作と、Androidのarm64実機での動作は未確認です。

### 配布物と回帰試験

`bash build_package.sh --target all` で作成した `muon-ui` と `muon-plugin-sdk` のnpmパッケージを空のディレクトリにインストールしました。同梱サンプルの型チェックを行い、Linuxの3ターゲット、Windowsの2ターゲット、Android向けのアプリをビルドできました。SDKの検査対象はAndroidのarm64-v8aとx86_64を含む7ターゲットです。

`npm test` の初回は並行していた別のビルドが試験用の実行ファイルを上書きしたため、ビルドと試験を分けました。Androidの起動時に確認するAPI一覧と、パッケージ試験で用意するビルド用のファイルにもSQLiteの分を追加しました。

再実行では `cppcheck` と共通テストが通りました。CEFのデバッグビルド中に終了シグナルで中断したため、残りの試験はワークスペースごとに実行しました。下表には各試験の最終結果を1回ずつ数えています。

Windowsのアンインストール試験では、別のウィンドウが「設定」に重なっていると、座標を指定してもメニューを開けませんでした。既存のUI自動操作機能でボタンを直接指定するように試験を変更し、UI試験全体を再実行しました。

長いパスを使うWindowsの試験では、ファイル選択ダイアログの前面表示をOSが拒否する場合がありました。前面に出せないときにも試験がファイル名の入力欄を直接クリックできるようにしました。パスの長さや読み書きの検証内容は変えていません。amd64版で失敗した8件は個別に再実行し、すべて通りました。

Windowsのamd64版では、初回起動時にCEFの展開から画面のタイトル表示までに60秒以上かかり、通知試験が1件時間切れになりました。変更後に画面を待つ上限は初回が120秒、再起動時は従来どおり60秒です。試験全体の制限も60秒延ばしてsimpleモードの試験を再実行し、通知からアプリを起動できることを確認しました。

| 試験 | 成功 | スキップ |
| --- | ---: | ---: |
| SDK | 142 | 0 |
| AndroidのVitest | 111 | 2 |
| Node.js | 3 | 0 |
| UI | 768 | 9 |
| LinuxのCEF（CTest） | 63 | 0 |
| LinuxのCEF（Vitest、2グループ合計） | 262 | 33 |
| Windowsのパス処理とビルダー | 184 | 0 |
| Windowsのプラグイン（i686） | 220 | 30 |
| Windowsのプラグイン（amd64） | 220 | 30 |
| Windowsの通知（i686、amd64） | 18 | 0 |
| Windowsのサーバー（i686、amd64） | 16 | 0 |
| Windowsのサービスホスト（i686、amd64） | 1 | 0 |
| Windowsの画面とサービス（i686、amd64） | 4 | 0 |
| npmパッケージを使うサービス統合試験（Linux、Windows 2種、Android） | 14 | 0 |
| Androidのエミュレーターで別途実行したサービス試験（端末上の試験30件、サービスRPCとQuickJS各2件） | 34 | 0 |

### 逐次取得の転送量とメモリ使用量

Linuxのamd64環境で[共通テストドライバー](../../../core/common-test/muon_sqlite_test.cpp)を実行しました。1行に16バイトの文字列を1つ含む結果を再帰クエリーで生成し、最後まで読み取るたびに件数を照合しました。行数ごとにプロセスを分け、`/usr/bin/time` で常駐メモリの最大値（最大RSS）を測っています。

| 行数 | 応答回数 | 応答の合計 | 1回の最大応答 | 最大RSS |
| ---: | ---: | ---: | ---: | ---: |
| 1,000 | 16 | 31,355バイト | 2,007バイト | 6,212 KiB |
| 1,000,000 | 15,626 | 31,359,386バイト | 2,007バイト | 5,804 KiB |

応答の大きさは行とカーソル識別子を含むJSONのバイト数です。100万行では64行ずつ15,625回受け取った後、空の応答で終了を確認しました。合計の転送量は行数に比例し、1回の最大応答は同じでした。この測定にはプロセス間通信のヘッダー、ブラウザーやJavaScript側のメモリは含みません。SQLiteが並べ替えなどに使う領域はSQLによって変わります。

連番100万件を検索した試験では、最初の64行の応答が1,486バイトでした。途中でカーソルを解放した後、同じ接続で別の検索ができました。

150,000バイトのBLOBを画面用に16進数で表すと、1行だけで応答が300,042バイトになります。この場合も後続の行は次の応答に分かれました。

再測定するには、リポジトリのルートで次のコマンドを実行します。

```sh
make -C core/common-test .build/portable/sqlite
core/common-test/.build/portable/sqlite
/usr/bin/time -f 'peakRSS=%M KiB' core/common-test/.build/portable/sqlite 1000
/usr/bin/time -f 'peakRSS=%M KiB' core/common-test/.build/portable/sqlite 1000000
```
