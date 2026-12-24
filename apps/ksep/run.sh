#!/bin/sh
set -eu
here=$(cd "$(dirname "$0")" && pwd)
image_tag=${KSEP_KANNA_TAG:-1.119.0}
docker network inspect ksep-internal >/dev/null 2>&1 || docker network create --internal ksep-internal >/dev/null
for v in ksep-kanna-home ksep-work ksep-secrets; do docker volume create "$v" >/dev/null; done
[ -d "$here/kanna/c3x-cache" ] || sh "$here/kanna/fetch-c3x.sh"
docker build -q -t ksep-egress:1 "$here/egress" >/dev/null
docker build -q -t ksep-tokens:1 "$here/tokens" >/dev/null
docker build -q -t "ksep-kanna:$image_tag" "$here/kanna" >/dev/null
docker rm -f ksep-egress ksep-tokens ksep-kanna >/dev/null 2>&1 || true
docker run -d --name ksep-egress --restart unless-stopped -p 127.0.0.1:3399:3399 ksep-egress:1 >/dev/null
docker network connect ksep-internal ksep-egress
docker run -d --name ksep-tokens --restart unless-stopped -v ksep-secrets:/secrets:ro ksep-tokens:1 >/dev/null
docker network connect ksep-internal ksep-tokens
proxy=http://ksep-egress:8888
noproxy=localhost,127.0.0.1,ksep-tokens,ksep-egress
docker run -d --init --name ksep-kanna --restart unless-stopped --network ksep-internal \
  -v ksep-kanna-home:/home/ksep/.kanna -v ksep-work:/home/ksep/work \
  -e TZ=Asia/Ho_Chi_Minh \
  -e HTTPS_PROXY=$proxy -e HTTP_PROXY=$proxy -e https_proxy=$proxy -e http_proxy=$proxy \
  -e NO_PROXY=$noproxy -e no_proxy=$noproxy \
  -e KANNA_DISABLE_SELF_UPDATE=1 -e KANNA_OTEL=disabled \
  -e ENABLE_CLAUDEAI_MCP_SERVERS=false -e CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 \
  -e GIT_TERMINAL_PROMPT=0 \
  "ksep-kanna:$image_tag" >/dev/null
echo "KSEP containers started; UI on http://127.0.0.1:3399"
