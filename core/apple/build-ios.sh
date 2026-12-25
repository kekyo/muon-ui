#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
output="$PWD/.run/apple/ios"
mkdir -p "$output/renderer" "$output/licenses"
node --test core/apple/ios/renderer.test.mjs
node_modules/.bin/rolldown core/apple/ios/renderer.mts --format iife --file "$output/renderer/bridge.js"
bash core/cef/build_yyjson.sh
node core/common/prepare-sqlite-source.mjs
sqlite=core/common/.deps/sqlite/3550000
node core/common/prepare-quickjs-source.mjs
quick_version=$(node -p 'require("./core/common/quickjs-source.json").version')
quick="core/common/.deps/quickjs/quickjs-$quick_version"
mkdir -p .run/apple/headers
cp "$quick/quickjs.h" .run/apple/headers/
yyjson=core/cef/.deps/src/yyjson-0.12.0/src
cp "$quick/LICENSE" "$output/licenses/QuickJS"
cp "$yyjson/../LICENSE" "$output/licenses/yyjson"
cp deps/tra-ffic/deps/libffi/LICENSE "$output/licenses/libffi"
build_runtime_slice() {
  local sdk="$1" arch="$2"
  local root="$PWD/.run/apple/$sdk"
  local dest="$root/$arch"
  mkdir -p "$dest"
  triple="$arch-apple-ios15.0"
  if [[ $sdk == iphonesimulator ]]; then triple+=-simulator; fi
  compiler=(xcrun --sdk "$sdk" clang++ -target "$triple" -std=c++20 -Wall -Werror -Icore/common/src)
  version=$(xcrun --sdk "$sdk" --show-sdk-version)
  ffi="$root/$sdk-$version/$arch-15.0/libffi"
  if [[ ! -f "$root/ffi/.prepared" ]]; then
    sh deps/tra-ffic/tests/apple/prepare-libffi.sh deps/tra-ffic/deps/libffi "$root/ffi"
  fi
  if [[ ! -f "$ffi/.libs/libffi.a" ]]; then
    gmake -C deps/tra-ffic -f tests/apple/target.mk OUTPUT_ROOT="$root" FFI_SOURCE="$root/ffi" \
      PLATFORM="$sdk" ARCH="$arch" "$ffi/.libs/libffi.a"
  fi
  xcrun --sdk "$sdk" clang -target "$triple" -Ideps/sha2 -c deps/sha2/sha2.c -o "$dest/sha2.o"
  # Embed one private SQLite implementation for all documents and services.
  # The iOS SDK does not provide the desktop proxy lock's host UUID facility.
  xcrun --sdk "$sdk" clang -target "$triple" -std=gnu11 -O2 -fvisibility=hidden \
    -DHAVE_GETHOSTUUID=0 -include core/common/muon_sqlite_config.h -c "$sqlite/sqlite3.c" -o "$dest/sqlite3.o"
  compiler+=(-Isdk/include -Ideps/sha2 -Ideps/cardio/include -Ideps/tra-ffic/include
    -isystem "$ffi/include" -DCARDIO_WITH_CFRUNLOOP=1
    -I"$yyjson" -I"$sqlite" -isystem .run/apple/headers "-DMUON_QUICKJS_VERSION=\"$quick_version\"")
  objects=("$dest/sha2.o" "$dest/sqlite3.o" "$ffi/.libs/libffi.a")
  for file in "$quick"/{quickjs,dtoa,libregexp,libunicode,cutils}.c "$yyjson"/yyjson.c; do
    obj="$dest/$(basename "$file").o"
    xcrun --sdk "$sdk" clang -target "$triple" -std=gnu11 -O2 -fwrapv "-DCONFIG_VERSION=\"$quick_version\"" -c "$file" -o "$obj"
    objects+=("$obj")
  done
  for file in core/common/src/quickjs/muon_quickjs_engine.cpp \
    core/common/src/sqlite/muon_sqlite{,_session}.cpp \
    core/common/src/services/muon_{service_broker,service_controller,service_lifecycle,service_http,service_io,service_files,service_value,service_interface,service_execution_router,native_service_library,native_service_host,quickjs_service_host}.cpp \
    core/apple/ios/*.mm core/common/src/{config/muon_glob,muon_filesystem,muon_sha256,rpc/muon_rpc,rpc/muon_rpc_host}.cpp core/common/src/plugins/*.cpp; do
    flags=()
    if [[ "$file" == *.mm ]]; then flags=(-fobjc-arc); fi
    obj="$dest/$(basename "$file").o"
    "${compiler[@]}" ${flags[@]+"${flags[@]}"} -c "$file" -o "$obj"
    objects+=("$obj")
  done
  xcrun libtool -static -o "$dest/libMuonRuntime.a" "${objects[@]}"
  # Exercise the complete link before running the npm consumer and on the device SDK.
  echo 'extern "C" int muon_main(int,char**); int main(int n,char** a){ return muon_main(n,a); }' > "$dest/main.mm"
  "${compiler[@]}" "$dest/main.mm" "$dest/libMuonRuntime.a" -framework Foundation -framework CoreFoundation \
    -framework CoreGraphics -framework UIKit -framework WebKit -framework UniformTypeIdentifiers -o "$dest/MuonApp"
}
# Device and Simulator use disjoint libffi trees. Keep the two Simulator
# compilations in sequence because they prepare the same source directory.
build_runtime_slice iphoneos arm64 &
device_build=$!
build_runtime_slice iphonesimulator arm64
build_runtime_slice iphonesimulator x86_64
wait "$device_build"
simulator="$PWD/.run/apple/iphonesimulator"
xcrun lipo -create "$simulator"/{arm64,x86_64}/libMuonRuntime.a -output "$simulator/libMuonRuntime.a"
libs=(-library "$PWD/.run/apple/iphoneos/arm64/libMuonRuntime.a" -library "$simulator/libMuonRuntime.a")
rm -rf "$output/MuonRuntime.xcframework"
xcodebuild -create-xcframework "${libs[@]}" -output "$output/MuonRuntime.xcframework"
cp LICENSE* "$output/licenses/"
node --input-type=module - "$output" <<'NODE'
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {writeFileSync,readFileSync,readdirSync} from 'node:fs';
const root=process.argv[2];
const hash=createHash('sha256');
for (const entry of readdirSync(root,{recursive:true,withFileTypes:true}).filter(e=>e.isFile()&&e.name!=="toolchain.json").map(e=>e.parentPath+"/"+e.name).sort())hash.update(readFileSync(entry));
writeFileSync(root+"/toolchain.json",JSON.stringify({xcode:execFileSync("xcodebuild",["-version"],{encoding:"utf8"}),minimum:"15.0",sha256:hash.digest("hex")}));
NODE
