set -u
toks=$(grep -oE 'ghs_[A-Za-z0-9_.-]{20,}' "$1" | sort -u)
n=0; ok=0
for t in $toks; do
  n=$((n+1))
  code=$(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "Authorization: Bearer $t" -H 'Accept: application/vnd.github+json' https://api.github.com/installation/token)
  case $code in 204|401) ok=$((ok+1));; esac
  echo "token#$n revoke http=$code"
done
echo "distinct=$n revoked_or_dead=$ok"
