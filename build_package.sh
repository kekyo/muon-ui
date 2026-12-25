#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "${SCRIPT_DIR}"

PACKAGE_TARGET="all"
ARCH_LIST="amd64,armv7l,arm64"
JOBS=""
CONTAINER_ENGINE="${CONTAINER_ENGINE:-podman}"
ARTIFACT_DIR="${ARTIFACT_DIR:-${SCRIPT_DIR}/artifacts}"
PACKAGE_LOG_DIR="${PACKAGE_LOG_DIR:-${SCRIPT_DIR}/.deps/package-logs}"
TRA_FFIC_ROOT_HOST="${TRA_FFIC_ROOT_HOST:-${SCRIPT_DIR}/deps/tra-ffic}"
CARDIO_ROOT_HOST="${CARDIO_ROOT_HOST:-${SCRIPT_DIR}/deps/cardio}"
MUON_CORE_VERSION_HEADER_RELATIVE="core/cef/.build/package/muon_core_version_generated.h"
MUON_CORE_VERSION_HEADER_HOST="${SCRIPT_DIR}/${MUON_CORE_VERSION_HEADER_RELATIVE}"
MUON_CORE_VERSION_HEADER_CONTAINER="/workspace/${MUON_CORE_VERSION_HEADER_RELATIVE}"
MUON_NOTIFICATION_RENDERER_HEADER_RELATIVE="core/cef/.build/notification-renderer/muon_notification_renderer_generated.h"
MUON_NOTIFICATION_RENDERER_HEADER_HOST="${SCRIPT_DIR}/${MUON_NOTIFICATION_RENDERER_HEADER_RELATIVE}"
MUON_NOTIFICATION_RENDERER_HEADER_CONTAINER="/workspace/${MUON_NOTIFICATION_RENDERER_HEADER_RELATIVE}"
MUON_SERVER_RENDERER_HEADER_RELATIVE="core/cef/.build/server-renderer/muon_server_renderer_generated.h"
MUON_SERVER_RENDERER_HEADER_HOST="${SCRIPT_DIR}/${MUON_SERVER_RENDERER_HEADER_RELATIVE}"
MUON_SERVER_RENDERER_HEADER_CONTAINER="/workspace/${MUON_SERVER_RENDERER_HEADER_RELATIVE}"
MUON_SERVICE_RENDERER_HEADER_RELATIVE="core/cef/.build/service-renderer/muon_service_renderer_generated.h"
MUON_SERVICE_RENDERER_HEADER_HOST="${SCRIPT_DIR}/${MUON_SERVICE_RENDERER_HEADER_RELATIVE}"
MUON_SERVICE_RENDERER_HEADER_CONTAINER="/workspace/${MUON_SERVICE_RENDERER_HEADER_RELATIVE}"

usage() {
  cat <<'EOF'
Usage: ./build_package.sh [--target dist|npm|all] [--arch amd64,armv7l,arm64] [--jobs N]

Builds the multi-platform native/runtime dist tree for the muon npm package.
The npm target packs the already-built dist tree and verifies the tarball list.
Set MUON_APPLE_PAYLOAD_DIR for dist or all to include verified macOS and iOS job artifacts.
EOF
}

fail() {
  printf '%s\n' "$*" >&2
  exit 1
}

require_command() {
  command -v "$1" >/dev/null 2>&1 || fail "Missing required command: $1"
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --target)
      [[ $# -ge 2 ]] || fail "--target requires a value."
      PACKAGE_TARGET="$2"
      shift 2
      ;;
    --arch)
      [[ $# -ge 2 ]] || fail "--arch requires a value."
      ARCH_LIST="$2"
      shift 2
      ;;
    --jobs)
      [[ $# -ge 2 ]] || fail "--jobs requires a value."
      JOBS="$2"
      shift 2
      ;;
    --help|-h)
      usage
      exit 0
      ;;
    *)
      fail "Unknown option: $1"
      ;;
  esac
done

case "${PACKAGE_TARGET}" in
  dist|npm|all)
    ;;
  *)
    fail "--target must be one of: dist, npm, all."
    ;;
esac

if [[ -z "${JOBS}" ]]; then
  if command -v nproc >/dev/null 2>&1; then
    JOBS="$(nproc)"
    if [[ "${JOBS}" -gt 2 ]]; then
      JOBS="2"
    fi
  else
    JOBS="1"
  fi
