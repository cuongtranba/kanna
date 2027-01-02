set -eu
f="$HOME/.kanna/data/settings.json"
s=$(cat)
jq --argjson s "$s" '.customMcpServers = ([(.customMcpServers // [])[] | select(.name != $s.name)] + [$s])' "$f" > "$f.tmp"
mv "$f.tmp" "$f"
chmod 600 "$f"
jq -c '[.customMcpServers[] | {name, url, scope: .oauth.tokens.scope, client: (.oauth.clientByIssuer // {} | [.[].client_id])}]' "$f"
