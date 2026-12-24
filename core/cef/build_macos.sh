#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"
source ./cef_version.sh
core="$PWD"
target="${1:-}"
case "$target" in
  macos-arm64)
    arch=arm64
    cef_arch=macosarm64
    size=120340540
    sha1=8d5858d9a6daffb7bcbe7586271f1c2b08cb3976
    sha256=02d8e0d53efe11bae97c101193cffcb5b6f899d1015908609db381ff6f96633a
    ;;
  macos-amd64)
    arch=x86_64
    cef_arch=macosx64
    size=125748439
    sha1=9c54222cf1352060e518b9ed212faf4acd7d85ae
    sha256=6a89b8bf3af71e3a0deda242b2b76968d786aca9a64d5ba49896cfea20882eb5
    ;;
  *)
    echo "Usage: build_macos.sh macos-arm64|macos-amd64 [prepare]" >&2
    exit 2
    ;;
esac

if [[ "${2:-}" != prepare && ("$(uname -s)" != Darwin || "$(uname -m)" != "$arch") ]]; then
  echo "Building $target requires a native $arch macOS host with Xcode." >&2
  exit 2
fi

# The bootstrap runs before the macOS application packager is available.
package="cef_binary_${CEF_VERSION}_${cef_arch}_minimal.tar.bz2"
url="https://cef-builds.spotifycdn.com/${package//+/%2B}"
cache="${MUON_CEF_CACHE_DIR:-$core/.cef}"
root="$cache/${package%.tar.bz2}"
mkdir -p "$cache"
if [[ ! -f "$cache/$package" ]]; then
  curl -fSL --retry 3 "$url" -o "$cache/$package.part"
  mv "$cache/$package.part" "$cache/$package"
fi
printf '%s  %s\n' "$sha256" "$cache/$package" | shasum -a 256 -c -
if [[ ! -f "$root/.verified-$sha256" ]]; then
  tar -xjf "$cache/$package" -C "$cache"
  test -f "$root/Release/Chromium Embedded Framework.framework/Chromium Embedded Framework"
  touch "$root/.verified-$sha256"
fi
if [[ "${2:-}" == prepare ]]; then
  exit 0
fi

if ! command -v sha256sum >/dev/null; then
  sha256sum() { shasum -a 256 "$@"; }
  export -f sha256sum
fi
for dependency in yyjson llhttp wslay miniz; do
  bash "./build_$dependency.sh"
done
node ../common/prepare-quickjs-source.mjs
build="$core/.build/dist/$target/release"
dist="$core/dist-$target"
traffic="$core/../../deps/tra-ffic"
export MACOSX_DEPLOYMENT_TARGET=12.0
gmake -C "$traffic" BUILD_DIR="$build/tra-ffic" test-macos
revision="$(git -C "$traffic/deps/libffi" rev-parse --short=12 HEAD)"
sdk="$(xcrun --sdk macosx --show-sdk-version)"
ffi="$build/tra-ffic/apple/$revision/macosx-$sdk/$arch-$MACOSX_DEPLOYMENT_TARGET/libffi"
cmake -S . -B "$build" -G Ninja \
  -DCMAKE_BUILD_TYPE=Release -DPROJECT_ARCH="$arch" \
  -DCMAKE_OSX_SYSROOT="$(xcrun --sdk macosx --show-sdk-path)" \
  -DCMAKE_OSX_DEPLOYMENT_TARGET="$MACOSX_DEPLOYMENT_TARGET" \
  -DLIBFFI_ROOT="$ffi" -DCEF_ROOT="$root" \
  -DMUON_TARGET_NAME="$target" -DMUON_CEF_TARGET_NAME="$cef_arch" \
  -DMUON_CEF_VERSION="$CEF_VERSION" -DMUON_CEF_PACKAGE="$package" \
  -DMUON_CEF_PACKAGE_URL="$url" -DMUON_CEF_SIZE="$size" \
  -DMUON_CEF_SHA1="$sha1" -DMUON_CEF_SHA256="$sha256" \
  -DMUON_RUNTIME_DIR="$dist" -DMUON_RUNTIME_INCLUDE_APP_FILES=OFF \
  -DMUON_CONFIG_COPY_MODE=none -DMUON_BUILD_TESTS=OFF
cmake --build "$build" --target muon-core muon_service_host muon_macos_services_test muon_service_client_test muon_server_socket_test muon_macos_paths_test muon_builtin_fs_posix_test
ctest --test-dir "$build" --output-on-failure
cp "$build/generated/cef-reference.json" "$dist/"
cp "$build/cardio/libcardio.dylib" "$dist/"
cp "$dist/muon-core" "$dist/muon-helper"