fi

case "${JOBS}" in
  ''|*[!0-9]*)
    fail "--jobs must be a positive integer."
    ;;
esac
[[ "${JOBS}" -gt 0 ]] || fail "--jobs must be a positive integer."

target_name_for_arch() {
  case "$1" in
    amd64)
      printf '%s\n' "linux-amd64"
      ;;
    armv7l)
      printf '%s\n' "linux-armhf"
      ;;
    arm64)
      printf '%s\n' "linux-arm64"
      ;;
    *)
      fail "Unsupported architecture: $1"
      ;;
  esac
}

platform_for_arch() {
  case "$1" in
    amd64)
      printf '%s\n' "linux/amd64"
      ;;
    armv7l)
      printf '%s\n' "linux/arm/v7"
      ;;
    arm64)
      printf '%s\n' "linux/arm64"
      ;;
    *)
      fail "Unsupported architecture: $1"
      ;;
  esac
}

image_for_arch() {
  printf 'localhost/muon-pack-native-debian-bookworm-%s:latest\n' "$1"
}

split_arch_list() {
  local value="$1"
  local -n output="$2"
  IFS=',' read -r -a output <<< "${value}"
  for arch in "${output[@]}"; do
    [[ -n "${arch}" ]] || fail "--arch must not contain empty entries."
    target_name_for_arch "${arch}" >/dev/null
  done
}

contains_arch() {
  local expected="$1"
  shift
  for arch in "$@"; do
    if [[ "${arch}" == "${expected}" ]]; then
      return 0
    fi
  done
  return 1
}

is_full_arch_matrix() {
  [[ "$#" -eq 3 ]] &&
    contains_arch amd64 "$@" &&
    contains_arch armv7l "$@" &&
    contains_arch arm64 "$@"
}

package_version() {
  local package_json="$1"
  node -e 'const fs = require("node:fs"); const packageJson = JSON.parse(fs.readFileSync(process.argv[1], "utf8")); process.stdout.write(packageJson.version);' "${package_json}"
}

git_commit_hash() {
  if git rev-parse HEAD >/dev/null 2>&1; then
    git rev-parse --short=20 HEAD
  else
    printf '%s\n' "unknown"
  fi
}

generate_core_version_header() {
  mkdir -p "$(dirname "${MUON_CORE_VERSION_HEADER_HOST}")"
  npm run generate:runtime-version-header --workspace muon-core -- \
    "${MUON_CORE_VERSION_HEADER_HOST}" >/dev/null
  [[ -f "${MUON_CORE_VERSION_HEADER_HOST}" ]] ||
    fail "muon-core version header was not generated: ${MUON_CORE_VERSION_HEADER_HOST}"
}

assert_prereq_image() {
  local arch="$1"
  local image
  image="$(image_for_arch "${arch}")"
  if ! "${CONTAINER_ENGINE}" image exists "${image}" >/dev/null 2>&1; then
    fail "Missing prerequisite image: ${image}. Run ./prereq.sh --arch ${arch} first."
  fi
}

assert_native_dependency_checkouts() {
  [[ -f "${TRA_FFIC_ROOT_HOST}/include/tra_ffic.h" ]] ||
    fail "Missing tra-ffic checkout: ${TRA_FFIC_ROOT_HOST}"
  [[ -f "${CARDIO_ROOT_HOST}/include/cardio.h" ]] ||
    fail "Missing cardio checkout: ${CARDIO_ROOT_HOST}"
  [[ -f "${SCRIPT_DIR}/deps/engraver/libengraver/include/engraver.h" ]] ||
    fail "Missing engraver checkout: ${SCRIPT_DIR}/deps/engraver"
}

