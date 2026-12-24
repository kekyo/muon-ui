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
  "${compiler[@]}" -fobjc-arc -c core/apple/ios/runtime.mm -o "$dest/runtime.o"
  "${compiler[@]}" -c core/common/src/config/muon_glob.cpp -o "$dest/glob.o"
  xcrun libtool -static -o "$dest/libMuonRuntime.a" "$dest/runtime.o" "$dest/glob.o"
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
