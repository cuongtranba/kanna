#!/bin/sh
# Reproduces the guard detection matrix. Run from the repository root.
# The fixtures must sit under src/client for the ast-grep rules' file globs, so they are copied in and removed again.
set -e
FX=src/client/render-gate-poc
mkdir -p "$FX"
cp e2e/poc/guard-fixtures/* "$FX"/
trap 'rm -f "$FX"/*; rmdir "$FX"' EXIT
echo "== oxlint, proposed native rules"
node_modules/.bin/oxlint -c e2e/poc/guard-rules/proposed-oxlint.json --format=unix "$FX" 2>&1 | cut -c1-160 || true
echo "== ast-grep, shipped rules"
node_modules/.bin/ast-grep scan --report-style short "$FX" 2>/dev/null || true
for rule in effect-writes-store fresh-selector react-import-forms; do
  echo "== ast-grep, proposed $rule"
  node_modules/.bin/ast-grep scan --rule "e2e/poc/guard-rules/$rule.yml" --report-style short "$FX" 2>/dev/null || true
done