build_linux_target() {
  local arch="$1"
  local target_name
  local platform
  local image
  local log_path
  local status
  target_name="$(target_name_for_arch "${arch}")"
  platform="$(platform_for_arch "${arch}")"
  image="$(image_for_arch "${arch}")"
  log_path="${PACKAGE_LOG_DIR}/${target_name}.log"

  assert_prereq_image "${arch}"
  local -a compiler_cache=()
  if [[ -n "${CCACHE_DIR:-}" && ( "${CMAKE_C_COMPILER_LAUNCHER:-}" == ccache || "${CMAKE_CXX_COMPILER_LAUNCHER:-}" == ccache ) ]]; then
    mkdir -p "${CCACHE_DIR}"
    compiler_cache=(
      -v "$(realpath "${CCACHE_DIR}"):/ccache:z"
      -e "CCACHE_DIR=/ccache"
      -e "CCACHE_COMPILERCHECK=${CCACHE_COMPILERCHECK:-mtime}"
      -e "CMAKE_C_COMPILER_LAUNCHER=${CMAKE_C_COMPILER_LAUNCHER:-}"
      -e "CMAKE_CXX_COMPILER_LAUNCHER=${CMAKE_CXX_COMPILER_LAUNCHER:-}"
    )
  fi
  mkdir -p "${PACKAGE_LOG_DIR}"
  printf 'Building Linux package target: %s (%s), log: %s\n' "${target_name}" "${platform}" "${log_path}"
  set +e
  "${CONTAINER_ENGINE}" run --rm \
    --platform "${platform}" \
    --userns=keep-id \
    --security-opt label=disable \
    "${compiler_cache[@]}" \
    -e "HOME=/tmp" \
    -e "MUON_PACKAGE_ARCH=${arch}" \
    -e "MUON_PACKAGE_TARGET=${target_name}" \
    -e "MUON_BUILDER_VERSION=${MUON_BUILDER_VERSION}" \
    -e "MUON_BUILDER_GIT_COMMIT_HASH=${MUON_BUILDER_GIT_COMMIT_HASH}" \
    -e "MUON_CORE_VERSION_HEADER=${MUON_CORE_VERSION_HEADER_CONTAINER}" \
    -e "MUON_NOTIFICATION_RENDERER_HEADER=${MUON_NOTIFICATION_RENDERER_HEADER_CONTAINER}" \
    -e "MUON_SERVER_RENDERER_HEADER=${MUON_SERVER_RENDERER_HEADER_CONTAINER}" \
    -e "MUON_SERVICE_RENDERER_HEADER=${MUON_SERVICE_RENDERER_HEADER_CONTAINER}" \
    -e "MUON_NODE_SERVICE_BRIDGE_PREBUILT=1" \
    -e "MUON_TRA_FFIC_ROOT=/workspace-deps/tra-ffic" \
    -e "MUON_CARDIO_ROOT=/workspace-deps/cardio" \
    -e "MUON_CACHE_DIR=/workspace/.deps/muon-cache" \
    -v "${SCRIPT_DIR}:/workspace:Z" \
    -v "${TRA_FFIC_ROOT_HOST}:/workspace-deps/tra-ffic:ro,Z" \
    -v "${CARDIO_ROOT_HOST}:/workspace-deps/cardio:ro,Z" \
    -w /workspace \
    "${image}" \
    bash scripts/build_linux_package_target_container.sh 2>&1 | tee "${log_path}"
  status="${PIPESTATUS[0]}"
  set -e
  if [[ "${status}" -ne 0 ]]; then
    printf 'Linux package target failed: %s (%s), exit code %s, log: %s\n' \
      "${target_name}" "${platform}" "${status}" "${log_path}" >&2
    return "${status}"
  fi
  printf 'Linux package target completed: %s (%s), log: %s\n' "${target_name}" "${platform}" "${log_path}"
}

LINUX_BUILD_FAILURES=0

wait_for_slot() {
  while [[ "$(jobs -pr | wc -l)" -ge "${JOBS}" ]]; do
    if ! wait -n; then
      LINUX_BUILD_FAILURES=1
    fi
  done
}

build_linux_targets() {
  local -a arches=("$@")
  LINUX_BUILD_FAILURES=0
  for arch in "${arches[@]}"; do
    wait_for_slot
    build_linux_target "${arch}" &
  done
  while [[ "$(jobs -pr | wc -l)" -gt 0 ]]; do
    if ! wait -n; then
      LINUX_BUILD_FAILURES=1
    fi
  done
  if [[ "${LINUX_BUILD_FAILURES}" -ne 0 ]]; then
    fail "One or more Linux package targets failed. See logs in ${PACKAGE_LOG_DIR}."
  fi
}

