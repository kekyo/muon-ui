# QuickJSサービスの事前コンパイルとサービスの公開関数を直接呼び出す計画

## 1. 目的と対象

QuickJSサービスの事前コンパイルは、配布用のビルドでも開発起動でも既定で無効です。通常はViteがまとめたJavaScript（JS）をサービス起動時にQuickJSでコンパイルします。事前コンパイルを有効にしたサービスだけをビルド時にQuickJSの中間言語（バイトコード）へ変換し、起動時のコンパイルを省きます。

画面からサービスの公開関数を `await service.foo(a, b)` と呼び出せるようにします。TypeScriptで参照の型を指定する書き方は `services.acquire<T>(id)` です。型引数を省略する `services.acquire(id)` と、関数名を指定する `service.call('foo', [a, b])` も引き続き使えます。

| 対象 | 事前コンパイル | 公開関数の直接呼び出しと型引数 |
| --- | --- | --- |
| Linux・WindowsのCEF版 | QuickJS | QuickJS、Node.js、C/C++のサービス |
| Android版 | QuickJS | QuickJS、C/C++のサービス |

この計画は `develop` の `c4381c75` 時点の実装を基にしています。2件は独立しており、JSで実行するQuickJSサービスでも直接呼び出しを利用できます。

## 2. QuickJSのコンパイルをどこで行うか

[サービスビルダー](../../../ui/common/service-build.ts)はサービスのエントリー、npm依存パッケージ、SDKの実行用コードをViteで単一のESモジュールにまとめます。[サービス設定の読み込み処理](../../../ui/common/service-config.ts)は、`entry` だけを指定した場合も、`project` でnpmプロジェクトを指定した場合も、このビルダーを呼びます。

JSを使う場合は[デスクトップ版](../../../ui/cef/services.ts)が `services/quickjs/<id>.mjs` に、[Android版](../../../ui/android/services.ts)がAPK内の `muon/services/<id>.js` にJSを保存します。起動時に[共通のサービスホスト](../../../core/common/src/services/muon_quickjs_service_host.cpp)がこのソースをQuickJSで評価します。

### 実行時期の比較

| 候補 | 利点と制約 |
| --- | --- |
| muonの共通サービスビルドでViteの出力を検査した直後に変換する（採用） | SDKの実行用コードも含めて変換できます。サービス作者がビルド手順を追加する必要がなく、配布と開発で同じ処理を使えます。 |
| `muon pack` のときだけ変換する | 配布パッケージに処理を限定できます。`muon build` の出力をそのまま起動したときと開発起動では、バイトコードの読み込みを確認できません。 |
| サービスの `package.json` の `scripts` から実行する | サービス単独で成果物を作れます。`entry` だけを指定する構成には別の手順が必要です。作者がQuickJSのバージョンをmuonに合わせる必要もあります。 |
| サービスの `vite.config.ts` にプラグインを追加する | 作者が変換の順序を選べます。現在のビルダーは `configFile: false` で動くため、サービスごとのVite設定を読み込む仕組みが必要です。 |

`muon build`、`muon pack`、muonプラグインを使った `vite build`、`muon run`、Viteの開発起動に共通の設定を適用します。開発時と配布時で既定値を分ける案も検討しました。どちらも既定ではJSを使い、同じ設定で開発中から配布時の動作を確かめられるようにします。

### コンパイラの配布方法

| 候補 | 利点と制約 |
| --- | --- |
| 専用のネイティブツールを `muon-ui` に同梱する（採用） | `muon-plugin-inspector` と同じ[配布の仕組み](../../../ui/scripts/stage-muon-builder.mjs)を使えます。ビルドを実行するPCのOSとCPUごとにツールを用意します。 |
| `muon-builder` にサブコマンドを追加する | 実行ファイルの数を保てます。`muon-builder` 本体がQuickJSに依存します。 |
| WebAssemblyにコンパイルしてNode.jsから呼び出す | ビルド用PCごとのバイナリを省けます。WebAssembly版をビルドして各ランタイムとの互換性を検証する工程が増えます。 |

例えばLinuxのPCからWindows用アプリやAndroid用APKを作るときは、事前コンパイルを有効にしたサービスにだけLinux用のコンパイラを使います。アプリの開発者が別途QuickJSをインストールしたり、配布先でこのツールを実行したりする必要はありません。

## 3. 設定とバイトコードの扱い

### サービス単位の設定とCLI

