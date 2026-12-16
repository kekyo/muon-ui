#!/usr/bin/env bash
set -euo pipefail
umask 022

# Exercise the real, statically linked helper with an isolated filesystem and a
# tiny offline CEF distribution. Never install a setuid binary on the host.
cd "$(dirname "$0")"
if [[ "$EUID" != 0 ]]; then
  if command -v podman >/dev/null && podman unshare true 2>/dev/null; then
    exec podman unshare bash ./test_system_runtime.sh "$@"
  elif unshare --map-root-user true 2>/dev/null; then
    exec unshare --map-root-user bash ./test_system_runtime.sh "$@"
  fi
  echo "System runtime tests require unprivileged user namespaces or rootless Podman." >&2
  exit 77
fi
if [[ "$(awk 'NR==1 {print $2}' /proc/self/uid_map)" == 0 ]]; then
  echo "Run the system runtime tests as an unprivileged user." >&2
  exit 1
fi

out=${1:?Specify the built native output directory}
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
root="$work/root"
source_dir=/usr/lib/sample-app/dist-muon/linux-amd64
helper="$source_dir/muon-runtime-helper"
target="$root/var/lib/muon/apps/sample-app/linux-amd64"
runtime="$target/runtime"
cache="$root/var/cache/muon/cef"
mkdir -p "$root$source_dir" "$root/proc/self" "$work/cef/Release"
ln -s "$helper" "$root/proc/self/exe"
echo app >"$root$source_dir/muon-core"
chmod 755 "$root$source_dir/muon-core"
mkdir "$root$source_dir/assets"
echo data >"$root$source_dir/assets/data"
echo other >"$root$source_dir/assets/chrome-sandbox"
chmod 755 "$root$source_dir/assets/chrome-sandbox"
echo sandbox >"$work/cef/Release/chrome-sandbox"
chmod 755 "$work/cef/Release/chrome-sandbox"
tar -C "$work" -cjf "$root/fixture.tar.bz2" cef
cat >"$work/muon_runtime_info_generated.h" <<EOF
#define kMuonRuntimeInfo unused_fallback
#include "muon_runtime_info_fallback.h"
#undef kMuonRuntimeInfo
#undef MUON_RUNTIME_INFO_AVAILABLE
#define MUON_RUNTIME_INFO_AVAILABLE 1
static const MuonRuntimeInfo kMuonRuntimeInfo = {
    .name = "muon-core", .target = "linux-amd64", .cef_target = "linux64",
    .cef_reference_version = "1.0", .cef_reference_distribution = "minimal",
    .cef_reference_artifact = {"fixture.tar.bz2", "/fixture.tar.bz2",
        "$(sha1sum "$root/fixture.tar.bz2" | cut -d' ' -f1)",
        $(stat -c %s "$root/fixture.tar.bz2")}};
EOF

gcc -std=c99 -Wall -Wextra -Werror -pedantic -D_FILE_OFFSET_BITS=64 -static \
  -I"$work" -I./src -I../deps/sha2 -I./.deps/src/yyjson-0.12.0/src \
  src/muon_runtime_helper.c src/prepare.c test/system_runtime_faults.c \
  -Wl,--wrap=fchmod,--wrap=muon_sha256_file_hex,--wrap=muon_write_text_file \
  -Wl,--wrap=renameat2,--wrap=muon_remove_recursive \
  "$out/libmuon-builder.a" \
  .deps/build/libarchive-linux64/libarchive/libarchive.a \
  .deps/build/bzip2-linux64/libbz2.a .deps/build/zlib-linux64/install/lib/libz.a \
  -pthread -o "$root$helper"
chmod 4755 "$root$helper"

# With subordinate IDs the caller has a distinct real UID, as in a deb.
caller=()
if [[ $(wc -l </proc/self/uid_map) -gt 1 ]]; then
  caller=(--userspec=1:1)
fi
prepare_runtime() { chroot "${caller[@]}" "$root" "$helper"; }
expect_refusal() {
  if prepare_runtime >"$work/refusal.log" 2>&1; then
    echo "Unexpected success: $1" >&2
    exit 1
  fi
  grep -q "cannot safely prepare" "$work/refusal.log" || {
    cat "$work/refusal.log" >&2
    exit 1
  }
}
expect_mode() {
  local actual
  actual=$(stat -c %a "$1")
  if [[ "$actual" != "$2" ]]; then
    echo "$1: expected mode $2, got $actual" >&2
    exit 1
  fi
}