build_windows_targets() {
  printf 'Building Windows package targets\n'
  npm run build:target --workspace muon-builder -- dist Release windows-i686
  npm run build:target --workspace muon-builder -- dist Release windows-amd64
  npm run build:target --workspace muon-core -- dist Release windows-i686 \
    "-DMUON_NOTIFICATION_RENDERER_HEADER=${MUON_NOTIFICATION_RENDERER_HEADER_HOST}" \
    "-DMUON_SERVER_RENDERER_HEADER=${MUON_SERVER_RENDERER_HEADER_HOST}" \
    "-DMUON_SERVICE_RENDERER_HEADER=${MUON_SERVICE_RENDERER_HEADER_HOST}"
  npm run build:target --workspace muon-core -- dist Release windows-amd64 \
    "-DMUON_NOTIFICATION_RENDERER_HEADER=${MUON_NOTIFICATION_RENDERER_HEADER_HOST}" \
    "-DMUON_SERVER_RENDERER_HEADER=${MUON_SERVER_RENDERER_HEADER_HOST}" \
    "-DMUON_SERVICE_RENDERER_HEADER=${MUON_SERVICE_RENDERER_HEADER_HOST}"
}

stage_targets() {
  local -a arches=("$@")
  printf 'Building JavaScript package entries\n'
  npm run build:js --workspace muon-ui
  npm run build --workspace muon-android
  node ui/scripts/stage-android-runtime.mjs ui/dist/android

  local -a sdk_targets=(windows-i686 windows-amd64 android-arm64-v8a android-x86_64)
  for arch in "${arches[@]}"; do
    sdk_targets+=("$(target_name_for_arch "${arch}")")
  done
  node sdk/scripts/stage-package.mjs "${sdk_targets[@]}"
  node sdk/scripts/verify-package.mjs "${sdk_targets[@]}"

  printf 'Staging package targets\n'
  if is_full_arch_matrix "${arches[@]}"; then
    (cd ui && node scripts/stage-muon-builder.mjs --all)
  else
    for arch in "${arches[@]}"; do
      local target_name
      target_name="$(target_name_for_arch "${arch}")"
      (cd ui && node scripts/stage-muon-builder.mjs --target "${target_name}" --dist)
    done
    (cd ui && node scripts/stage-muon-builder.mjs --target windows-i686 --dist)
    (cd ui && node scripts/stage-muon-builder.mjs --target windows-amd64 --dist)
  fi
}

validate_readelf_header() {
  local path="$1"
  local expected_class="$2"
  local expected_machine="$3"
  local header
  header="$(readelf -h "${path}")"
  if ! grep -Eq "^[[:space:]]*Class:[[:space:]]+${expected_class}$" <<< "${header}"; then
    fail "Unexpected ELF class in ${path}; expected ${expected_class}."
  fi
  if ! grep -Eq "^[[:space:]]*Machine:[[:space:]]+${expected_machine}$" <<< "${header}"; then
    fail "Unexpected ELF machine in ${path}; expected ${expected_machine}."
  fi
}

validate_linux_artifacts() {
  local -a arches=("$@")
  require_command readelf

  for arch in "${arches[@]}"; do
    local target_name
    local expected_class
    local expected_machine
    target_name="$(target_name_for_arch "${arch}")"
    case "${arch}" in
      amd64)
        expected_class="ELF64"
        expected_machine="Advanced Micro Devices X86-64"
        ;;
      armv7l)
        expected_class="ELF32"
        expected_machine="ARM"
        ;;
      arm64)
        expected_class="ELF64"
        expected_machine="AArch64"
        ;;
      *)
        fail "Unsupported architecture: ${arch}"
        ;;
    esac

    validate_readelf_header \
      "ui/dist/native/${target_name}/muon-builder" \
      "${expected_class}" \
      "${expected_machine}"
    validate_readelf_header \
      "ui/dist/native/${target_name}/muon-launcher" \
      "${expected_class}" \
      "${expected_machine}"
    validate_readelf_header \
      "ui/dist/native/${target_name}/muon-runtime-helper" \
      "${expected_class}" \
      "${expected_machine}"
    validate_readelf_header \
      "ui/dist/native/${target_name}/muon-plugin-inspector" \
      "${expected_class}" \
      "${expected_machine}"
    validate_readelf_header \
      "ui/dist/runtime/${target_name}/muon-core" \
      "${expected_class}" \
      "${expected_machine}"
    validate_readelf_header \
      "ui/dist/runtime/${target_name}/muon-executor-supervisor" \
      "${expected_class}" \
      "${expected_machine}"
    validate_readelf_header \
      "ui/dist/runtime/${target_name}/libmuon-ui.so" \
      "${expected_class}" \
      "${expected_machine}"
    validate_readelf_header \
      "ui/dist/runtime/${target_name}/libcardio.so" \
      "${expected_class}" \
      "${expected_machine}"
  done
}

