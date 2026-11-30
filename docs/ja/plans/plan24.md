# Android ランタイムの責務と権限 API の再設計

## 目的と範囲

Muon の Android コアが受け持つのは、Web ページの表示、ページから呼べる操作の制限、ネイティブプラグインやサービスの実行、Android との連携である。USB や加速度センサーのように特定の用途で使う機能はコアから外す。新しいデバイスやサービスを追加する開発者が、その利用に必要な権限をプラグインで宣言・実装できるようにする。

Muon 自身が解釈するデータと呼び出しの管理を NDK の C/C++ に寄せ、Java/Kotlin との間で値を変換する回数と、同じ状態を両方で管理する負担を減らす。Android System WebView、通常の Activity、既存のプラグイン呼び出しを使い、Java には Android がクラスやコールバックを要求する箇所と、それに伴う SDK 操作をまとめる。

削除・置換の対象にする機能と API は後方互換性を考慮せずに削除する。旧名の転送、互換用の型宣言、動作しない代替関数は設けない。対象は Android バックエンドと、その API を公開する SDK・ビルドツールである。デスクトップでの新しい権限機能の実装や、製品用 USB・加速度プラグインの配布は別途検討する。

## 現行コードから分かったこと

調査時点は `develop` の `f9f4a88f`。製品ランタイムには Java が28ファイル、計6,918行あり、Kotlin の `.kt` はない。このほかにアプリのビルド時に論理サービスごとの Java クラスを生成する。Gradle の Kotlin スクリプトとテスト用 Java は製品ランタイムの集計から除いた。最小対応は API 24、対象の ABI は `arm64-v8a` と `x86_64` である。利用アプリにはビルド済み Android ライブラリ（AAR）を配布している。[ランタイムのソース](https://github.com/kekyo/muon-ui/blob/f9f4a88f1b88e5fe480cbe688c1d965a6b8ae239/core/android/runtime/src/main)・[サービスクラスの生成](https://github.com/kekyo/muon-ui/blob/f9f4a88f1b88e5fe480cbe688c1d965a6b8ae239/ui/android/build.ts)・[対応環境](https://github.com/kekyo/muon-ui/blob/f9f4a88f1b88e5fe480cbe688c1d965a6b8ae239/core/android/toolchain.json)・[Android 版の配布方法](../android.md)

### ページからネイティブコードを呼ぶ経路

Muon はページからの関数呼び出し（RPC）を共通の C++ ホストで管理し、tra-ffic でネイティブプラグインの関数を呼ぶ。cardio は Android の Looper に接続し、処理を所有するスレッドへ非同期の仕事を戻す。Android の Java と C/C++ の呼び出しには JNI を使う。[共通 RPC ホスト](https://github.com/kekyo/muon-ui/blob/f9f4a88f1b88e5fe480cbe688c1d965a6b8ae239/core/common/src/rpc/muon_rpc_host.cpp)・[ネイティブプラグインの実行](https://github.com/kekyo/muon-ui/blob/f9f4a88f1b88e5fe480cbe688c1d965a6b8ae239/core/common/src/plugins/muon_plugin_runtime.cpp)・[Android の cardio 接続](https://github.com/kekyo/muon-ui/blob/f9f4a88f1b88e5fe480cbe688c1d965a6b8ae239/core/android/runtime/src/main/cpp/muon_android_dispatcher.cpp)

現在の WebView では Java の `MuonRpcBridge` が送信元のオリジンとメインフレームかどうかを確認する。さらに要求の JSON を読み、同じ引数から JSON 文字列と `NativeArgument[]` を作る。分割して受け取るバイナリも Java で組み立てる。C++ は呼び先に応じて使う表現を選ぶ。ネイティブプラグインはそのまま C++ から呼び出せるが、Android 組み込み関数には引数を再び Java に渡す経路がある。[WebView の受信と完了通知](https://github.com/kekyo/muon-ui/blob/f9f4a88f1b88e5fe480cbe688c1d965a6b8ae239/core/android/runtime/src/main/java/dev/muon/runtime/MuonRpcBridge.java)・[JNI と呼び先の選択](https://github.com/kekyo/muon-ui/blob/f9f4a88f1b88e5fe480cbe688c1d965a6b8ae239/core/android/runtime/src/main/cpp/muon_android_rpc_jni.cpp)

例えば `muon.environments.getProcessId()` は、引数がなくても次の順に実行される。[PID を返す現行実装](https://github.com/kekyo/muon-ui/blob/f9f4a88f1b88e5fe480cbe688c1d965a6b8ae239/core/android/runtime/src/main/java/dev/muon/runtime/MuonAndroidPlatformService.java)

```text
ページ → WebView の Java リスナー → C++ の RPC ホスト
    → Java で引数を再解析して PID を取得 → C++ に完了通知 → Java から WebView に返信
```

### デバイス固有の権限処理

`muon.android.permissions.request(names)` は、要求された名前がアプリの Manifest に宣言されているか検査する。同じ Java クラスが USB の接続 ID、許可ダイアログ、切断通知も扱う。通知権限には別の未完了要求があり、Activity の権限コールバックはどの処理が応答を待っているかを順番に問い合わせる。WebView の位置情報要求と、ローカルネットワークへのアクセス許可後にページを再読み込みする処理にも独自の継続処理がある。[通常権限と USB](https://github.com/kekyo/muon-ui/blob/f9f4a88f1b88e5fe480cbe688c1d965a6b8ae239/core/android/runtime/src/main/java/dev/muon/runtime/MuonAndroidDeviceService.java)・[通知権限](https://github.com/kekyo/muon-ui/blob/f9f4a88f1b88e5fe480cbe688c1d965a6b8ae239/core/android/runtime/src/main/java/dev/muon/runtime/MuonAndroidNotificationPermissionService.java)・[WebView の権限処理](https://github.com/kekyo/muon-ui/blob/f9f4a88f1b88e5fe480cbe688c1d965a6b8ae239/core/android/runtime/src/main/java/dev/muon/runtime/MuonWebPermissions.java)

USB と加速度の関数名は TypeScript の組み込み一覧、レンダラーの公開 API、C++ の呼び出し許可、Java の振り分けに個別に登録されている。USB はパッケージ作成時にも参照される。利用できる関数名を調べて Manifest に `MuonUsbDeviceProvider` を追加し、このクラスを通じて画面とサービスが接続 ID を共有する。公開 Java メソッドには機器の列挙・監視・オープンも含まれる。[組み込み関数一覧](https://github.com/kekyo/muon-ui/blob/f9f4a88f1b88e5fe480cbe688c1d965a6b8ae239/core/android/function-paths.ts)・[USB の公開クラス](https://github.com/kekyo/muon-ui/blob/f9f4a88f1b88e5fe480cbe688c1d965a6b8ae239/core/android/runtime/src/main/java/dev/muon/runtime/MuonUsbDeviceProvider.java)・[製品 Manifest](https://github.com/kekyo/muon-ui/blob/f9f4a88f1b88e5fe480cbe688c1d965a6b8ae239/ui/android/templates/AndroidManifest.xml.fc)

## Android 側に残る境界と他の方式の比較

| 方式 | Muon での判断 |
| --- | --- |
| SDL と Qt の Android 移植 | SDL は Java の Activity が OS のイベントを受けてネイティブ側へ渡す。Qt は Activity や Service の Android クラスを提供し、Qt WebView は OS の WebView を使う。Muon も Android との接点を AAR に収める。この責務分担を採用するために SDL や Qt を組み込む必要はない。[SDL の Android 移植](https://wiki.libsdl.org/SDL3/README-android#how-the-port-works)・[Qt の Android 実装](https://doc.qt.io/qt-6/android-how-it-works.html)・[Qt WebView](https://doc.qt.io/qt-6/qtwebview-index.html) |
| GameActivity | 自前描画用の SurfaceView と入力処理を C/C++ に提供する。WebView は併設できるが、Web メッセージの受信には WebView のリスナーが、サービスの起動には Service クラスが引き続き必要になる。Muon の主画面には通常の Activity と System WebView を使う。[GameActivity の構成](https://developer.android.com/games/agdk/game-activity/get-started) |
| NativeActivity | OS が提供する Activity からネイティブコードを起動できる。標準の C コールバックには、既存画面への通知タップを受ける `onNewIntent`、権限要求の結果、画面回転時に Muon の表示設定を引き継ぐ現在のメソッドに直接対応するものがない。[NativeActivity のコールバック](https://developer.android.com/ndk/reference/struct/a-native-activity-callbacks)・[Muon の Activity](../../../core/android/runtime/src/main/java/dev/muon/runtime/MuonAppActivity.java) |
| Android クラスの直接生成 | 一時的な試作では Java/Kotlin ソースを使わず、Node.js で WebViewClient の派生クラスを生成した。D8 で最小 API 24 向けに変換し、DEX（Android のバイトコード）に基底クラスのコンストラクター呼び出しと native メソッドがあることを確認した。端末でのコールバックは未検証である。この方法にはクラスを生成するコードの保守が加わり、JNI の往復も残るため、本計画では採用しない。[D8](https://developer.android.com/tools/d8)・[JNI の設計指針](https://developer.android.com/ndk/guides/jni-tips) |

System WebView のドキュメント開始時のスクリプト登録、テキストと ArrayBuffer によるメッセージ、ナビゲーション、Service Worker のリクエスト処理には Android または AndroidX の API が必要である。Activity を変更してもこの境界は残る。サービスを使うアプリには、OS が画面とは独立に起動・停止できる Service と起動通知用の BroadcastReceiver が必要である。サービス RPC は、接続を確立してファイルディスクリプターを渡した後はすでにネイティブのソケットを使う。[WebView のホスト](../../../core/android/runtime/src/main/java/dev/muon/runtime/MuonWebViewHost.java)・[WebViewCompat](https://developer.android.com/reference/androidx/webkit/WebViewCompat)・[サービスの接続](../../../core/android/runtime/src/main/java/dev/muon/runtime/MuonServiceProcess.java)・[Android の Service](https://developer.android.com/develop/background-work/services)

## 汎用の権限 API

ページからは `muon.permissions.getState(対象)` と `muon.permissions.request(対象)` で許可を照会・要求する形を提案する。対象にはプラグインが宣言した操作と、必要に応じてそのプラグインが発行した機器などの識別子を使う。対象を表す TypeScript 型と戻り値は段階1で具体化する。利用者の拒否、要求の中断、対象の消失を呼び出し側が区別できるようにする。

| 利用例 | 誰が何を扱うか |
| --- | --- |
| カメラやマイク | プラグインは必要な Android の実行時権限名を宣言する。同じ許可手順を使う機能は宣言だけで追加できる。Android ホストが Manifest を照合し、前景の Activity から OS に要求する。[Android の実行時権限](https://developer.android.com/training/permissions/requesting) |
| USB 機器を一台選んで利用 | プラグインが機器を列挙して接続 ID を発行し、その ID の機器について OS に許可を求める。OS は結果を PendingIntent で返す。切断時に許可と接続 ID が失効するため、再接続した機器は改めて照合する。コアは接続 ID の形式や USB の手順を解釈しない。[UsbManager](https://developer.android.com/reference/android/hardware/usb/UsbManager) |
| 加速度の取得 | 現行の通常の加速度計は約 10 Hz を要求し、測定用の許可ダイアログを必要としない。プラグインが機器の有無と購読の開始・停止を扱い、Muon はページからの利用を制限する。NDK のセンサー取得 API を使う際は対応 OS を確認する。推奨の `ASensorManager_getInstanceForPackage` は API 26 以降である。[現行の測定条件](https://github.com/kekyo/muon-ui/blob/f9f4a88f1b88e5fe480cbe688c1d965a6b8ae239/core/android/runtime/src/main/java/dev/muon/runtime/MuonAndroidAccelerometer.java)・[Android のセンサー](https://developer.android.com/develop/sensors-and-location/sensors/sensors_overview)・[NDK Sensor API](https://developer.android.com/ndk/reference/group/sensor) |
| 通知・画面を持たないサービス | 通知は実行時権限と、アプリやチャネルの通知設定を個別に扱う。サービスは操作時に実際の許可を確認する。利用者の操作が必要なら前景で要求する必要を呼び出し元に伝える。前景サービス自体の起動条件や通知の掲示は引き続きサービス側で扱う。[Android の通知権限](https://developer.android.com/develop/ui/compose/notifications/notification-permission)・[前景サービスの起動条件](https://developer.android.com/develop/background-work/services/fgs/restrictions-bg-start) |

権限を要求できるページと、OS がアプリに与えた許可は寿命も適用範囲も異なる。プラグインの宣言をビルド時に既存の関数カタログと結び付け、共通 API を呼んだページが対象の操作を利用できるかをホストで検査する。アプリがカメラとマイクの両方を Manifest に宣言しても、マイクだけを許可したページからカメラのダイアログを開けては困る。JavaScript が引数に渡した名前だけで呼び出し元を認定せず、通常のプラグイン呼び出しと同じ許可判定を通す。機器を実際に開くときにはプラグインが OS の許可と対象の有効性を再確認する。[ビルド時の関数カタログ](../../../ui/android/plugin-catalog.ts)・[実行時の許可検査](../../../core/common/src/rpc/muon_rpc_host.cpp)

Android ホストはダイアログを出せる前景画面かを確認し、要求とそのページの呼び出しを対応付ける。競合する要求は同時に開始せず、応答を元の呼び出しに一度だけ返す。ページ遷移・画面の再生成・キャンセルで返却先が失効した場合、後から届く OS の結果を新しいページへ配送しない。すでに OS が与えた許可は、次の呼び出し時に改めて照会できる。

プラグイン開発者は通常の権限を宣言でき、対象固有の許可手順が必要ならその実装を登録できるようにする。現在のプラグイン初期化 API は Activity を渡さない。プラグインが Android ホストに依頼できる操作は権限の照会と要求に絞り、Activity の所有権はホストが持つ。追加の Android クラスと Manifest は既存の `android.libraries` で AAR として同梱できる。ネイティブの共有ライブラリは既存のプラグイン配布経路を使う。[プラグインの C ABI](../../../sdk/include/muon_plugin_api.h)・[AAR とネイティブライブラリの取り込み](../../../ui/android/build.ts)

## 実装段階と完了条件

各段階はテスト用アプリを動かせる単位で進める。変更前に期待する振る舞いのテストを追加して失敗を確認し、実装後に同じテストを通してコミットする。機能を削除するときは、削除を確認する一時テストと実装変更をいったんコミットし、次のコミットで一時テストを削除する。汎用 API の利用、呼び出し権限の検査、ページ破棄後の動作を調べるテストは残す。

### 段階1　通常の実行時権限と通知権限を共通化する

最初にカメラやマイクなどの宣言型の要求をページから利用できるようにする。次に通知権限も同じ要求・結果配送に載せ、機能ごとの要求番号と Activity からの振り分けを整理する。新しい API で置換する旧 `muon.android.permissions` と通知の権限専用メソッドを取り除く。通知全体の有効状態・チャネル・履歴など、権限要求と異なる情報は通知機能で扱う。WebView による位置情報の要求ではオリジン検査と元のコールバックを、LAN の許可要求では許可後の再読み込みを保つ。[通知ダイアログの端末試験](../../../core/android-test/android/app/src/androidTest/java/dev/muon/runtime/MuonNotificationPermissionDialogTest.java)・[公開済みの権限と通知の仕様](../android.md)

- [x] 許可済み、拒否、中断、前景画面なしを区別できる。ダイアログを表示したままページを切り替えても結果は新しいページに届かない。
- [x] 通知の実行時権限がある端末と、その権限要求が不要な OS で通知状態を照会できる。Manifest に宣言していても、ページに許可していない対象への要求は OS を呼ぶ前に拒否する。

アプリは `android.permissionTargets` で対象名と Android の権限名を対応付ける。ページが `muon.permissions.request("mic")` を呼ぶと、ホストは `muon.permissions.mic.request` を許可しているか検査する。通知の対象名は `notifications`。権限状態と通知全体の有効状態は、それぞれ `muon.permissions.getState("notifications")` と `muon.notifications.getStatus()` で取得できる。

Pixel 6（API 37）の端末試験92件が通り、release APK と AAB から生成した分割 APK が起動した。通知だけを許可したページからはカメラを要求できず、ダイアログを表示したまま画面を再生成しても古い要求の結果は新しいページに届かなかった。API 31 のエミュレーターでは通知権限の照会・要求がともに `not-required` を返した。

### 段階2　対象付きの権限を外部プラグインから登録する

接続対象を二つ持つテスト用プラグインを用意する。片方を選んで許可を求める操作、待機中に対象が消える操作を実際のページから行う。ビルド時の登録と実行時の呼び出しには既存のカタログと RPC を使う。テスト用プラグインのパッケージと利用アプリの設定を追加するだけで成立するところまで確認する。

- [x] プラグインの組み込み前後で、コアの TypeScript・C++・Java と製品 Manifest テンプレートにプラグイン名や専用分岐を加えず、対象ごとの照会・許可・失効を扱える。
- [x] 未登録の操作や失効した接続 ID を指定すると要求は失敗する。検証モードでは、別の操作だけを許可された呼び出し元が対象を差し替えても許可を得られない。通常モードでもアプリが公開した対象の範囲内で要求できる。

外部プラグインは既存の C ABI とカタログで `muon.permissions.<対象名>.getState/request` を登録する。ページは接続を `{ id, resourceId }` で指定する。組み込み権限と外部の権限を同じモジュールから import した場合も、呼び出しには各操作を許可したプラグインの識別子を使う。

テストアプリに追加したのはプラグインとその登録・試験だけである。Pixel 6 では二つの接続の片方だけを許可し、もう片方を取り外すと、待機中の要求と古い接続 ID の照会がともに `permission_target_gone` で失敗した。通知しか許可していないページから外部プラグインを呼ぶ要求はホストが拒否した。端末試験92件と release APK・分割 APK の起動を確認した。

### 段階3　USB と加速度を組み込み機能から外す

USB と加速度は一機能ずつ削除する。対象は `muon.android.usb.*`、`muon.android.accelerometer.*`、型宣言と仮想モジュール、レンダラーの登録、C++ の関数一覧と許可判定、Java の実装、専用テスト、利用者向け文書である。USB については `MuonUsbDeviceProvider` の公開メソッドと購読型、プロセス間の接続 ID 管理、Manifest の自動生成条件も取り除く。アプリが任意の Android 機能や権限を宣言する経路は、外部プラグインでも利用できる。[公開型](../../../ui/muon.d.ts)・[仮想モジュール](../../../ui/muon-virtual-modules.d.ts)・[ページ API の組み立て](../../../core/android/renderer/bootstrap.ts)

- [x] 通常モードで旧 API が公開されず、検証モードで旧関数を指定したアプリはビルド時に診断される。最小アプリの APK に USB 用 Provider の宣言と実装が入らない。
- [x] 専用テストを整理した後も段階2の外部プラグインと汎用の権限要求を利用できる。

USB と加速度計を個別に削除した。通常モードのページから旧 API が見えず、検証モードで旧関数を許可するとビルドに失敗することを、それぞれ削除前後のテストで確認した。CLI で同じ最小アプリをビルドし、削除前に存在した `MuonUsbDeviceProvider` が削除後の APK の Manifest にも DEX のクラス一覧にも含まれないことを `apkanalyzer` で確認した。外部の接続を使うプラグインと汎用権限を含む Pixel 6 の端末試験89件が通った。

### 段階4　組み込み関数の Java 往復を一つ取り除く

`muon.environments.getProcessId()` を C++ の `getpid()` で実装する。SDK 操作を行う Java 側の処理を用意しなくても、C++ のホストがこの要求に応答できることを先にテストする。ページの呼び出しは既存の RPC ホストを通り、そこで許可を確認して C++ で完了する。端末上でページの返す値とアプリの実際のプロセス ID を比較する。

- [x] 許可したページが正しい PID を取得できる。実行経路を段階4の前後で比較し、WebView の受信・返信を保ったまま PID 取得用の Java 呼び出しと完了通知が一往復消える。

共通 RPC ホストで呼び出しを認可したあと、Android の C++ ホストが `getpid()` の値を返す。Java の SDK 操作を一つも登録せずに実行するホスト試験で PID の一致と余分な引数の拒否を確認した。Pixel 6 でもページの返す値と Android が報告するアプリのプロセス ID が一致した。Java の PID 取得と、整数を JNI で C++ へ返す専用処理を削除した。

### 段階5　RPC の復号と添付データの組み立てを C++ に集約する

Java の WebView リスナーで、WebView が提供する送信元オリジンとメインフレームかどうかを検査する。受理したテキスト・バイナリを C++ へ渡し、受信側で一度だけ復号する。まずテキストの要求・応答を通し、次にバイナリの添付、双方向コールバック、キャンセルを移す。ページの世代、呼び出し権限、関数参照の寿命には共通 RPC ホストとプラグインランタイムの仕組みを使う。tra-ffic と cardio は既存の実行経路を使い、WebView・通知など SDK 操作が必要な呼び出しだけを Android 側に渡す。[共通 RPC テスト](../../../core/common-test/muon_rpc_test.cpp)・[WebView RPC テスト](../../../core/android-test/webview-rpc.test.ts)・[ページの所有権を確認する端末試験](../../../core/android-test/android/app/src/androidTest/java/dev/muon/runtime/MuonNativeRuntimeTest.java)

- [x] 既存の組み込み API とプラグインでテキスト・バイナリ・コールバックが往復する。添付の個数・サイズ・番号・重複を検査し、番号順に到着しない添付も組み立てられる。許可外のオリジン・フレームからの要求は拒否する。
- [x] ページの再読み込み後に古い関数参照や未完了の呼び出しを利用できない。Java 側で同じ引数から JSON と型付き引数を二重に作る処理、添付を組み立てる表、使われなくなった JNI メソッドを削除できた。

Java の WebView リスナーは送信元とメインフレームを照合し、受理したテキストまたはバイナリを JNI に渡す。C++ が JSON を一度読み、プラグインにはカタログに従って型変換した値を渡す。添付はヘッダーを検査してから所定の領域へコピーする。PID のように C++ で完結する呼び出しには SDK 用の引数 JSON を作らない。

ホスト試験で添付の逆順・重複・サイズ・件数、コールバックの結果、キャンセルとページ解放を検証した。未完了の呼び出し番号が重複した場合は要求を失敗させ、後から添付が届いても実行しない。Pixel 6 と 16 KiB ページの x86_64 エミュレーターで、WebView を通る文字列・バイナリ・双方向コールバックとページ再生成を確認した。

### 段階6　残る Java の責務を確認する

| 対象 | 判断の基準 |
| --- | --- |
| 設定、アセット、サービスのソース、実パスのファイル操作 | 設定の解釈、APK アセットの読み取り、POSIX で完結する処理は C/C++ への移行候補とする。通常ファイルの非同期 I/O には現行の Android 用 cardio アダプターがない。移す操作ごとに応答・キャンセル・ページ破棄を検証できる実行手段を選ぶ。[非同期ファイル処理の現行制約](../../../core/android/runtime/src/main/java/dev/muon/runtime/MuonServiceSource.java)・[NDK のアセット API](https://developer.android.com/ndk/reference/group/asset) |
| WebView、システムバー、通知、設定画面 | OS の表示、画面の余白やアニメーション、通知操作、Intent の受け取りは Android 側にまとめる。表示状態のうち Muon が決める値、通知イベントの保存・購読などは、C++ に移すと処理や状態の重複をどれだけ取り除けるかで判断する。[システムバー](../../../core/android/runtime/src/main/java/dev/muon/runtime/MuonAndroidSystemBarsService.java)・[通知の保存](../../../core/android/runtime/src/main/java/dev/muon/runtime/MuonNotificationStore.java) |
| サービス、プロセス情報、HTTP | 前景サービスの通知・期限、OS の終了履歴、インストール済みアプリや WebView の情報は SDK を使う。サービスの接続確立とネイティブの実行を分けて検証する。HTTP をネイティブ実装に替える場合には Android の TLS 信頼設定とホスト別の平文 HTTP 許可を満たすことを条件とする。[サービスの入口](../../../core/android/runtime/src/main/java/dev/muon/runtime/MuonNativeService.java)・[現行の通信処理](../../../core/android/runtime/src/main/java/dev/muon/runtime/MuonServiceHttp.java)・[Android のネットワーク設定](https://developer.android.com/privacy-and-security/security-config) |

- [x] 段階1〜5の実装後に残る Java の担当と JNI をまたぐ理由を記録する。追加で C/C++ に移す場合は操作単位でその前後の呼び出し経路と公開 API の結果を比較する。製品用アプリをビルドする利用者は従来どおり NDK・CMake を追加せずに済む。

### 実装後の Java と JNI

製品ランタイムの Java は25ファイル、5,770行。調査時の28ファイル、6,918行から1,148行減った。Kotlin の製品ソースはない。どちらの集計もテスト、Gradle スクリプト、各アプリのビルド時に生成する Service 派生クラスを除く。WebView の受信を担当する `MuonRpcBridge` は1,076行から519行になった。[変更前のソース](https://github.com/kekyo/muon-ui/tree/f9f4a88f1b88e5fe480cbe688c1d965a6b8ae239/core/android/runtime/src/main/java/dev/muon/runtime)・[実装後のソース](../../../core/android/runtime/src/main/java/dev/muon/runtime)

| 残るクラス | Java が担当する処理と移行の判断 |
| --- | --- |
| `MuonAppActivity`、`MuonWebViewHost`、`MuonWebDeployment`、`MuonAssetRequestHandler`、`MuonWebPermissions` | Activity の生成・終了、WebView の生成、信頼するオリジンの照合、アセットと Service Worker への応答、位置情報要求の継続処理を受け持つ。ページ描画とアクセス判定には WebView が渡す URL・フレーム・リクエストが必要で、応答も Android のオブジェクトで返す。[WebView ホスト](../../../core/android/runtime/src/main/java/dev/muon/runtime/MuonWebViewHost.java) |
| `MuonAppConfig`、`MuonPackagedPlugin`、`MuonRpcBridge`、`MuonAndroidPlatformService` | 起動時にアプリとプラグインの設定を読み、WebView とネイティブホストを接続する。アプリの設定値はホスト生成時に一度渡す。従来は `getConfigValues()` を呼ぶたびに Java で JSON を生成していたが、移行後は C++ が同じ内容を返す。OS・アプリ・WebView の情報取得と画面操作は SDK に残した。環境変数の列挙には既存の `System.getenv()` を使う。[ネイティブの環境情報](../../../core/android/runtime/src/main/cpp/muon_android_environment.h)・[SDK の操作](../../../core/android/runtime/src/main/java/dev/muon/runtime/MuonAndroidPlatformService.java) |
| `MuonAndroidPermissions`、`MuonAndroidSettingsService`、`MuonAndroidSystemBarsService` | 前景 Activity での権限要求、設定画面への Intent、システムバーや IME の余白・アニメーションを扱う。表示設定は画面の再生成時に復元し、SDK に反映する。これを C++ に分けると、画面を更新するたびに Java と状態を同期する必要がある。[システムバーの実装](../../../core/android/runtime/src/main/java/dev/muon/runtime/MuonAndroidSystemBarsService.java) |
| `MuonAndroidFilesystemService`、`MuonServiceSource` | 実ファイルの入出力と監視は、要求の取り消しやページ破棄と一緒に扱う。サービス用のスクリプトは圧縮アセットからも読み取り、8 MiB の上限と UTF-8 を検査して起動元に返す。NDK でもアセットを読めるが、圧縮アセットから直接 FD を得ることはできない。Android 用 cardio には通常ファイルの非同期読み書きを引き受けるアダプターがないため、今回の範囲では既存の非同期処理を維持した。[ファイル操作](../../../core/android/runtime/src/main/java/dev/muon/runtime/MuonAndroidFilesystemService.java)・[サービスのソース](../../../core/android/runtime/src/main/java/dev/muon/runtime/MuonServiceSource.java)・[NDK Asset API](https://developer.android.com/ndk/reference/group/asset) |
| `MuonAndroidNotificationService`、`MuonNotificationRuntime`、`MuonNotificationStore` | OS への投稿・チャネル・タップの受領と、SQLite へのイベント記録を扱う。イベントは Activity 終了後も残り、再起動後に購読・確認できる。保存を移すなら、投稿の世代管理、イベントへの変換、重複配送の防止を一緒に移す必要がある。今回は保存処理を一つの実行キューとトランザクションに保った。[通知ストア](../../../core/android/runtime/src/main/java/dev/muon/runtime/MuonNotificationStore.java) |
| `MuonNativeService`、`MuonServiceControlService`、`MuonServiceBootReceiver`、`MuonServiceClient`、`MuonServiceProcess` | OS からの起動・停止、前景通知、Binder の接続・切断とソケットの FD 引き渡しを担当する。サービスの実行と接続後の RPC はネイティブ側が扱う。Manifest に登録する薄い Service 派生クラスは、サービスを使うアプリに限って生成する。[接続の実装](../../../core/android/runtime/src/main/java/dev/muon/runtime/MuonServiceProcess.java) |
| `MuonServiceExitHistory`、`MuonServicePreferences`、`MuonServiceHttp` | 終了履歴は ActivityManager、自動起動設定は Android サービスのプロセスが扱う。HTTP は接続先ごとの平文通信の許可、TLS の信頼設定、タイムアウトや取り消しを Android 上で適用する。ネイティブの HTTP クライアントへ移すには、アプリやドメインごとの証明書設定を含め、同じ結果になることを確認する必要がある。[HTTP 実装](../../../core/android/runtime/src/main/java/dev/muon/runtime/MuonServiceHttp.java)・[Android のネットワーク設定](https://developer.android.com/privacy-and-security/security-config) |

Java から native メソッドを宣言するクラスは `MuonRpcBridge`、`MuonServiceClient`、`MuonServiceProcess` の三つ。逆方向には C++ が WebView への返信・SDK 操作・サービスの HTTP 処理を Java に依頼する経路がある。外部プラグインの対象付き権限には、この三つのクラスに専用の分岐を加える必要がない。[WebView と JNI](../../../core/android/runtime/src/main/cpp/muon_android_rpc_jni.cpp)・[サービス HTTP と JNI](../../../core/android/runtime/src/main/cpp/muon_android_service_http.cpp)

## 最終確認

- [x] 端末用のテストアプリで権限の照会・要求、ページの再生成、許可外フレームの拒否、ネイティブプラグインの呼び出しを確認する。サービスを使う構成では Activity が起動していない状態からもサービスが動作する。
- [x] ルートの `npm test` で共通 C++ と全ワークスペースのテストを実行する。Android では `npm run test:android --workspace muon-android-tester` で端末試験と release APK・AAB 由来の配布物を確認する。サービスの変更は `npm run test:services --workspace muon-android-tester` でも検証する。[全体テスト](../../../package.json)・[Android のテストコマンド](../../../core/android-test/package.json)
- [x] 各段階の結果をこの計画に記録する。完了の基準は、新しいデバイスの権限処理をコアの編集なしで追加できることと、コアに残す機能の Java・C++ 間の不要な往復および二重の引数変換が解消されたことである。

Pixel 6（arm64、4 KiB ページ）とエミュレーター（x86_64、16 KiB ページ）は、どちらも端末試験89件に合格し、release APK と AAB から生成した分割 APK が起動した。サービスの試験では、画面を持たないプロセスでの起動・停止や再接続を含む端末試験30件と、サービス RPC の試験2件が通った。

Pixel 6 の通知設定を開く試験では、許可の再取得を確認する箇所に旧 API のプロパティ名が残っていた。汎用の権限 API と通知状態の値を個別に確認するように試験を修正した。OS の設定で通知をオフにして再起動すると権限は `denied`、通知は `disabled` になった。オンに戻して同じページに復帰すると `granted` と `enabled` を取得できた。[通知設定の E2E 試験](../../../ui/android-test/settings-e2e.test.ts)

NDK・CMake・C/C++ コンパイラーを使えない環境で、配布用 AAR とビルド済みの外部プラグインを使うアプリを通常の CLI でビルドした。Pixel 6 上の製品用 WebView を Playwright MCP から操作し、検証モードのページから、指定した接続だけが許可されること、もう一方の接続とマイクは拒否状態のままであることを確認した。同じページで OS と一致する PID と、日本語・絵文字を含む設定値も取得できた。

ルートの `npm test` では、Windows 試験用の Node.js が必要なため、既設の `win11vm` と `C:\Program Files\nodejs\node.exe` を指定した。共通 C++ と全ワークスペースを実行し、Windows 32 ビット版の通知を画面上で特定する試験1件で終了コード1となった。失敗時の録画には対象の通知が表示されていた。通知の実装と観測器を変更せず再実行したところ、32ビット版・64ビット版ともに9件すべてが通った。全体コマンドが中断した後に残った Windows のサーバー、サービスホスト、画面からサービスを使う試験も個別に実行し、すべて成功した。[Windows の検証環境](../muon-ui-self-build-advanced-topic.md)・[通知の画面試験](../../../core/cef-test/notifications-windows.test.ts)