touch "$root/fail-permissions"
(umask 000; expect_refusal "initial permissions failure")
[[ ! -e "$runtime" ]]
rm "$root/fail-permissions"
(umask 000; prepare_runtime)
expect_mode "$runtime/chrome-sandbox" 4755
expect_mode "$runtime/muon-core" 755
expect_mode "$runtime/assets/chrome-sandbox" 755
expect_mode "$runtime/assets/data" 644
[[ $(stat -c %u:%g "$runtime/chrome-sandbox") == 0:0 ]]
expect_mode "$target" 755
expect_mode "$root/var/lib/muon/apps" 755
expect_mode "$cache/.muon-prepare.lock" 600
if [[ ${#caller[@]} != 0 ]]; then
  chmod 700 "$target"
  expect_refusal "runtime inaccessible to the caller"
  chmod 755 "$target"
fi
if [[ -n "$(find "$cache" -perm /022 -print -quit)" ]]; then
  echo "Unexpected write permission in cache" >&2
  exit 1
fi
for directory in "$cache" "$cache/artifacts/cef" "$target" "$runtime"; do
  chmod o+w "$directory"
  expect_refusal "writable directory $directory"
  chmod o-w "$directory"
done

mv "$target" "$target.saved"
ln -s "$target.saved" "$target"
expect_refusal "symlink in parent path"
unlink "$target"
mv "$target.saved" "$target"
ln -s /fixture.tar.bz2 "$cache/link"
expect_refusal "link in cache"
unlink "$cache/link"
ln "$root/fixture.tar.bz2" "$runtime/hardlink"
expect_refusal "multiply linked file"
unlink "$runtime/hardlink"
mkfifo "$runtime/fifo"
expect_refusal "FIFO in runtime"
unlink "$runtime/fifo"
if chown 1 "$target" 2>/dev/null; then
  expect_refusal "non-root target"
  [[ $(stat -c %u "$target") == 1 ]]
  chown 0 "$target"
fi
if command -v setfacl >/dev/null; then
  setfacl -m d:o::rwx "$cache"
  expect_refusal "inherited cache write permission"
  setfacl -k "$cache"
  setfacl -m d:o::rwx "$target"
  echo update >>"$root$source_dir/muon-core"
  prepare_runtime
  expect_mode "$runtime" 755
fi
(umask 077; prepare_runtime)
expect_mode "$runtime/chrome-sandbox" 4755

echo changed >>"$root$source_dir/muon-core"
ready="$runtime/.muon-runtime-ready.json"
old_runtime=$(stat -c %i "$runtime")
cp "$ready" "$work/old-ready"
for failure in permissions marker publish; do
  touch "$root/fail-$failure"
  expect_refusal "$failure failure during update"
  rm "$root/fail-$failure"
  [[ $(stat -c %i "$runtime") == "$old_runtime" ]]
  cmp "$ready" "$work/old-ready"
  [[ -z "$(find "$target" -name '.muon-prepare-*' -print -quit)" ]]
done

echo untouched >"$root/replacement"
chmod 600 "$root/replacement"
expect_refusal "changed sandbox entry"
expect_mode "$root/swapped" 600
echo substitute >"$root/substitute"
chmod 755 "$root/substitute"
expect_refusal "different executable from the verified CEF payload"
[[ ! -e "$root/substitute" ]]

prepare_runtime &
first=$!
prepare_runtime &
second=$!
wait "$first"
wait "$second"
cmp "$runtime/muon-core" "$root$source_dir/muon-core"
expect_mode "$ready" 644
expect_mode "$runtime/chrome-sandbox" 4755

# Reproduce a pre-migration marker with exactly the same input fingerprints.
sed -i 's/,"systemSandboxSha256":"[0-9a-f]*"//' "$ready"
echo old >"$runtime/legacy-only"
prepare_runtime
[[ ! -e "$runtime/legacy-only" ]]
grep -q systemSandboxSha256 "$ready"

# Do not touch the published tree when nothing changed.
before=$(stat -c '%i %z' "$runtime" "$runtime/chrome-sandbox" "$runtime/muon-launcher.ini")
prepare_runtime
[[ "$before" == "$(stat -c '%i %z' "$runtime" "$runtime/chrome-sandbox" "$runtime/muon-launcher.ini")" ]]
chmod 755 "$runtime/chrome-sandbox"
prepare_runtime
expect_mode "$runtime/chrome-sandbox" 4755
echo invalid >"$runtime/chrome-sandbox"
chmod 4755 "$runtime/chrome-sandbox"
prepare_runtime
cmp "$runtime/chrome-sandbox" "$work/cef/Release/chrome-sandbox"
echo last-update >>"$root$source_dir/muon-core"
touch "$root/fail-cleanup"
prepare_runtime >"$work/cleanup.log" 2>&1
grep -q "cleanup" "$work/cleanup.log"
cmp "$runtime/muon-core" "$root$source_dir/muon-core"
echo "System runtime tests passed."
