---
title: Subagents
description: When and how to delegate to subagents.
---

## What is a subagent

A subagent is a named, prompt-shaped specialist that the main agent can delegate to via `mcp__kanna__delegate_subagent`. Each has its own provider, model and system prompt. It works from the main agent's brief plus, depending on its **Context scope**, the chat's last reply or its transcript.

## When the main agent delegates

`@agent/<name>` in chat input is a **hint**, not server-side routing. The main model decides whether to delegate. It calls the MCP tool with `{ subagent_id, prompt }` and, by default, the tool blocks until the run completes. A subagent whose **Trigger** is **Manual** runs only when your message @-mentions it.

## Subagent UI

- **Settings → Subagents:** lists all configured subagents with their description
- **Live activity label:** shows what each running subagent is currently doing
- **Parallel runs:** multiple subagent runs can be in flight in the same turn

## Creating a subagent

1. **Settings → Subagents → Create subagent**
2. Fill in **Name**, **Description** (this is what the main agent reads to decide when to delegate) and **System prompt**, and pick the **Provider** and **Model**
3. Save

The other fields are optional:

- **Context scope:** what the subagent sees of the chat, **Last reply** or **Full transcript**
- **Trigger:** **Auto** lets the main agent delegate on its own; **Manual** needs your @-mention
- **Max turns:** a cap on the agentic turns of one run
- **Working directory** and **Allowed paths** (Claude only): [limit the files it can reach](/guides/user/harness-profile/#subagents-that-are-limited-to-certain-paths)
- **Beacon tools** (Claude only): off by default; lets it use your paired machines, under each [beacon's own approval rules](/features/beacons/)

The same page sets the **Stall timeout** (a run is stopped after this long with no activity, 600 seconds by default) and the **Default loop subagent**, which does the work of a [loop](/features/loops/).

## When a run fails

Runs fail with a machine-readable code, so the reason is never guesswork:

| Code | Meaning |
| --- | --- |
| `LOOP_DETECTED` | The subagent tried to delegate to itself, or to an ancestor in its chain |
| `DEPTH_EXCEEDED` | The chain went deeper than one level: a subagent may delegate to another subagent, but that one may not delegate further |
| `MANUAL_ONLY` | The subagent is manual-trigger and your message did not @-mention it |
| `CAP_EXCEEDED` | Too many live keep-alive sessions for this chat (`KANNA_SUBAGENT_MAX_LIVE`, default 5) |
| `MAX_TURNS` | The run used more tool calls than the subagent's own limit. Claude subagents stop at the limit on their own and complete with the output they have, plus a line saying the run stopped at its turn limit, so they never report this code |
| `TIMEOUT` | The run showed no activity for the whole stall timeout. While a tool call is still running, the run gets 15 more minutes |
| `AUTH_REQUIRED` | The subagent's provider has no usable credentials |
| `PROVIDER_ERROR` | The provider ended the run with an error, for example `Selected model is at capacity`. The message is the provider's own error text; any partial reply stays in the run's transcript and is not returned as a result |
| `INTERRUPTED` | The server restarted while the run was in progress; the run is not resumed |
| `NO_LIVE_SESSION` | A follow-up was sent to a `run_id` whose session is gone (idle-closed, cancelled, or already closed) |

## Delegation modes

The main agent picks how to run a subagent through `delegate_subagent`:

- **Blocking (default):** `delegate_subagent({ subagent_id, prompt })` runs one turn and blocks until the subagent's final reply comes back, which the main agent then synthesizes into its own turn.
- **Keep-alive (multi-turn):** `delegate_subagent({ ..., keep_alive: true })` leaves the subagent's session warm after the first reply. The reply includes a `run_id`. The main agent drives further turns into the **same** warm session with `send_subagent_message({ run_id, prompt })`, and tears it down with `close_subagent({ run_id })`. No re-spawn, no re-trust, warm cache. Claude only: every other provider rejects `keep_alive`.
- **Background:** `delegate_subagent({ ..., run_in_background: true })` launches without blocking the main turn — it returns immediately with `{ status: "async_launched", run_id }`, and the subagent's final reply is delivered back into the chat as a fresh turn when it finishes. The main agent keeps its conversation, except in a chat running a [loop](/features/loops/), where every wake starts with a fresh context. Works for any provider. Mutually exclusive with `keep_alive`.

## Bounds

- `KANNA_SUBAGENT_MAX_LIVE` (default 5) — max concurrent keep-alive processes per chat. Over cap, `keep_alive` delegation fails `CAP_EXCEEDED`.
- `KANNA_SUBAGENT_IDLE_TIMEOUT_MS` (default 300000) — an idle keep-alive session auto-closes after this window; the timer resets on each turn.
- Up to 4 subagent turns run at the same time across the whole server; further ones wait. Cancelling the chat or run closes its live sessions.

Overlapping `send_subagent_message` calls to one keep-alive session run one after another, and each caller gets its own reply.

Claude subagents share their chat's native task list: a subagent's `TaskCreate` and `TaskUpdate` calls land on the same list the main agent reads with `TaskList`, and on the chat's Tasks card. Codex and Antigravity subagents have no native task tools.

Claude subagents can also message other chats and receive replies while they run; Codex and Antigravity subagents cannot. See [Messaging between chats](/guides/user/peer-messaging/#subagents).