verify_full_runtime() {
  local -a arches=("$@")
  if is_full_arch_matrix "${arches[@]}"; then
    npm run verify:package-runtime --workspace muon-ui
  else
    printf 'Skipping full package runtime verification for partial architecture set: %s\n' "${ARCH_LIST}"
  fi
}

build_dist() {
  local -a arches=("$@")
  require_command "${CONTAINER_ENGINE}"
  require_command npm
  require_command node

  export MUON_BUILDER_VERSION
  export MUON_BUILDER_GIT_COMMIT_HASH
  export MUON_CORE_VERSION_HEADER
  export MUON_NODE_SERVICE_BRIDGE_PREBUILT
  MUON_BUILDER_VERSION="$(package_version "builder/package.json")"
  MUON_BUILDER_GIT_COMMIT_HASH="$(git_commit_hash)"
  generate_core_version_header
  MUON_CORE_VERSION_HEADER="${MUON_CORE_VERSION_HEADER_HOST}"

  assert_native_dependency_checkouts

  printf 'Building plugin SDK JavaScript entries\n'
  npm run build:js --workspace muon-plugin-sdk

  printf 'Building Node.js service bridge\n'
  npm run build --workspace muon-node
  MUON_NODE_SERVICE_BRIDGE_PREBUILT=1

  printf 'Building shared notification renderer\n'
  npm run build:notification-renderer --workspace muon-core
  [[ -f "${MUON_NOTIFICATION_RENDERER_HEADER_HOST}" ]] ||
    fail "Notification renderer header was not generated: ${MUON_NOTIFICATION_RENDERER_HEADER_HOST}"

  printf 'Building shared server renderer\n'
  npm run build:server-renderer --workspace muon-core
  [[ -f "${MUON_SERVER_RENDERER_HEADER_HOST}" ]] ||
    fail "Server renderer header was not generated: ${MUON_SERVER_RENDERER_HEADER_HOST}"

  printf 'Building shared service renderer\n'
  npm run build:service-renderer --workspace muon-core
  [[ -f "${MUON_SERVICE_RENDERER_HEADER_HOST}" ]] ||
    fail "Service renderer header was not generated: ${MUON_SERVICE_RENDERER_HEADER_HOST}"

  printf 'Preparing shared native source dependencies\n'
  bash core/cef/build_yyjson.sh
  bash core/cef/build_llhttp.sh
  bash core/cef/build_wslay.sh
  bash core/cef/build_miniz.sh
  node core/common/prepare-sqlite-source.mjs

  npm run build:linux-dependencies --workspace muon-ui

  build_linux_targets "${arches[@]}"
  build_windows_targets
  stage_targets "${arches[@]}"
  validate_linux_artifacts "${arches[@]}"
  verify_full_runtime "${arches[@]}"
  if [[ -n "${MUON_APPLE_PAYLOAD_DIR:-}" ]]; then
    node core/apple/payload.mjs merge-apple ui/dist "${MUON_APPLE_PAYLOAD_DIR}"
  fi
}

get_dry_run_files() {
  npm pack --workspace muon-ui --dry-run --ignore-scripts --json |
    node -e 'let input = ""; process.stdin.setEncoding("utf8"); process.stdin.on("data", chunk => input += chunk); process.stdin.on("end", () => { const packs = Object.values(JSON.parse(input)); for (const file of packs[0].files) console.log(file.path); });'
}

get_tarball_files() {
  local tarball="$1"
  tar -tzf "${tarball}" | sed -n 's#^package/##p'
}

