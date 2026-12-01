# Android のファイル操作とサービス用アセットの C++ 移行

## 目的と範囲

ページから呼ぶ `muon.fs` のファイル操作と監視、QuickJS サービスの起動スクリプトの読み込みを Android NDK の C++ に移す。plan24 で WebView からの要求を C++ で復号できるようになった。今回はファイルの内容を C++ 内で扱い、Java と C++ を結ぶ JNI での変換とコピーを減らす。公開 API の権限判定、戻り値、キャンセル、ページやサービスが終了したときの動作を保つ。[plan24 の実装結果](plan24.md)・[ファイル API の仕様](../muon-built-in-plugin-reference.md)

調査時点は `develop` の `e11db50d`。WebView に配信するアセットと、サービスから外部へ送る HTTP リクエストには次の分担を採用する。

| 対象 | 現行の経路と判断 |
| --- | --- |
| QuickJS の起動スクリプト | APK 内の UTF-8 を Java の文字列に変換し、JNI で UTF-8 に戻して C++ の QuickJS に渡している。NDK で読み、QuickJS にバイト列と長さを渡す。[起動処理](../../../core/android/runtime/src/main/cpp/muon_android_services_jni.cpp) |
| ページ用のファイル操作 | `MuonAndroidFilesystemService` は監視を含む22操作、1,003行の Java 実装である。認可済みの要求を C++ から Java に渡し、読み取り結果を C++ に返している。実パスの操作と結果の生成を C++ に移す。[移行前の実装](https://github.com/kekyo/muon-ui/blob/e11db50d2bd1c75b85161797fdbd643e8091de8f/core/android/runtime/src/main/java/dev/muon/runtime/MuonAndroidFilesystemService.java) |
| HTML、画像、Service Worker 用のアセット | リクエストの許可を Java で確認し、AndroidX の `WebViewAssetLoader` が開いたストリームを `WebResourceResponse` で WebView に返す。本文は JNI を通らない。C++ を介すと本文かストリームの読み出しを再び Java に渡すことになるため、AndroidX による配信を維持する。[配信処理](../../../core/android/runtime/src/main/java/dev/muon/runtime/MuonAssetRequestHandler.java)・[AndroidX WebViewAssetLoader](https://developer.android.com/reference/androidx/webkit/WebViewAssetLoader) |
| サービスの外向き HTTP | 許可するオリジン、リダイレクト先の再認可、オリジンが変わるときの認証ヘッダーの除去、期限と本文上限は共通 C++ が管理する。接続先ごとの平文通信の許可確認、TLS、1回の送受信と切断は Android に任せる。WebView の `fetch` は別経路である。[共通の HTTP 処理](../../../core/common/src/services/muon_service_http.cpp)・[Android の送受信](../../../core/android/runtime/src/main/java/dev/muon/runtime/MuonServiceHttp.java) |

HTTP の送受信を libcurl などに移せば、要求・応答の本文を JNI でコピーする処理を取り除ける。ただし Android のアプリには、ドメイン別の信頼 CA、デバッグ専用の CA、証明書ピンニング、平文通信の例外がある。端末の CA 一覧を読み込むだけではこれらの設定を再現できない。コピーが実測で問題になり、候補の実装でこれらの設定とキャンセル・タイムアウトの動作を Pixel で確認できる場合に、通信処理の移行を再検討する。[現在の JNI アダプター](../../../core/android/runtime/src/main/cpp/muon_android_service_http.cpp)・[Android のネットワークセキュリティ設定](https://developer.android.com/privacy-and-security/security-config)・[libcurl の証明書検証](https://curl.se/docs/sslcerts.html)

## 実装段階と完了条件

各段階で公開 API またはサービス起動を通す試験を先に用意し、変更前後の結果を比較する。C++ ホストだけで完結することや、変更がない間の呼び出し回数は、画面から見える結果に加えて試験用ホストで確認する。段階ごとに動作する APK を作り、Pixel 6 で検証する。

### 段階1　QuickJS の起動スクリプトを APK から直接読む

サービスプロセスの初期化時に Android の `AssetManager` を一度受け取り、`AAssetManager_fromJava()` で NDK から利用する。読み込みが終わるまで元の Java オブジェクトの参照を保持する。各要求が `AAssetManager_open()` でアセットを開き、`AAsset_read()` で分割して読み、成功・失敗のどちらでも閉じる。この方法なら圧縮アセットも扱え、APK 内のファイルを非圧縮に指定する必要がない。[NDK Asset API](https://developer.android.com/ndk/reference/group/asset)

既存のサービス I/O ワーカーで読み、完了をサービスの起動を管理する Looper に戻す。現在の起動期限は10秒で、OS がサービスを起動する時間も含む。読み込みの開始時に期限を取り直さず、同じ起動要求がまだ有効かを確認してから、残り時間とソースを QuickJS に渡す。[サービスの期限と世代管理](../../../core/android/runtime/src/main/java/dev/muon/runtime/MuonServiceProcess.java)・[既存のワーカーへの投入](../../../core/android/runtime/src/main/cpp/muon_android_services_jni.cpp)

- [x] Pixel 6 で圧縮したスクリプトを含む APK を起動し、サービスから応答を受け取れる。読み込み試験では8 MiB ちょうどを受理し、超過、不正 UTF-8、存在しないアセットをエラーとして返す。日本語と埋め込み NUL は、読み込みから QuickJS へ渡すまで長さを保つ。[移行前の読み込み試験](https://github.com/kekyo/muon-ui/blob/e11db50d2bd1c75b85161797fdbd643e8091de8f/core/android-test/service-driver/src/androidTest/java/dev/muon/runtime/MuonServiceSourceTest.java)
- [x] 読み込み中の停止・再起動、または期限切れの後に古い要求が完了しても、その世代のサービスを起動しない。ソース本文を `jstring` で渡す経路と、役割を終えた `MuonServiceSource` を取り除く。

### 段階2　ページのバイナリ読み書きを C++ で完結させる

最初に `muon.fs.readFile` と `writeFile` を一組で移す。WebView ホストの生成時にアプリのファイルディレクトリ `filesDir` を一度受け取る。相対パスはそこから解決し、絶対パスは Android が当該アプリに許す範囲で扱う。`content://` の URI と NUL を含むパスは拒否する。共通 RPC ホストがページの呼び出し権限を確認した後、C++ が復号済みの引数と添付を使ってファイルを操作する。WebView の受信・返信には従来のリスナーを使う。[WebView と C++ の呼び出し経路](../../../core/android/runtime/src/main/cpp/muon_android_rpc_jni.cpp)

Android 版 cardio は Looper とファイルディスクリプター（FD）の待機に対応するが、通常ファイルの非同期 I/O に Linux の `io_uring` は使えない。ページ側は現在の同時実行数2のワーカーを使い、C++ の読み書きをそこで実行する。サービスプロセスで使っている仕事の渡し方を利用し、完了を cardio で要求元の Looper に戻す。ページとサービスは別プロセスでも動くので、各ホストが自身の仕事とその寿命を管理する。[cardio の Android 制約](https://github.com/kekyo/cardio/blob/051e13cbc08f1d0816ac6c6b25e5472048c0f4d4/include/cardio.h#L132)・[Android の Looper との連携](https://github.com/kekyo/cardio/blob/051e13cbc08f1d0816ac6c6b25e5472048c0f4d4/docs/en/android-looper.md)

ワーカーに渡す要求が引数と添付のメモリを所有し、投入に失敗した場合も解放する。開始前に取り消された要求は実行せず、開始後は分割読み書きの合間にキャンセルを確認する。FD を閉じた後、要求元のページの世代と呼び出し ID がまだ有効な場合にだけ完了を返す。キャンセル時には書き込み済みのバイトが残ることがある。

- [x] Pixel 6 のページで相対・絶対パスへの読み書きができ、大きなバイナリと位置指定の結果がバイト単位で一致する。位置指定なしの書き込みはファイルを切り詰め、指定ありの場合は該当範囲だけを書き換える。読み取りは1回64 MiB の上限、長さゼロ、末尾以降の位置での現行動作を保つ。[ファイル操作の端末試験](../../../core/android-test/android/app/src/androidTest/java/dev/muon/runtime/MuonActivityTest.java)
- [x] ファイル本文を Java の配列に変換せず、C++ で読み取り結果の返信または書き込みの完了まで進める。実行待ちと実行中のキャンセル、ページの再生成を試し、破棄したページへの返信、FD や添付の解放漏れがないことを確認する。

### 段階3　残りの通常ファイル操作を移す

段階2の実行経路に次の順で操作を加える。各まとまりで公開 API の端末試験を通し、次に進む。サービス自身のファイル API はすでに共通 C++ で実装されており、専用のデータ領域と読み書きの上限を持つ。デスクトップにも GIO や IOCP を使う処理がある。共有できるのは、読み取り範囲の計算など各 API の動作が一致する部分である。[サービス用ファイル操作](../../../core/common/src/services/muon_service_files.cpp)・[デスクトップの実装](../../../core/cef/src/plugins/builtin/muon_builtin_fs.cpp)

- [x] テキストの読み書き、バイナリ・テキストの追記、長さ変更を移す。テキスト読み取りでは64 MiB の上限と厳密な UTF-8 検査を保ち、埋め込み NUL を拒否する。段階1のスクリプト読み込みとは NUL の扱いが異なる。
- [x] `stat`、`lstat`、`exists`、`access`、`readdir` を移す。リンクをたどる操作とリンク自身を扱う操作、ディレクトリの列挙順、属性を含む戻り値を端末試験で照合する。
- [x] 作成・削除、改名・コピー、`realpath`、リンクの作成・読み取りを移す。再帰削除でリンク先を消さないこと、コピーの上書き指定、空でないディレクトリの削除エラーを確認する。Java 側に残るファイル操作は段階4で扱う監視だけとなる。

### 段階4　ファイル監視をイベント駆動にする

現在の `muon.fs.watch` はページから100ミリ秒ごとに RPC で対象の状態を取得し、ディレクトリなら直下の項目を列挙して前回との差分を通知している。移行後は Android の `inotify` が変更を知らせる FD を cardio で待ち、既存のページ向けコールバックで通知する。調査では NDK r29 を使い、両 ABI（`arm64-v8a`、`x86_64`）の API 24 向けに `inotify` と `cardio::from_fd` を組み合わせたコードの構文を確認した。端末での通知動作と性能はこの段階で検証する。[移行前の監視ループ](https://github.com/kekyo/muon-ui/blob/e11db50d2bd1c75b85161797fdbd643e8091de8f/core/android/renderer/android-api.ts#L923)・[inotify のイベントと制約](https://man7.org/linux/man-pages/man7/inotify.7.html)

監視はパスに対して依頼されるが、`inotify` はその時点のファイルを監視する。監視登録から初期状態の取得までに起きた変更、同じ名前へのファイルの置換、対象の消失を扱う。イベントキューがあふれた場合は対象を再走査し、最後に確認できた状態との差を通知する。監視を続けられないときはエラーを通知して閉じる。

- [x] Pixel 6 でファイル自身とディレクトリ直下の作成・変更・削除・置換を確認する。作成・削除は `rename`、内容・属性の変更は `change`、対象自身の通知では `filename` が `null` となる。キューあふれからの復旧も試験する。[監視の公開仕様](../muon-built-in-plugin-reference.md)
- [x] WebView ごとの上限16件を保つ。開始前の abort、開始後の abort、リスナー内からの `close()`、複数回の `close()`、ページ破棄で監視と FD を解放する。リスナーが例外を投げた場合の動作も保つ。
- [x] 監視登録の完了後、何も変更しない区間で状態取得の RPC が0件であることを計測する。続けてファイルを変更し、監視が有効で通知が届くことを同じ試験で確認する。旧タイマー、スナップショット要求、残っていた Java のファイル実装を削除する。

## 最終確認

- [x] Pixel 6 で `npm run test:android:pixel6 --workspace muon-android-tester` と `npm run test:services --workspace muon-android-tester` を実行し、WebView の公開 API、QuickJS サービス、release APK と AAB 由来の分割 APK を確認する。ルートの `npm test` で共通 C++ と全ワークスペースも検証する。[端末用のテストコマンド](../../../core/android-test/package.json)・[全体テスト](../../../package.json)
- [x] スクリプト本文の `jstring` 変換、ページ用ファイル処理に渡す本文の JNI コピー、アイドル時の監視 RPC が取り除かれたことを記録する。時間やメモリの改善量は、移行前後で同じ条件の測定値が得られた項目について記載する。

## 実装・検証記録

| 対象 | 実装と確認結果 |
| --- | --- |
| QuickJS の起動 | サービスの I/O ワーカーが APK からソースを読み、そのバイト列と長さを QuickJS に渡す。Pixel 6 で圧縮アセット、日本語と埋め込み NUL、8 MiB の境界、不正 UTF-8、アセットの欠落を確認した。起動期限を過ぎた後と停止後に読み込みを完了させ、再取得した世代だけが起動することも確かめた。[読み込み処理](../../../core/android/runtime/src/main/cpp/muon_android_service_source.cpp)・[サービスの端末試験](../../../core/android-test/service-driver/src/androidTest/java/dev/muon/runtime/MuonServiceSourceTest.java) |
| ページのファイル操作 | ホストの生成時にアプリのファイルディレクトリを受け取り、共通 RPC ホストが認可した要求を既存の2ワーカーで実行する。Java がワーカーに渡す値はネイティブの仕事を指すハンドルのみ。Pixel 6 で 2 MiB + 7 バイトの全件比較、範囲指定、切り詰め、リンクとディレクトリ操作を確認した。ワーカー2個を書き込み中にしてキャンセルとページ再生成を行い、実行中の書き込みが途中で止まり、待機中の書き込みがファイルを作らないことを確かめた。[C++ のファイル操作](../../../core/android/runtime/src/main/cpp/muon_android_files.cpp)・[端末試験](../../../core/android-test/android/app/src/androidTest/java/dev/muon/runtime/MuonFilesystemTest.java) |
| ページの監視 | ページは監視枠を予約してから、ワーカーに初回走査を依頼する。ワーカーが両方とも使用中でも、abort で予約を解除できることを Pixel 6 で確認した。登録後は次の通知を待つ RPC を1件保留し、C++ は inotify の FD を cardio で待つ。Pixel 6 でファイルと親ディレクトリを同時に監視し、登録後の600ミリ秒間に追加の監視 RPC が0件であることと、その直後の変更が届くことを同じ試験で確認した。監視対象の置換と再作成、キューあふれで失われた項目の再走査、16件の上限、監視の解除とページ再生成時の FD 解放も確認した。[監視の実装](../../../core/android/runtime/src/main/cpp/muon_android_file_watch.cpp)・[端末試験](../../../core/android-test/android/app/src/androidTest/java/dev/muon/runtime/MuonFilesystemWatchTest.java) |

WebView とページの間では従来のメッセージリスナーで要求と結果を受け渡す。ファイル本文を Android SDK のハンドラーへ渡すための JNI コピー、サービススクリプト本文の `jstring` 変換、監視用の100ミリ秒タイマーを削除した。HTTP の送受信と WebView 用アセットの配信は引き続き Android の実装を使う。

既存のリンクが UTF-8 で表せない名前を指している場合は、`readlink` と `realpath` がページへエラーを返す。Linux のホスト試験で両方を確認した。同じファイルをコピー元とコピー先に指定した場合は、内容を保ってエラーを返す。再帰削除はディレクトリを FD でたどり、途中でシンボリックリンクが見つかればリンク自身を削除する。ルートディレクトリ、末尾が `.` や `..` のパスを直接削除する要求は、ディレクトリの中身を消す前にエラーを返す。

段階3の3コミットからそれぞれソースを取り出し、ネイティブ試験をビルドして実行した。最終版のファイル操作と inotify のホスト試験は、AddressSanitizer のリーク検出と UndefinedBehaviorSanitizer を有効にしても通った。

2026年12月1日、Pixel 6（Android 17）で端末試験97件が成功した。release APK と AAB から生成した分割 APK の両方で起動を確認した。サービス試験は端末上の2組（19件と11件）と E2E の2件がすべて成功した。共通 C++、各ワークスペース、Linux と Windows の統合試験を含むルートの `npm test` も終了コード0で完了した。
