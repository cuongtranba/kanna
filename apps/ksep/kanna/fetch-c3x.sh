#!/bin/sh
set -eu
version=11.14.5
astgrep=0.44.0
rev=1110a243fdf4706b3f48f1d95db1a4f5529b4d41
arch=${1:-arm64}
here=$(cd "$(dirname "$0")" && pwd)
out="$here/c3x-cache"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$work"
gh release download "v$version" --repo cuongtranba/c3-skill \
  -p "c3x-$version-linux-$arch" -p "c3x-$version-linux-$arch.sha256" \
  -p "ast-grep-$astgrep-linux-$arch" -p "ast-grep-$astgrep-linux-$arch.sha256" \
  -p "c3x-semantic-model-all-MiniLM-L6-v2-$rev.onnx" -p "c3x-semantic-model-all-MiniLM-L6-v2-$rev.onnx.sha256" \
  -p "c3x-semantic-vocab-all-MiniLM-L6-v2-$rev.txt" -p "c3x-semantic-vocab-all-MiniLM-L6-v2-$rev.txt.sha256"
for f in *.sha256; do
  printf '%s  %s\n' "$(awk '{print $1}' "$f")" "${f%.sha256}" | shasum -a 256 -c
done
sum() { shasum -a 256 "$1" | awk '{print $1}'; }
base=/home/ksep/.cache/c3x/$version
models=semantic/models/all-MiniLM-L6-v2-$rev
rm -rf "$out"
mkdir -p "$out/$models"
cp "c3x-$version-linux-$arch" "ast-grep-$astgrep-linux-$arch" "$out/"
chmod 755 "$out/c3x-$version-linux-$arch" "$out/ast-grep-$astgrep-linux-$arch"
cp "c3x-semantic-model-all-MiniLM-L6-v2-$rev.onnx" "$out/$models/model.onnx"
cp "c3x-semantic-vocab-all-MiniLM-L6-v2-$rev.txt" "$out/$models/vocab.txt"
cat > "$out/manifest.json" <<EOF
{
  "version": "$version",
  "target": { "os": "linux", "arch": "$arch" },
  "semanticModelRevision": "$rev",
  "installedAt": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "assets": {
    "binary": { "name": "c3x-$version-linux-$arch", "path": "$base/c3x-$version-linux-$arch", "sha256": "$(sum "c3x-$version-linux-$arch")", "cached": true },
    "astGrep": { "name": "ast-grep-$astgrep-linux-$arch", "path": "$base/ast-grep-$astgrep-linux-$arch", "sha256": "$(sum "ast-grep-$astgrep-linux-$arch")", "cached": true },
    "model": { "name": "c3x-semantic-model-all-MiniLM-L6-v2-$rev.onnx", "path": "$base/$models/model.onnx", "sha256": "$(sum "c3x-semantic-model-all-MiniLM-L6-v2-$rev.onnx")", "cached": true },
    "vocab": { "name": "c3x-semantic-vocab-all-MiniLM-L6-v2-$rev.txt", "path": "$base/$models/vocab.txt", "sha256": "$(sum "c3x-semantic-vocab-all-MiniLM-L6-v2-$rev.txt")", "cached": true }
  }
}
EOF
echo "c3x cache ready in $out"