verify_package_file_list() {
  local source_name="$1"
  local files="$2"

  require_pack_file() {
    local file="$1"
    if ! grep -Fxq "${file}" <<< "${files}"; then
      fail "${source_name} is missing required file: ${file}"
    fi
  }

  require_pack_file_match() {
    local pattern="$1"
    if ! grep -Eq "${pattern}" <<< "${files}"; then
      fail "${source_name} is missing required file matching: ${pattern}"
    fi
  }

  reject_pack_file() {
    local file="$1"
    if grep -Fxq "${file}" <<< "${files}"; then
      fail "${source_name} includes unexpected file: ${file}"
    fi
  }

  reject_pack_file_match() {
    local pattern="$1"
    if grep -Eq "${pattern}" <<< "${files}"; then
      fail "${source_name} includes unexpected file matching: ${pattern}"
    fi
  }

  require_pack_file "muon.d.ts"
  require_pack_file "vite.d.ts"
  require_pack_file "dist/cli.cjs"
  require_pack_file "dist/native/muon-256.png"
  reject_pack_file "dist/native/muon-launcher.png"
  reject_pack_file "dist/native/muon-launcher.ico"
  require_pack_file "dist/native/linux-amd64/muon-builder"
  require_pack_file "dist/native/linux-amd64/muon-launcher"
  require_pack_file "dist/native/linux-amd64/muon-runtime-helper"
  require_pack_file "dist/native/linux-amd64/muon-plugin-inspector"
  require_pack_file "dist/native/linux-amd64/muon-quickjs-compiler"
  require_pack_file "dist/native/linux-armhf/muon-builder"
  require_pack_file "dist/native/linux-armhf/muon-launcher"
  require_pack_file "dist/native/linux-armhf/muon-runtime-helper"
  require_pack_file "dist/native/linux-armhf/muon-plugin-inspector"
  require_pack_file "dist/native/linux-armhf/muon-quickjs-compiler"
  require_pack_file "dist/native/linux-arm64/muon-builder"
  require_pack_file "dist/native/linux-arm64/muon-launcher"
  require_pack_file "dist/native/linux-arm64/muon-runtime-helper"
  require_pack_file "dist/native/linux-arm64/muon-plugin-inspector"
  require_pack_file "dist/native/linux-arm64/muon-quickjs-compiler"
  require_pack_file "dist/native/windows-i686/muon-builder.exe"
  require_pack_file "dist/native/windows-i686/muon-launcher.exe"
  require_pack_file "dist/native/windows-i686/muon-plugin-inspector.exe"
  require_pack_file "dist/native/windows-i686/muon-quickjs-compiler.exe"
  require_pack_file "dist/native/windows-amd64/muon-builder.exe"
  require_pack_file "dist/native/windows-amd64/muon-launcher.exe"
  require_pack_file "dist/native/windows-amd64/muon-plugin-inspector.exe"
  require_pack_file "dist/native/windows-amd64/muon-quickjs-compiler.exe"
  require_pack_file "dist/runtime/linux-amd64/libcardio.so"
  require_pack_file "dist/runtime/linux-armhf/libcardio.so"
  require_pack_file "dist/runtime/linux-arm64/libcardio.so"
  require_pack_file "dist/runtime/linux-amd64/muon-executor-supervisor"
  require_pack_file "dist/runtime/linux-armhf/muon-executor-supervisor"
  require_pack_file "dist/runtime/linux-arm64/muon-executor-supervisor"
  require_pack_file "dist/runtime/linux-amd64/muon-service-host"
  require_pack_file "dist/runtime/linux-armhf/muon-service-host"
  require_pack_file "dist/runtime/linux-arm64/muon-service-host"
  require_pack_file "dist/runtime/windows-i686/muon-service-host.exe"
  require_pack_file "dist/runtime/windows-amd64/muon-service-host.exe"
  local linux_target
  for linux_target in linux-amd64 linux-armhf linux-arm64; do
    require_pack_file "dist/runtime/${linux_target}/linux-dependencies.json"
    require_pack_file "dist/runtime/${linux_target}/linux-dependencies.json.txt"
    reject_pack_file "dist/runtime/${linux_target}/libcef.so"
  done
  require_pack_file "dist/runtime/windows-i686/libcardio.dll"
  require_pack_file "dist/runtime/windows-amd64/libcardio.dll"
  require_pack_file "dist/runtime/linux-amd64/node-service-bridge.mjs"
  require_pack_file "dist/runtime/linux-armhf/node-service-bridge.mjs"
  require_pack_file "dist/runtime/linux-arm64/node-service-bridge.mjs"
  require_pack_file "dist/runtime/windows-i686/node-service-bridge.mjs"
  require_pack_file "dist/runtime/windows-amd64/node-service-bridge.mjs"
  require_pack_file_match '^dist/runtime/windows-i686/libgcc_s_.*-1\.dll$'
  require_pack_file "dist/runtime/windows-i686/libstdc++-6.dll"
  require_pack_file_match '^dist/runtime/windows-amd64/libgcc_s_.*-1\.dll$'
  require_pack_file "dist/runtime/windows-amd64/libstdc++-6.dll"

  reject_pack_file "dist/cli.mjs"
  reject_pack_file "dist/vite.d.ts"
  reject_pack_file "dist/native/linux32/muon-builder"
  reject_pack_file "dist/runtime/linux-amd64/muon-runtime.json"
  reject_pack_file "dist/runtime/linux-armhf/muon-runtime.json"
  reject_pack_file "dist/runtime/linux-arm64/muon-runtime.json"
  reject_pack_file "dist/runtime/windows-i686/muon-runtime.json"
  reject_pack_file "dist/runtime/windows-amd64/muon-runtime.json"
  reject_pack_file "dist/runtime/linux32/muon-runtime.json"
  reject_pack_file_match '^dist/runtime/[^/]+/(.*/)?node(\.exe)?$'
  reject_pack_file_match '^dist/runtime/[^/]+/(.*/)?node([-_.][^/]*)?\.(7z|tar|tar\.(bz2|gz|xz)|tgz|zip)$'

  if grep -Eq '^dist/.*\.d\.ts$' <<< "${files}"; then
    fail "${source_name} includes dist declaration files."
  fi
  if grep -Eq '\.d\.ts\.map$' <<< "${files}"; then
    fail "${source_name} includes declaration maps."
  fi
  if grep -Eq '^dist/(native|runtime)/linux32(/|$)' <<< "${files}"; then
    fail "${source_name} includes unsupported linux32 files."
  fi
}

