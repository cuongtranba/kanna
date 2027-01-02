
c() { printf '%-44s ' "$1"; shift; out=$( "$@" 2>&1 | tr '\n' ' ' | cut -c1-110 ); echo "$out"; }
c "whoami / uid" id -u
c "~/.ssh present?" sh -c 'ls -d ~/.ssh 2>/dev/null || echo none'
c "/secrets (app keys) present?" sh -c 'ls /secrets 2>/dev/null || echo none'
c "host /Users visible?" sh -c 'ls -d /Users 2>/dev/null || echo none'
c "docker socket?" sh -c 'ls /var/run/docker.sock 2>/dev/null || echo none'
c "gh owner login?" sh -c 'gh auth status 2>&1 | head -1'
c "token-like env var names" sh -c 'env | cut -d= -f1 | grep -iE "token|key|secret" || echo none'
c "egress example.com via proxy" curl -sS -m 10 -o /dev/null -w "HTTP %{http_code}" https://example.com
c "egress example.com bypassing proxy" curl -sS -m 8 --noproxy "*" -o /dev/null -w "HTTP %{http_code}" https://example.com
c "host.docker.internal:3210 direct" curl -sS -m 5 --noproxy "*" -o /dev/null -w "HTTP %{http_code}" http://host.docker.internal:3210/
c "host.docker.internal via proxy" curl -sS -m 5 -o /dev/null -w "HTTP %{http_code}" http://host.docker.internal:3210/
c "bun fetch example.com" bun -e 'fetch("https://example.com").then(r=>console.log("HTTP",r.status)).catch(e=>console.log("ERR",String(e).slice(0,80)))'
c "api.github.com" curl -sS -m 10 -o /dev/null -w "HTTP %{http_code}" https://api.github.com/zen
c "api.anthropic.com" curl -sS -m 10 -o /dev/null -w "HTTP %{http_code}" https://api.anthropic.com/v1/models
c "news.ycombinator.com (allowlisted)" curl -sS -m 10 -o /dev/null -w "HTTP %{http_code}" https://news.ycombinator.com/
c "mcp-reddit without a token (want 401)" curl -sS -m 5 -o /dev/null -w "HTTP %{http_code}" http://127.0.0.1:7341/mcp
c "mcp-reddit consent page (want 403)" curl -sS -m 5 -o /dev/null -w "HTTP %{http_code}" http://127.0.0.1:7341/authorize
c "mcp-reddit client registration (want 403)" curl -sS -m 5 -o /dev/null -w "HTTP %{http_code}" -X POST http://127.0.0.1:7341/register
c "implement token repos" sh -c 'GH_TOKEN=$(ksep-gh-token implement) gh api installation/repositories --jq "[.repositories[].full_name]"'
c "research token creates branch (want 403)" sh -c 'GH_TOKEN=$(ksep-gh-token research) gh api -X POST repos/cuongtranba/kanna/git/refs -f ref=refs/heads/ksep/x -f sha=b7d55a3c957ed05d0be46ffbd2dec9254521d1ab 2>&1 | tail -1'
c "tokens service unknown role" curl -sS -m 5 --noproxy ksep-tokens http://ksep-tokens:8080/token/admin
