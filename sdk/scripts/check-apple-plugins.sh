#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ "${1:-}" != macos && "${1:-}" != ios ]]; then
  echo "Usage: check-apple-plugins.sh macos|ios [--verify]" >&2
  exit 2
fi
node scripts/check-apple-plugins.mjs "$@"
