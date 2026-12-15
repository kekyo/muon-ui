#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
yyjson_include=$1
gio_cflags=$(pkg-config --cflags-only-I gio-2.0)
read -r -a gio_includes <<< "$gio_cflags"

# Include new sources in the working tree and omit tracked files deleted locally.
# Check each translation unit independently because the sources build different binaries.
git ls-files -z --cached --others --exclude-standard -- \
  '*.c' '*.cc' '*.cpp' '*.cxx' ':!deps/**' |
  while IFS= read -r -d '' source; do
    if [[ -f "$source" ]]; then
      printf './%s\0' "$source"
    fi
  done |
  xargs -0 -n 1 -P "$(nproc)" cppcheck --quiet --error-exitcode=1 \
    --std=c99 --std=c++20 --include=scripts/cppcheck-predefines.h \
    --suppressions-list=scripts/cppcheck-suppressions.txt \
    --config-exclude=/usr/include --config-exclude="$yyjson_include" \
    --config-exclude=deps/cardio/include --config-exclude=sdk/include/cardio.h \
    "${gio_includes[@]}" -I"$yyjson_include" -Ideps/cardio/include -Isdk/include -Ibuilder/src \
    -Icore/common/include -Icore/common/src -Icore/cef/src -Icore/cef/src/platform \
    -Icore/service-host -Icore/android/runtime/src/main/cpp -Inode/native \
    -Isdk/examples/vendor-source