`muon.json` の `services.<id>.bytecode` は `runtime: "quickjs"` のサービスに指定する真偽値です。省略時は `false` です。次の例では `bytecode` に `true` を指定した `worker` だけを事前コンパイルし、設定を省略した `diagnostics` はJSのまま配布します。

```json
{
  "services": {
    "worker": {
      "runtime": "quickjs",
      "project": "./services/worker",
      "entry": "src/service.ts",
      "bytecode": true
    },
    "diagnostics": {
      "runtime": "quickjs",
      "entry": "./services/diagnostics.ts"
    }
  }
}
```

通常はサービスごとの設定を使います。動作の比較や障害調査で全QuickJSサービスの事前コンパイルを一時的に無効にするには、`--no-quickjs-bytecode` を指定します。この指定はそのビルドに限って `muon.json` より優先されるため、上の例では `worker` もJSのままです。

```bash
npx muon build --no-quickjs-bytecode
npx muon pack --no-quickjs-bytecode
```

[CLI](../../../ui/common/cli.ts)から[ビルド](../../../ui/common/build.ts)と[パッケージ作成](../../../ui/common/pack.ts)の両方に指定を渡します。事前コンパイルを無効にしてもViteによるバンドルと依存関係の検査は有効です。値の型が不正な場合や、ほかのランタイムに `bytecode` を指定した場合は設定項目を示してエラーを返します。

### 変換と読み込み

