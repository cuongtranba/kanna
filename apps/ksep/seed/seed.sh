set -eu
f="$HOME/.kanna/data/settings.json"
m=/seed/models.json
[ -f "$m" ] || { echo null > /tmp/models.json; m=/tmp/models.json; }
t=$(cat)
jq --argjson tok "$t" --slurpfile m "$m" -f /seed/seed.jq "$f" > "$f.tmp"
mv "$f.tmp" "$f"
chmod 600 "$f"
jq -c '{tokens: [.claudeAuth.tokens[] | {label, status, len: (.token | length)}], models: [.customModels[].id], claudeDefault: .providerDefaults.claude}' "$f"