verify_pack_file_list() {
  local files
  files="$(get_dry_run_files)"
  verify_package_file_list "npm pack dry run" "${files}"
}

verify_tarball_file_list() {
  local tarball="$1"
  verify_package_file_list "screw-up tarball" "$(get_tarball_files "${tarball}")"
}

pack_with_screw_up() {
  local pack_output
  local package_file_name
  local package_file_path

  pack_output="$(
    npm exec --workspace muon-ui -- screw-up pack \
      --pack-destination "${ARTIFACT_DIR}" \
      "${SCRIPT_DIR}/ui"
  )"
  printf '%s\n' "${pack_output}" >&2
  package_file_name="$(
    grep -Eo '[^[:space:]]+\.tgz' <<< "${pack_output}" |
      tail -n 1
  )"
  [[ -n "${package_file_name}" ]] ||
    fail "screw-up pack did not report a generated tarball."
  if [[ "${package_file_name}" = /* ]]; then
    package_file_path="${package_file_name}"
  else
    package_file_path="${ARTIFACT_DIR}/${package_file_name}"
  fi
  [[ -f "${package_file_path}" ]] ||
    fail "screw-up pack did not create the expected tarball: ${package_file_path}"
  printf '%s\n' "${package_file_path}"
}

pack_npm_package() {
  local tarball

  require_command npm
  require_command node
  require_command tar
  npm run verify:package-runtime --workspace muon-ui
  verify_pack_file_list
  mkdir -p "${ARTIFACT_DIR}"
  tarball="$(pack_with_screw_up)"
  verify_tarball_file_list "${tarball}"
  npm run verify:package --workspace muon-plugin-sdk
  npm exec --workspace muon-plugin-sdk -- screw-up pack \
    --pack-destination "${ARTIFACT_DIR}" "${SCRIPT_DIR}/sdk"
}

declare -a ARCHES=()
split_arch_list "${ARCH_LIST}" ARCHES

case "${PACKAGE_TARGET}" in
  dist)
    build_dist "${ARCHES[@]}"
    ;;
  npm)
    pack_npm_package
    ;;
  all)
    build_dist "${ARCHES[@]}"
    pack_npm_package
    ;;
esac
