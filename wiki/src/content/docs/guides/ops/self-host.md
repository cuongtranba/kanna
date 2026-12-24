---
title: Self-host basics
description: CLI flags, persistence, ports.
---

## Configuration is CLI flags, not env vars

Kanna is configured on the command line. There is no `KANNA_PORT`,
`KANNA_PASSWORD` or `KANNA_HOME` — those names appear in a lot of stale
snippets, but Kanna has never read them.

```
kanna [options]

  --port <number>        Port to listen on (default: 3210)
  --host <host>          Bind to a specific host or IP
  --remote               Shortcut for --host 0.0.0.0
  --password <secret>    Require a password before loading the app
  --password-file <path>
                         Same, with the password read from a file
  --share                Create a public Cloudflare quick tunnel, with a terminal QR
  --cloudflared <token>  Run a named Cloudflare tunnel from a token
  --cloudflared-token-file <path>
                         Same, with the token read from a file
  --strict-port          Fail instead of trying another port
  --no-open              Don't open a browser automatically
  --version              Print version and exit
  --help                 Show help
```

If the port is taken, Kanna tries the next one unless `--strict-port` is set.
`kanna plugin …` is a separate command that manages [plugins](/features/plugins/)
without starting the server.

A typical exposed deployment:

```bash
kanna --remote --port 3210 --password-file ~/.config/kanna/password --no-open
```

Prefer the `-file` flags for anything long-running. A secret given as a flag value
is visible to every program on the machine that can list processes, such as `ps`.
Put the secret alone in a file that only you can read (`chmod 600`); a trailing
newline is ignored. Kanna refuses to start when the file is missing or empty.

`kanna --help` is the authoritative list.

## Persistence

All state lives under `~/.kanna`, resolved from the process's `HOME`:

| Path | Holds |
| --- | --- |
| `~/.kanna/data/` | chats, transcripts, event logs, project metadata |
| `~/.kanna/data/settings.json` | every setting, including Claude OAuth tokens, custom MCP servers, and custom models |
| `~/.kanna/keybindings.json` | keybinding overrides |
| `~/.kanna/llm-provider.json` | quick-response LLM provider config, including the OpenRouter key |

Back up `~/.kanna`. Losing it loses chat history.

:::note[Relocating the data directory]
The path is not configurable by a flag or a var — it is always `$HOME/.kanna`.
To put it elsewhere, run the process with a different `HOME` (this is exactly
what the Playwright suite does to get a throwaway instance):

```bash
HOME=/srv/kanna kanna --remote --password '<secret>'
```

Note that this changes `HOME` for everything the agent spawns too, including
the `claude`, `codex` and `agy` CLIs and their own credentials.
:::

Setting `KANNA_RUNTIME_PROFILE=dev` switches the root to `~/.kanna-dev`, so a
development run cannot touch real chats. `bun run dev` sets it for you.

## Reverse proxy

Kanna does not terminate TLS itself. The simplest front is a
[Cloudflare tunnel](/guides/ops/cloudflare-tunnel/) that Kanna starts for you:
`--share` and `--cloudflared` also make Kanna trust the proxy's
`X-Forwarded-Proto` header.

Nothing else turns that trust on. Behind your own TLS proxy (Caddy, nginx), the
browser's `https://` origin does not match the `http://` address Kanna sees, so
login and the WebSocket answer 403. Do not make the proxy rewrite `Origin` to get
around this: Kanna compares that header to refuse requests from other sites.

Use `--password` for any instance reachable from outside your machine; see
[Security](/features/security-sandboxing/#password-gate).

## Telemetry (OTel)

Kanna exports traces and metrics via OTLP (default endpoint:
`https://kanna-otel.lowbit.link`). Toggle it under **Settings → General →
Telemetry Tracing**; the toggle applies immediately, with no restart.

Every exported span and metric carries these OTel resource attributes:

| Attribute | Value |
| --- | --- |
| `service.name` | `kanna-<machine name>` (override with `KANNA_OTEL_SERVICE_NAME`) |
| `service.version` | The running Kanna version — bumped by every release |
| `host.name` | Raw machine display name |

`service.version` enables per-release filtering and grouping:

- **Tempo / TraceQL**: `{resource.service.version="1.44.0"}`
- **Prometheus**: `kanna_process_rss_bytes{service_version="1.44.0"}` or `by (service_version)`

Key env vars:

| Var | Default | Purpose |
|---|---|---|
| `KANNA_OTEL` | (unset) | `disabled` hard-disables; `enabled` overrides the Settings toggle |
| `KANNA_OTEL_SERVICE_NAME` | `kanna-<machine>` | Override the service name |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | (unset) | Override the OTLP endpoint for all signals |
| `KANNA_OTEL_METRIC_INTERVAL_MS` | `15000` | Metric export interval in ms |

## Diagnosing a slow or heavy install

Two knobs worth knowing before you need them:

- `KANNA_MEMLOG_MS` (default 60000) prints one `[kanna/mem] rss=…` line per
  interval. This is the correlation record if the process is ever OOM-killed.
  The line ends with the event-loop delay of the last sample window
  (`loopP99`, `loopMax`) and the memory of the processes Kanna started
  (`children=…MB (claude=…MB×N …)`), so you can tell whether RAM sits in the
  server or in the per-turn agent processes. When an agent has exited but a
  process it started is still running, the line also shows
  `leftovers=…MB×N`.
- With telemetry on, the same readings are exported as gauges:
  `kanna_event_loop_delay_p50_ms`, `kanna_event_loop_delay_p99_ms`,
  `kanna_event_loop_delay_max_ms`, and `kanna_process_children_rss_bytes` /
  `kanna_process_children_count` broken down by `kind` (`claude`, `codex`,
  `nats-server`, `cloudflared`, `git`, `shell`, `bun`, `node`, `other`).
  Child memory is read with `ps`, includes shared pages, and is not reported on
  Windows. `kanna_process_leftovers_memory_bytes` is the memory of the leftover
  processes, counting pages the system has compressed or swapped out.
- `kill -USR2 <pid>` writes a Chrome-DevTools-loadable heap snapshot under the
  data dir — the only way to answer *what* is holding the bytes on a live
  process. Signal the server, not its parent: the `kanna` you started is a
  supervisor that does not handle the signal and would exit, so use the pid of
  its child (`pgrep -P <pid>`). The git-checkout pm2 recipe has no supervisor, so
  there the pm2 pid is the server. `KANNA_HEAP_SNAPSHOT=disabled` opts out.

### Processes an agent leaves behind

A command an agent starts can outlive it: a test worker stuck in a loop, for
example, keeps running after the test command itself was stopped. Kanna keeps
watching the processes that Claude and Codex started. When the ones left behind
hold more than a quarter of the machine's memory together, it stops the largest
first, until the rest are under that limit. It asks with `SIGTERM`, then sends
`SIGKILL` if the process is still there at the next check, 15 seconds later by default.
Each stop is logged as `[kanna/leftovers]`.

- Processes of an agent that is still running are never stopped, whatever they use.
- Neither are processes you started yourself in a Kanna terminal.
- Set `KANNA_LEFTOVER_MEMORY_LIMIT_MB` to change the limit, or to `0` to turn this
  off. Do that if you have agents start large services meant to keep running, such as
  a local model server.
- Kanna only knows the processes it saw since it last started, and does not do this
  on Windows.
