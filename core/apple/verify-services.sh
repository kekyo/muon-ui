#!/usr/bin/env bash
# Use a native compiler for bytecode even when testing in CoreSimulator.
set -euo pipefail
cd "$(dirname "$0")/../common-test"
sdk=${1:?linux, macosx, or iphonesimulator}
make_tool=make
host=.build/host
out=".build/$sdk"
args=()
if [[ "$sdk" != linux ]]; then
  make_tool=gmake
  host=.build/macosx
  if [[ "$sdk" == iphonesimulator ]]; then
    target="$(uname -m)-apple-ios15.0-simulator"
    args=("CC=xcrun --sdk $sdk clang -target $target" "CXX=xcrun --sdk $sdk clang++ -target $target")
  fi
fi
bash ../cef/build_yyjson.sh
node ../common/prepare-quickjs-source.mjs
version=$(node -p 'require("../common/quickjs-source.json").version')
mkdir -p "$out/headers"
cp "../common/.deps/quickjs/quickjs-$version/quickjs.h" "$out/headers/"
export QUICKJS_INCLUDE_DIR="$out/headers"
"$make_tool" -j3 OUT="$host" "$host/muon-quickjs-compiler"
if [[ ${2:-} == --compiler-only ]]; then exit 0; fi
mkdir -p "$out"
# These two inputs are intentionally produced by the host tool.
"$host/muon-quickjs-compiler" fixture.mjs muon:fixture < quickjs-bytecode.mjs > "$out/quickjs-bytecode.qbc"
printf '\n\nthrow new Error("startup failed");\n' | "$host/muon-quickjs-compiler" error.mjs > "$out/quickjs-error.qbc"
drivers=(native-service-calls quickjs-service quickjs-service-sdk)
# The SQLite driver forks a second writer. The Simulator exercises separate
# in-process connections in the WKWebView consumer instead.
if [[ "$sdk" != iphonesimulator ]]; then drivers+=(sqlite); fi
"$make_tool" -j3 OUT="$out" ${args[@]+"${args[@]}"} -o "$out/quickjs-bytecode.qbc" -o "$out/quickjs-error.qbc" \
  "${drivers[@]/#/$out/}"
for driver in "${drivers[@]}"; do
  if [[ "$sdk" == iphonesimulator ]]; then
    codesign --force --sign - "$out/$driver"
    xcrun simctl spawn "${MUON_SIMULATOR:?}" "$PWD/$out/$driver"
  else
    "$out/$driver"
  fi
done
