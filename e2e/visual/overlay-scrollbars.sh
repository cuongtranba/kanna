#!/bin/bash
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
shell_dir="$("$root/node_modules/.bin/playwright" install --dry-run chromium-headless-shell | sed -n 's/^ *Install location: *//p' | head -n 1)"
shells=("$shell_dir"/*/chrome-headless-shell)
if [ "${#shells[@]}" -ne 1 ] || [ ! -x "${shells[0]}" ]; then
  echo "expected one Chromium headless shell in $shell_dir; run: bunx playwright install chromium-headless-shell" >&2
  exit 1
fi
exec "${shells[0]}" "$@" -AppleShowScrollBars WhenScrolling
