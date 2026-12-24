#!/usr/bin/env bash
# Compile and exercise the same plugin, callback and RPC drivers for each SDK.
set -euo pipefail
cd "$(dirname "$0")/../.."
sdk=${1:?linux, macosx, iphoneos, or iphonesimulator}
arch=$(uname -m)
out="$PWD/.run/apple/$sdk"
mkdir -p "$out"
common=core/common/src
test=core/common-test
includes=(-Isdk/include -I"$common" -Ideps/sha2 -Ideps/cardio/include -Ideps/tra-ffic/include)
if [[ "$sdk" == linux ]]; then
  cc=(cc)
  cxx=(c++)
  libs=(-lffi -ldl -pthread)
else
  case "$sdk" in
    macosx) target="$arch-apple-macos12.0"; min=12.0 ;;
    iphoneos) arch=arm64; target=arm64-apple-ios15.0; min=15.0 ;;
    iphonesimulator) target="$arch-apple-ios15.0-simulator"; min=15.0 ;;
    *) exit 2 ;;
  esac
  cc=(xcrun --sdk "$sdk" clang -target "$target")
  cxx=(xcrun --sdk "$sdk" clang++ -target "$target")
  ffi="$out/ffi"
  version=$(xcrun --sdk "$sdk" --show-sdk-version)
  build="$out/$sdk-$version/$arch-$min/libffi"
  if [[ ! -f "$ffi/.prepared" ]]; then
    sh deps/tra-ffic/tests/apple/prepare-libffi.sh deps/tra-ffic/deps/libffi "$ffi"
  fi
  gmake -C deps/tra-ffic -f tests/apple/target.mk OUTPUT_ROOT="$out" FFI_SOURCE="$ffi" \
    PLATFORM="$sdk" ARCH="$arch" MACOSX_DEPLOYMENT_TARGET="$min" "$build/.libs/libffi.a"
  includes+=(-isystem "$build/include" -DCARDIO_WITH_CFRUNLOOP=1)
  libs=("$build/.libs/libffi.a" -framework CoreFoundation)
fi
"${cc[@]}" -c deps/sha2/sha2.c -Ideps/sha2 -o "$out/sha2.o"
compile() {
  "${cxx[@]}" -std=c++20 -Wall -Wextra "${includes[@]}" -DMUON_LINKED_TEST_PLUGIN \
    '-DMUON_TEST_PLUGIN_DIRECTORY=""' "$@"
}
objects=("$out/sha2.o")
for name in rpc rpc_portable traffic_bridge plugin_runtime_core; do
  compile -Dmain=run_"$name" -c "$test/muon_${name}_test.cpp" -o "$out/$name.o"
  objects+=("$out/$name.o")
done
compile core/apple/driver.cpp "$test/plugins/muon_test_plugin_alpha.cpp" \
  "$common"/{muon_sha256,muon_filesystem,config/muon_glob}.cpp \
  "$common"/rpc/{muon_rpc,muon_rpc_host}.cpp "$common"/plugins/*.cpp \
  "${objects[@]}" "${libs[@]}" -o "$out/driver"
case "$sdk" in
  iphoneos) echo "iOS device executable linked (not executed)" ;;
  iphonesimulator)
    codesign --force --sign - "$out/driver"
    if [[ ${2:-} != --link-only ]]; then
      xcrun simctl spawn "${MUON_SIMULATOR:?}" "$out/driver"
    fi ;;
  *) "$out/driver" ;;
esac
