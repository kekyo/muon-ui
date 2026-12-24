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
    ;;
  macos-arm64|macos-amd64)
    dist="core/cef/dist-$target"
    mkdir -p "$stage/runtime/$target" "$stage/native/$target"
    cp "$dist/cef-reference.json" "$stage/native/$target/"
    cp "$dist"/{muon-core,muon-helper,libcardio.dylib} "$stage/runtime/$target/"
    chmod +x "$stage/runtime/$target"/muon-*
    ;;
  *) exit 2 ;;
esac
mkdir -p "$stage/revisions"
git rev-parse HEAD > "$stage/revisions/$target"
COPYFILE_DISABLE=1 tar -C "$stage" -czf ".run/apple/$target.tgz" .
