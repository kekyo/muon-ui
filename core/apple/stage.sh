#!/usr/bin/env bash
# Ship only the native payload. CEF is verified and downloaded by the consumer.
set -euo pipefail
cd "$(dirname "$0")/../.."
target="${1:?target}"
stage="$PWD/.run/apple/stage-$target"
mkdir -p "$stage"
case "$target" in
  ios)
    test -s .run/apple/ios/MuonRuntime.xcframework/Info.plist
    cp -R .run/apple/ios "$stage/"
    mkdir -p "$stage/native/macos-arm64"
    cp core/common-test/.build/macosx/muon-quickjs-compiler "$stage/native/macos-arm64/"
    ;;
  macos-arm64|macos-amd64)
    dist="core/cef/dist-$target"
    mkdir -p "$stage/runtime/$target" "$stage/native/$target"
    cp "$dist/cef-reference.json" "$stage/native/$target/"
    cp "$dist"/{muon-core,muon-helper,libcardio.dylib} "$stage/runtime/$target/"
    cp "$dist/muon-service-host" "$stage/runtime/$target/"
    cp core/common-test/.build/macosx/muon-quickjs-compiler "$stage/native/$target/"
    chmod +x "$stage/runtime/$target"/muon-*
    ;;
  *) exit 2 ;;
esac
sdk=macosx
if [[ "$target" == ios ]]; then sdk=iphonesimulator; fi
node core/apple/payload.mjs save "$stage" .run/apple "$target" "$(xcrun --sdk "$sdk" --show-sdk-version)"