QuickJS公式の `qjsc -c` はバイトコードをCソースに埋め込んで出力します。muonでは単独のバイナリファイルを生成するため、専用ツールからQuickJSのC APIを呼びます。[QuickJS公式文書](https://bellard.org/quickjs/quickjs.html)

コンパイラとランタイムは[共通のバージョン指定](../../../core/common/quickjs-source.json)と[取得・検証処理](../../../core/common/prepare-quickjs-source.mjs)を使います。計画時点のバージョンは [`2026-06-04`](https://bellard.org/quickjs/quickjs-2026-06-04.tar.xz) です。APIの宣言とコメントはこのアーカイブの `quickjs.h` にあります。

1. ビルダーはViteが出力したモジュール数、外部依存、動的インポートとJSのサイズ上限（8 MiB）を従来どおり検査します。事前コンパイルが有効なときだけ、検査済みのJSと[許可したモジュール名](../../../ui/common/service-plugins.ts)を専用ツールへ渡します。
2. QuickJSはコンパイルだけでもインポート先を解決するため、専用ツールは `muon:counter` など許可済みのモジュールを仮登録します。また、ソース本文を除いてエラーの行番号情報を残すため、`JS_SetStripInfo` に `JS_STRIP_SOURCE` を指定します。
3. 専用ツールは `JS_Eval` に `JS_EVAL_TYPE_MODULE | JS_EVAL_FLAG_COMPILE_ONLY` を指定してコンパイルし、`JS_WriteObject` と `JS_WRITE_OBJ_BYTECODE` でモジュールを書き出します。サービスのトップレベルのコードや実際のネイティブプラグインは実行しません。変換に失敗した場合はサービスIDと原因を示してビルドを中止します。
4. ビルダーはサービスごとに形式を区別し、バイトコードなら `.qbc`、JSなら従来の `.mjs` または `.js` を配置します。バイトコードのときは元のJSバンドルを併せて配布しません。ビルド時と読み込み時の両方で成果物のサイズを検査します。
5. サービスホストは形式とQuickJSのバージョンを確認し、[共通エンジン](../../../core/common/src/quickjs/muon_quickjs_engine.cpp)で `JS_ReadObject` に `JS_READ_OBJ_BYTECODE` を指定して読み込みます。`JS_ResolveModule` でそのサービスに許可した実際のプラグインを解決し、`JS_EvalFunction` で実行します。JSの場合は現在の `JS_Eval` を使います。起動期限、メモリ制限、非同期の初期化と例外処理は両形式で共通です。

### 配布と互換性

[QuickJSのバイトコードはバージョンに依存し、実行前の安全性検証がありません](https://bellard.org/quickjs/quickjs.html)。[plan17](./plan17.md)で検討したとおり、汎用の配布形式には使いません。形式とバージョンを照合してもファイルの出所は確認できません。信頼できるアプリのビルドで生成し、対応するランタイムと一緒に配布したものだけを読み込みます。外部から任意の `.qbc` を指定する機能は設けません。

デスクトップ版では `muon-services.json` と[Linux](../../../core/service-host/muon_service_host_linux.cpp)・[Windows](../../../core/service-host/muon_service_host_windows.cpp)の読み込み処理で形式を共有します。Android版では[アセットのパス検査](../../../core/android/runtime/src/main/java/dev/muon/runtime/MuonServiceProcess.java)を形式に合わせ、[アセット読み込み時のUTF-8検査](../../../core/android/runtime/src/main/cpp/muon_android_service_source.cpp)はJSにだけ適用します。圧縮されたアセットでも元のバイト列を読み出せるようにします。

計画時点では32ビットと64ビットの各ターゲットで同じバイトコードを共有できるかは未確認でした。実行できた組み合わせは[検証結果](#バイトコードを実行した環境)に記録しました。`.qbc` に記録した形式やQuickJSのバージョンが合わない場合は、`JS_ReadObject` を呼ぶ前に拒否して再ビルドを案内します。

## 4. サービスの公開関数を直接呼び出す

### 参照の取得と型指定

画面でサービスを取得すると、そのページが所有する参照（`MuonServiceHandle`）が返ります。サービス固有の型を定義するのはアプリの開発者です。次の例では同じ画面で型引数を指定する呼び出しと省略する呼び出しを併用しています。

```ts
interface CounterService extends MuonServiceHandle {
  increment(value: number): Promise<number>;
  reset(): Promise<void>;
}

const services = window.muon.services;
if (!services) throw new Error('Service access is not enabled');

const counter = await services.acquire<CounterService>('counter');
try {
  const result = await counter.increment(123);
  console.log(result);
  await counter.reset();
} finally {
  await counter.release();
}

const service = await services.acquire('counter');
try {
  await service.call('increment', [123]);
  const s = service as CounterService;
  await s.reset();
} finally {
  await service.release();
}
```

`counter.increment(123)` は同じ参照の `counter.call('increment', [123])` に、`counter.reset()` は `counter.call('reset', [])` に相当します。型引数を省略して取得した参照にも同じ関数があります。`as CounterService` は変数の型を指定するだけで、サービスを再取得しません。

[公開型](../../../ui/muon.d.ts)と[共通レンダラー](../../../core/common/renderer/services.ts)の `MuonServicesApi` に、次のシグネチャを使います。[`muon:services` の宣言](../../../ui/muon-virtual-modules.d.ts)も `MuonServicesApi["acquire"]` を参照しているので、どちらの入口でも同じ型指定を利用できます。

```ts
interface MuonServicesApi {
  readonly acquire: <T extends MuonServiceHandle = MuonServiceHandle>(
    id: string,
  ) => Promise<T>;
}
```

`T` に `CounterService` を指定すると、取得結果は `Promise<CounterService>` です。型引数を省略し、代入先などからも型が決まらない場合は `Promise<MuonServiceHandle>` になります。サービスIDを表す `id` はどちらでも必須です。[TypeScriptの型引数の既定値](https://www.typescriptlang.org/docs/handbook/2/generics.html#generic-parameter-defaults)

公開関数だけを定義した型を受け取り、`Promise<MuonServiceHandle & T>` を返す案も検討しました。この形では既存メンバと同名の関数が交差型に残り、実際に呼べる関数と型が食い違うことがあります。採用した形なら指定した `T` がそのまま返り、`MuonServiceHandle` と互換性のない定義を型検査で検出できます。

サービスIDに対してどの型を指定するか、公開関数の引数や戻り値が実装と合っているかは開発者が確認します。型引数を実行時の照合には使いません。共有の宣言と実際のサービスを照合したい場合は、引き続きSDKの [`bindServiceClient()`](../../../sdk/src/service-binding.ts) を利用できます。

### 関数を追加する方法

現在の `acquire()` は取得した参照を使って `describe` を呼び、公開関数とイベントの定義を受け取ります。これは画面から別プロセスのサービスを呼ぶための通信（RPC）の一部です。[インターフェイスの検証処理](../../../sdk/src/service-interface.ts)は公開関数を最大256件に制限しています。

| 候補 | 利点と制約 |
| --- | --- |
| 取得時に公開関数を追加する（採用） | 一覧は取得済みなので追加の通信は不要です。参照ごとに公開関数の数だけ関数を作ります。 |
| `Proxy` でプロパティを参照したときに関数を作る | 利用した関数だけを作れます。特殊なプロパティの処理や、同じ関数を再度参照したときの扱いが複雑になります。 |
| SDKの `bindServiceClient()` を拡張する | 共有の定義から型を推論できます。画面側でSDKを読み込み、参照を変換する手順が必要です。 |

共通レンダラーで `Object.freeze()` を呼ぶ前に、検証済みの `interface.methods` にある名前から、次節の除外対象を省いて関数を追加します。各関数は引数を順番に配列へまとめ、同じ参照の [`connection.call(name, args)`](../../../sdk/src/service-connection.ts) を呼びます。イベントの購読方法は従来どおり `subscribe()` です。

引数と戻り値の検証、`bigint` や `Uint8Array` の変換、コールバックの有効期間、例外の通知と `release()` 時の処理は既存のRPCに任せます。サービス実装と通信プロトコルは変更しません。将来、共有の定義から `ServiceMethods<typeof counterInterface>` のような型を作る場合は、SDKの `ServiceArguments` と `ServiceValue` を利用できます。この型の追加は今回の対象外です。

### 名前の衝突とキャンセル

既存のメンバを優先し、次の名前の公開関数は `call()` で明示的に呼び出します。サービス側でこれらの名前を宣言することはできます。

| 直接呼び出しから除く名前 | 理由 |
| --- | --- |
| `call`、`subscribe`、`release` | 関数の呼び出し、イベント購読、参照の解放に使います。 |
| `id`、`generation`、`interface` | 参照の識別情報とインターフェイス定義を保持します。 |
| `constructor`、`toString`、`valueOf` など | 参照が継承しているメンバを保ちます。 |
| `then` | [Promiseが結果を受け取る処理](https://tc39.es/ecma262/multipage/control-abstraction-objects.html#sec-createresolvingfunctions)がこの関数を呼ぶため、`acquire()` 自体が完了しないおそれがあります。 |
| `toJSON` | [JSONへの変換](https://tc39.es/ecma262/multipage/structured-data.html#sec-serializejsonproperty)だけでサービスを呼び出してしまうのを防ぎます。 |

例えばサービスが `call`、`release`、`then` を公開しているときも、参照の解放と区別して呼び出せます。

```ts
const service = await services.acquire('worker');
try {
  await service.call('call', [123]);
  await service.call('release', []);
  await service.call('then', ['hello']);
} finally {
  await service.release();
}
```

直接呼び出しではすべての引数を公開関数に渡します。例えば `values` が配列でも `service.foo(values)` の引数は1個です。`call()` では `service.call('foo', [values])` と書き、キャンセル用のシグナルも渡す場合は `service.call('foo', [values], { signal })` と書きます。

## 5. 実装順序と完了条件

既存のランタイムで直接呼び出しを使えるようにしてから、QuickJSのコンパイラと実行環境を接続します。各段階で先にテストを追加して失敗を確認し、実装後に同じテストを通してから、動作を確認できる単位でコミットします。

### 段階1　サービス参照と型引数

[共通のRPCテスト](../../../ui/common-test/service-rpc-api.test.ts)と型検査を追加し、画面から取得した参照で直接呼び出しを使えるようにします。

- [x] `window.muon.services` と `muon:services` の両方で `acquire<T>(id)` と `acquire(id)` を併用できます。型を指定した場合の引数と戻り値、誤った引数の型エラー、省略した場合の既定型を確認します。
- [x] 引数なし、複数引数、配列、64ビット整数、バイト列、コールバックとサービス側のエラーについて、直接呼び出しと `call()` で同じ結果を得られます。
- [x] 名前の衝突があっても取得、JSONへの変換、購読、解放で意図しないRPCが発生しません。衝突した公開関数は `call()` で呼べます。解放済みの参照への呼び出しは `closed` になり、別の参照は引き続き使えます。

### 段階2　専用コンパイラと共通ホスト

ビルド用PCで動く専用ツールを作り、[QuickJSサービスホストのテスト](../../../core/common-test/muon_quickjs_service_host_test.cpp)から実際に生成したバイトコードを起動します。この段階でアプリ全体をパッケージ化せずに変換と実行を確認できます。

- [x] サービスの初期化は起動時にだけ実行されます。同じサービスをJSとバイトコードの両方から起動し、関数呼び出し、非同期の初期化、エラーの行番号と停止を確認できます。
- [x] [ネイティブプラグインを使う例](../../../sdk/examples/services/quickjs-native.ts)が許可された関数を呼び出せます。許可されていないモジュール、形式やバージョンの不一致、サイズ超過を診断できます。

### 段階3　デスクトップ版でのビルドと開発起動

専用ツールをnpmパッケージに含め、[サービス設定のテスト](../../../ui/common-test/quickjs-service-config.test.ts)に加えて、実際のアプリをLinuxとWindowsで起動します。

- [x] `entry` 単独とnpmプロジェクトの両方で、`bytecode` を省略した場合と `false` を指定した場合は専用ツールを起動せず、`.mjs` を使います。`true` を指定したサービスだけが `.qbc` で動作します。両形式の混在とCLIによる一括無効化を確認できます。設定の誤りや変換の失敗は対象のサービスを示して報告します。
- [x] `muon build`、`muon pack`、`vite build` の成果物を元のプロジェクトがない場所に移しても起動できます。`muon run` とViteの開発起動でも既定ではJSを使い、Viteではサービスや依存の変更が反映されます。コンパイルに失敗した後も編集して再試行できます。

### 段階4　Android版のAPKと開発起動

[APKの生成処理](../../../ui/android/build.ts)と読み込み処理を両形式に対応させ、[Androidのサービス試験](../../../ui/android-test/quickjs-services-e2e.test.ts)を実機とエミュレーターで行います。

- [x] 開発用APK、`muon build` のdebug APK、`muon pack --type apk` の署名済みrelease APKで、既定の `.js` と `bytecode: true` で生成した `.qbc` の各サービスが起動して応答します。圧縮アセットとネイティブプラグインを使う場合も確認します。
- [x] [開発用APKの再利用判定](../../../ui/android/development-cache.ts)にサービスの内容と形式が反映されます。サービスを更新すると新しい結果が返り、画面だけの変更ではAPKを作り直しません。
- [ ] Android実機でJSとバイトコードの各サービスを呼び出します。検証時には実機が接続されていませんでした。

### 段階5　配布物の検証と利用手順

- [x] Linuxのamd64・armhf・arm64、Windowsのi686・amd64、Androidのarm64-v8a・x86_64で、どのビルド用PCから生成したバイトコードを実行できたか記録します。両形式で同じサービスの起動時間と配布サイズを比較し、開発中の再ビルド時間も記録します。
- [x] Playwrightで画面から対象ランタイムごとに呼び出し、型指定の有無、既存の `call()`、キャンセル、参照の解放を確認します。QuickJSでは事前コンパイルの有無を切り替えて同じ操作を確認します。
- [x] [サービスガイド](../services.md)、[QuickJSのチュートリアル](../quickjs-service-tutorial.md)、[設定リファレンス](../muon-json-reference.md)、[CLIの説明](../muon-cli-advanced-topics.md)と利用例に設定方法、型指定、名前が重なる場合の呼び方を反映します。
- [x] プロジェクト全体の `npm test` を実行し、各段階の完了条件と結果を照合します。実行した環境と未検証の組み合わせを区別して記録します。

## 6. 実装と検証の結果

### ビルドとサービスの起動

[専用コンパイラ](../../../builder/src/muon_quickjs_compiler.c)を `muon-ui` のビルド用ツールに加えました。ビルド用PCで動く実行ファイルを選び、Viteの出力を検査した後に、`bytecode: true` を指定したサービスだけを変換します。アプリの配布物にコンパイラは含みません。`muon build` と `muon pack` ではコンパイラを取り除いた状態でも、`--no-quickjs-bytecode` を付けてJSを生成できました。

[`.qbc` のヘッダー](../../../core/common/src/quickjs/muon_quickjs_bytecode.h)には形式、QuickJSのバージョン、データの破損を検出するためのチェックサムを記録しました。実行環境では読み込む前にこれらとファイルサイズを照合します。チェックサムで配布元の信頼性は判断できません。

[画面で取得する参照](../../../core/common/renderer/services.ts)には、検証済みの公開関数を追加してから `Object.freeze()` を適用しました。TypeScriptで型引数を省略したときの型は `MuonServiceHandle` です。サービス固有の関数を型検査するには、この型を拡張して `acquire<T>()` の `T` に指定します。既存のプロパティ、継承した名前、`then`、`toJSON` と重なる公開関数や、キャンセル用のシグナルを渡す呼び出しには `call()` を使います。

### バイトコードを実行した環境

QuickJS `2026-06-04` で、非同期初期化、64ビット整数、Unicode文字列を使う同じモジュールを次の5環境でコンパイルしました。各環境の共通エンジンで5種類の出力をそれぞれ実行し、全25通りで同じ結果を得ました。

| コンパイラと共通エンジンの対象 | 実行方法 | 読み込めた出力 |
| --- | --- | --- |
| Linux amd64 | Linux上で直接実行 | 5環境すべて |
| Linux armhf | QEMU | 5環境すべて |
| Linux arm64 | QEMU | 5環境すべて |
| Windows i686 | Wine | 5環境すべて |
| Windows amd64 | Wine | 5環境すべて |

Android用のネイティブプラグインを使うサービスについても、5環境の出力はLinux amd64で作成したAPK内の `worker.v1.qbc` とバイト単位で一致しました。

このAPKをAndroid 15（API 35）のx86_64エミュレーターに入れ、x86_64で実行した場合と、ARM命令の変換機能でarm64-v8aを実行した場合の両方で、画面からJSとバイトコードの各サービスを呼び出せました。Androidの実機とLinuxのARM実機では確認していません。

### アプリの動作

- Linux amd64では `vite build`、`muon build`、`muon pack` の出力をそれぞれ移動し、元のプロジェクトを参照できない場所から起動しました。各アプリでJSとバイトコードのサービスが同時に応答しました。
- Linux amd64の `muon run` とViteの開発起動では、QuickJSの事前コンパイルを切り替えてPlaywrightで確認しました。QuickJS、Node.js、C/C++の各サービスで直接呼び出し、`call()` のキャンセル、解放後の `closed` を確認しました。Viteで変換に失敗した後も直前のサービスは動作を続け、修正して再試行できました。
- Linux amd64とWindows amd64では、npmパッケージから作った独立したプロジェクトで `muon run` とViteの開発起動を確認しました。元のプロジェクトを削除した後もLinux amd64とWindowsのi686・amd64の配布アプリからサービスを呼び出せました。Windowsのテスト用PCでは権限設定が `simple` と `validate` の両方で、直接呼び出し、キャンセルと解放を確認しました。
- Androidでは開発用APK、debug APK、署名済みrelease APKを起動しました。圧縮した `.qbc` からプラグインを利用でき、`muon build --no-quickjs-bytecode` では両サービスが `.js` になりました。Viteで画面だけを変更するとアプリのプロセスはそのまま動作し、サービスを編集するとAPKを更新して新しい応答を返しました。

### サービスの起動時間とサイズ

Linux amd64で、文字列を返す `echo` 関数を1つ持つサービスを使いました。各形式を交互に実行し、測定を2回行いました。表の時間はそれぞれの測定の中央値です。並行して別のテストも実行していたため、値はこの環境での参考値です。

| 項目 | JS | バイトコード |
| --- | ---: | ---: |
| サービスファイルのサイズ（圧縮前） | 32,091バイト | 25,989バイト |
| サービスの起動（1回目／2回目） | 1.868 ms／1.936 ms | 0.409 ms／0.427 ms |
| 編集後の再ビルド（1回目／2回目） | 40.71 ms／36.32 ms | 56.36 ms／48.74 ms |

起動時間はファイルをメモリに読み込んだ後、`MuonQuickJsServiceHost::Start` を呼んでからサービスの初期化が完了するまでです。各形式で最初の10回を除き、100回を集計しました。アプリや画面の起動時間は含みません。

再ビルド時間はソースを編集した後に `resolveMuonServices()` を呼び出してから処理が戻るまでです。Viteのバンドルと、有効にした場合は事前コンパイルの時間を含みます。各形式で最初の5回を除き、20回を集計しました。サービスの再起動、画面の更新、AndroidのAPK作成は含みません。

### 全体テストの結果

`npm test` を最後まで実行しました。Cppcheck、共通ホストの試験、CEFのCTest 60件はすべて通りました。Vitestでは1,869件が成功し、104件がスキップされ、Windowsインストーラーのショートカット起動試験がi686とamd64で各1件失敗しました。このため全体の終了コードは1でした。

配布用のWindowsランタイムに実装前のビルドが残っていました。両CPU向けに `npm run build:target --workspace muon-core -- dist Release <target>` を実行し、`<target>` に `windows-i686` と `windows-amd64` を指定して再ビルドしました。失敗した2件が通った後、`npm run test --workspace muon-ui` でUIテスト一式を再実行しました。結果は702件成功、9件スキップ、失敗なしです。

UIの結果を再実行分に置き換えると、Vitest全体で1,871件成功、104件スキップです。この集計に、別途実行した開発用・配布用アプリの試験は加えていません。
