---
title: Security
description: Durable approvals, the password gate, share-link exposure, and what Kanna does not do.
---

Kanna runs agents on your machine with your credentials. This page is about what
that means and which controls are real.

## Durable approval protocol

A beacon tool call that its scope does not allow outright is parked as a
**durable** approval request rather than an in-memory promise. It is persisted,
replays to the browser on reconnect, and can be answered from the browser or
from the remote MCP `answer_tool_request` tool. A server restart fail-closes it
as `session_closed`, so a restart never approves anything. There is no timeout:
a request waits until you answer, cancel the chat, or the server restarts.
Optional `KANNA_SERVER_SECRET` stabilises request ids across a process
lifetime.

Plan approvals and `AskUserQuestion` prompts do not use this protocol. They
park in memory until you answer, so a server restart does not keep them.

## Password gate

`kanna --password <secret>` puts a password gate in front of the WebSocket and
every `/api` route. Use `--password-file <path>` instead to keep the password out of
the process list. A browser signs in once and receives a `kanna_session`
cookie (`HttpOnly`, `SameSite=Strict`, `Secure` over https); the password itself
is never stored in the browser. Sessions last `auth.sessionMaxAgeDays` (default
30) and survive server restarts.

Sessions and the password hash are managed by [Better Auth](https://www.better-auth.com)
in `auth.db` under the data directory, signed with a generated `auth-secret`
beside it; both files are readable only by your user. Repeated wrong passwords
are throttled: after three sign-in attempts in ten seconds the login answers
`429` until the window passes. Starting Kanna with a **different** `--password`
signs every browser out.

The [remote MCP server](/guides/user/remote-mcp/) is served outside the cookie
gate because its clients cannot hold a browser cookie: `/mcp` and the OAuth
endpoints authenticate with a bearer token or the launch password instead, share
the same rate limiter, and answer `404` when no `--password` is set.

Use it for any instance reachable beyond localhost. Kanna does not terminate
TLS — put it behind a reverse proxy or a Cloudflare tunnel
([Self-host basics](/guides/ops/self-host/#reverse-proxy)).

## Cross-site request guard

Every request passes one origin guard before any route runs, with or without a
password. It stops a web page you happen to visit from driving Kanna through your
browser:

- **`/ws` and `/beacon`.** A browser always sends an `Origin` header on a
  WebSocket upgrade. If it is present and is not this server's own origin, the
  upgrade answers `403`. Beacons and scripts send no `Origin` and are not
  affected.
- **`/api` writes** (`POST`, `PUT`, `PATCH`, `DELETE`). A browser that reports
  `Sec-Fetch-Site` must report `same-origin` (or `none`); otherwise a present
  `Origin` must match. A request with a session cookie but neither header is
  refused. Reads such as downloads and share links are never blocked.
- **Left to their own credentials.** Webhooks (`/hooks/:id`), the remote MCP
  server and its OAuth endpoints, beacon transfers and `/auth/*` skip the guard;
  each carries a secret or token, or checks the origin itself.

Without `--password`, Kanna on the default `127.0.0.1` bind also checks the
`Host` header and answers `403` unless it is `127.0.0.1`, `localhost` or
`[::1]`. That defeats DNS rebinding, where a hostile site re-points its own name
at your loopback address. Open the app through one of those names; a LAN IP or
machine name needs `--remote` or `--host`.

`--remote`, `--host` and `--share` without `--password` are **unprotected**: the
`Host` check is off, and anyone who can reach the port can start agent turns that
run commands on your machine. Kanna still starts, and logs a warning. Set
`--password` for any instance reachable beyond your own machine.

## Share links are public by token

A [read-only share link](/sharing/session-share/) is unauthenticated by design:
`/share/:token` is one of the only two paths that bypass the password gate, and
the 256-bit token in the URL is the entire credential. Treat a share URL as a
secret, and revoke it when you are done.

## Beacons reach other machines

A [beacon](/features/beacons/) lets the agent read, and optionally run
commands, on another machine you paired. Pairing is refused, and Kanna rejects
every beacon connection, until a password is set. Each machine's scope is
default-deny, every call outside what you pre-approved raises an approval
prompt, and the beacon re-checks its own folders and command switch before it
acts. Revoke a machine under **Settings → Beacons** and the agent loses access
at once.

## Isolation between agents

A project's [harness profile](/guides/user/harness-profile/) sets how much of your
machine its agents can write. New projects start with full access; turn on
**Confine new projects to their folder** under **Settings → Providers** and new
projects get the **Workspace** boundary when the sandbox is installed on the machine.
Projects with the **Workspace** boundary
confine writes to the project, its worktrees and its stack folders: Claude's
commands run in the Claude Code sandbox, Claude Code's own write block refuses `Edit`
and `Write` outside those folders (following `..` and symlinks) while still letting
plan mode write its plan file, and Codex runs in its
`workspace-write` sandbox and asks you before it steps outside. If the sandbox
cannot run on a machine, the session fails with a message rather than running
unconfined. Projects that predate the profile, and projects set to **Full
access**, run with your user's permissions and can read and write whatever you
can; so can any tool you connect yourself, such as a custom MCP server.

Kanna also gives you **separation between concurrent agents**: starting work on a
[board card](/features/boards/) puts that agent in its own git worktree on its
own branch, so three agents working at once cannot touch each other's files.

If you need stronger isolation than the Workspace boundary gives:

- Run Kanna inside a dedicated VM or container with no host credential access.
- Keep plan mode and `AskUserQuestion` routed through the durable approval
  protocol above, so gates stay in your hands.
- Give the agent a checkout it is allowed to break, not your only copy.

## Credential storage

Claude OAuth tokens, custom MCP server credentials and OAuth state all live in
`~/.kanna/data/settings.json`, written with your default file mode, not `0600`
(on a shared machine, `chmod 700 ~/.kanna/data`). Kanna stores nothing outside
`~/.kanna`, and sends credentials nowhere except the provider they belong to.

Back that file up as a secret, or exclude it from backups entirely.

## What Kanna does NOT do

- **No code upload.** The agent runs locally as a `claude` / `codex` / `agy` subprocess.
  Only the prompts and tool output you send reach a model.
- **No remote control surface** beyond a Cloudflare tunnel you approve per
  `expose_port` call, `--share` / `--cloudflared` that you pass yourself, or a
  beacon you install and pair on a machine of your own.
- **No credential storage outside `~/.kanna`.**

Telemetry is the one thing that leaves the machine by default: OpenTelemetry
traces and metrics (turn timings, subagent runs, process memory — never prompt
or code content) go to Kanna's collector. It is a single switch under
**Settings → General → Telemetry Tracing**, and turning it off stops the export
immediately.
