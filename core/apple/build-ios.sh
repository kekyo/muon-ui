#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
output="$PWD/.run/apple/ios"
mkdir -p "$output/renderer" "$output/licenses"
node --test core/apple/ios/renderer.test.mjs
node_modules/.bin/rolldown core/apple/ios/renderer.mts --format iife --file "$output/renderer/bridge.js"
libs=()
for sdk in iphoneos iphonesimulator; do
  dest="$PWD/.run/apple/$sdk"
  mkdir -p "$dest"
  triple=arm64-apple-ios15.0
  if [[ $sdk == iphonesimulator ]]; then triple+=-simulator; fi
  compiler=(xcrun --sdk "$sdk" clang++ -target "$triple" -std=c++20 -Wall -Werror -Icore/common/src)
  version=$(xcrun --sdk "$sdk" --show-sdk-version)
  ffi="$dest/$sdk-$version/arm64-15.0/libffi"
  if [[ ! -f "$ffi/.libs/libffi.a" ]]; then bash core/apple/verify-runtime.sh "$sdk"; fi
  compiler+=(-Isdk/include -Ideps/sha2 -Ideps/cardio/include -Ideps/tra-ffic/include
    -isystem "$ffi/include" -DCARDIO_WITH_CFRUNLOOP=1)
  objects=("$dest/sha2.o" "$ffi/.libs/libffi.a")
  for file in core/apple/ios/*.mm core/common/src/{config/muon_glob,muon_filesystem,muon_sha256,rpc/muon_rpc,rpc/muon_rpc_host}.cpp core/common/src/plugins/*.cpp; do
    flags=()
    if [[ "$file" == *.mm ]]; then flags=(-fobjc-arc); fi
    obj="$dest/$(basename "$file").o"
    "${compiler[@]}" ${flags[@]+"${flags[@]}"} -c "$file" -o "$obj"
    objects+=("$obj")
  done
  xcrun libtool -static -o "$dest/libMuonRuntime.a" "${objects[@]}"
  libs+=(-library "$dest/libMuonRuntime.a")
done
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
