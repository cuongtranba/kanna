---
name: kanna-debug
description: Reads a Kanna chat's on-disk transcript and event logs to establish what actually happened in a session. Use whenever a chat/session id appears (a UUID like `ab06e5ab-6f15-42ab-b630-fbb7abfe7640`), or the user says "debug this session", "what happened in chat X", "the chat got stuck", "this session crashed", "why did the tool fail", "the turn never finished", "it says running forever", "the loop stopped waking", "the cron job never fired", "my queued message vanished", "it cleared context on its own", or reports a wrong model or billing hitting the API instead of the subscription. Also use when debugging Kanna server behavior (event store, agent loop, tool callbacks, auto-continue), since the transcript records every tool call, its result, and where the error surfaced. Reach for it before theorizing about a session. Not for an ordinary stack trace or a log from another program, which is not a Kanna transcript.
user-invocable: false
---

# Kanna debug — read the chat transcript

Kanna persists every chat to a per-chat JSONL transcript on disk. When the user gives you a session/chat id and asks why something happened, that file is the source of truth: it records every user message, every assistant response, every tool call and its result, in order. Read it before you guess.

## Where transcripts live

Kanna stores transcripts under its data dir:

- Production runtime: `~/.kanna/data/transcripts/<chatId>.jsonl`
- Dev runtime (`KANNA_RUNTIME_PROFILE=dev`, as `bun run dev` sets it): `~/.kanna-dev/data/transcripts/<chatId>.jsonl`

The `<chatId>` is the UUID the user pastes. Try the prod path first; fall back to dev. If both miss, list the directory and grep — chat ids can collide with old / archived sessions and the user may have copied a partial id.

```bash
# Resolve path, prefer prod
TRANSCRIPT="$HOME/.kanna/data/transcripts/<chatId>.jsonl"
[ -f "$TRANSCRIPT" ] || TRANSCRIPT="$HOME/.kanna-dev/data/transcripts/<chatId>.jsonl"
[ -f "$TRANSCRIPT" ] || ls ~/.kanna/data/transcripts/ ~/.kanna-dev/data/transcripts/ 2>/dev/null | grep <partial-id>
```

## Step 1 — summarize first, then drill in

Transcripts get big fast (hundreds of tool calls = tens of MB). Reading the raw file blindly burns context. Run the bundled summarizer first; it produces a compact timeline of every entry with tool name, status, and a short preview. Only after you know which entry is interesting should you `jq` the original line for full detail.

```bash
python3 .claude/skills/kanna-debug/scripts/summarize_transcript.py "$TRANSCRIPT"
```

(Path is relative to the repo root. From another cwd, use the absolute path — the
script does not have to run from the skill directory.)

Flags (all optional):

- `--kinds tool_call,tool_result,user_prompt` — filter to specific entry kinds
- `--tool Bash,Edit` — filter tool calls to specific tools
- `--errors-only` — show only failed tool results
- `--last N` — show only the final N entries (useful for "what crashed at the end")
- `--around <_id>` — show 5 entries before/after a specific entry id

## Step 2 — pull the full payload for entries that matter

The summarizer prints each entry's `_id`. Use `jq` to retrieve the full JSON, which carries the raw SDK payload in `debugRaw`:

```bash
jq -c 'select(._id == "<entry-id>")' "$TRANSCRIPT"
```

For a tool call, the interesting fields are `tool.toolName`, `tool.input`, and the matching `tool_result.content` / `isError`. For an assistant message, `text` is what the model said. The `debugRaw` field is the unparsed frame the SDK emitted — useful when you suspect the parser dropped data.

## Entry shapes

Each line is one JSON object. Common fields: `_id` (uuid), `createdAt` (epoch ms), `kind`, plus kind-specific fields.

| kind            | key fields                                                             | meaning                                  |
|-----------------|------------------------------------------------------------------------|------------------------------------------|
| `system_init`   | `provider`, `model`, `tools[]`, `mcpServers[]`, `debugRaw`             | start of each turn: model + tools        |
| `account_info`  | `accountInfo.tokenSource`, `accountInfo.apiProvider`                   | which OAuth token / billing path         |
| `user_prompt`   | `content`, `attachments[]`                                             | what the human typed                     |
| `assistant_text`| `text`                                                                 | model's visible reply                    |
| `tool_call`     | `tool.toolName`, `tool.toolId`, `tool.input`                           | model invoked a tool                     |
| `tool_result`   | `toolId`, `content`, `isError`                                         | tool returned (`isError: true` = failed) |

Pair `tool_call.tool.toolId` with `tool_result.toolId` to match a call to its result.

## What to look for, by symptom

- **"Session got stuck / hung"** → check the last `tool_call` without a matching `tool_result`. The agent is waiting on something that never returned. For a beacon tool, cross-check `tool-requests.jsonl` for a pending durable approval; for `AskUserQuestion` / `ExitPlanMode`, check `turns.jsonl` for a `chat_tool_pending` with no matching `chat_tool_resolved`.
- **"Tool failed"** → `--errors-only` lists every `isError: true`. The `content` field has the error string the SDK surfaced.
- **"Model did the wrong thing"** → read the `user_prompt` then the next 1-2 `assistant_text` and `tool_call` entries. Often the prompt was ambiguous or an attachment was missing.
- **"Permission denied / approval loop"** → find the beacon tool call (`mcp__kanna__*`) and look at the result content; the durable approval protocol writes a deny reason there. Other tools do not go through it.
- **"Billing went to API not subscription"** → check the `system_init.debugRaw.apiKeySource` (where the SDK found its credential; `none` means no API key) and the `account_info.tokenSource` (for example `CLAUDE_CODE_OAUTH_TOKEN` for an OAuth-pool token).
- **"Wrong model / unexpected model switch"** → the SDK writes a `system_init` for every turn, so many lines are normal; compare `model` between consecutive ones to find the turn that switched.
- **"The loop stopped waking"** → an armed loop should always hold exactly one pending wake: a running subagent, a queued message, or an active turn. Find which one is missing. Look for the last `loop_run_outcome` and whether an `auto_continue_accepted` followed it — a gap between them is a wake lost to a crash mid-delivery, which boot recovery is supposed to re-emit.
- **"A cron job never ran / ran but nothing happened"** → a fired run should produce a `cron_run_outcome`. Runs that finish unattributed stay `running` forever, so later ticks either heal them as `orphaned` or skip them as `previous_run_active`. The tell is `turn_finished` events present with no `cron_run_outcome {ok: true}` anywhere.
- **"My queued message vanished"** → a queued message is released when its turn is recorded, not when it is dequeued. A restart in that window is recovered at boot; a message that is simply gone with the chat idle is the case worth reporting.
- **"It cleared context by itself"** → `context_cleared` entries are expected on background-subagent deliveries to an armed loop and on `/clear`; an un-armed chat's delivery appends none. Several in a row with no delivery between them is not.

## A chat driven over remote MCP (ChatGPT, Claude Desktop, Codex)

A message sent through `/mcp` is stamped by the server with an `origin` and every tool call is logged, so "who sent this, and did the client retry?" is answerable from two files:

- `user_prompt.origin` in the transcript: `{kind: "remote_mcp", clientId, clientName?, via: "oauth" | "password", tool, callId}`. A prompt typed in the app has no `origin`. The same field sits on a queued message in `queued-messages.jsonl`.
- `<dataDir>/remote-mcp-calls.jsonl` (rotated to `.1` at 10 MiB), one JSON object per tool call: `at`, `callId`, `tool`, `clientId`, `clientName?`, `via`, `era` (`modern` is 2026-07-28, `legacy` is 2025), `durationMs`, `outcome` (`ok`, `error`, `duplicate`), `error?`, `chatId?`, `projectId?`, `args` (secrets redacted, strings cut to 500 characters).

```bash
LOG="$HOME/.kanna/data/remote-mcp-calls.jsonl"
jq -c 'select(.chatId=="<chatId>") | [.at,.tool,.outcome,.durationMs,.clientId,.callId]' "$LOG" "$LOG.1" 2>/dev/null
jq -c 'select(.tool=="send_message") | [.at,.clientId,.chatId,.outcome,(.args.content|.[0:40])]' "$LOG" | tail -20
```

Correlate with `callId`: the id on the transcript's `user_prompt.origin` is the audit record of the call that created it. Duplicates look like the same `clientId` calling `send_message` with the same `args.content` seconds apart. `outcome: "duplicate"` means the guard recognised the repeat and dispatched nothing; two `ok` records with different `chatId`s mean it did not. Long waits show as a large `durationMs`; a call that ended in `error` right after a wait usually means the client's connection was closed first (Bun closes a silent response after 10 seconds unless the route held it open, a tunnel after 125).

## Step 3 — connect to the server-side event log if needed

The transcript is the model-facing view. Server-side events (chat lifecycle, tool-request decisions, push notifications) live in sibling files:

- `~/.kanna/data/turns.jsonl` — turn events per chat
- `~/.kanna/data/schedules.jsonl` — loop, auto-continue and cron events (`loop_*`, `auto_continue_*`, `cron_*`)
- `~/.kanna/data/queued-messages.jsonl` — queued messages, added and removed
- `~/.kanna/data/tool-requests.jsonl` — durable approval requests from beacon tools
- `~/.kanna/data/chats.jsonl` — chat create/rename/archive
- `~/.kanna/data/chat-tasks.jsonl` — `native_task_*` events (Kanna's read-only observations of the chat's native Claude task list) since the last snapshot; retired `chat_task_*` lines in an old log are skipped on replay. The native list itself is `~/.claude/tasks/kanna-<chatId>/<id>.json`
- `~/.kanna/data/snapshot.json` — periodic full state

Filter any of these by `chatId`:

```bash
jq -c 'select(.chatId == "<chatId>")' ~/.kanna/data/turns.jsonl
```

Cross-referencing a tool_call's `createdAt` with the matching `tool-requests.jsonl` entry tells you whether the user approved, denied, or a server restart closed the request (`session_closed`). Only beacon tools write there, and no request times out.

## Why this matters

Without the transcript you are guessing. With it you can say exactly: "at 11:03:42 the model called Bash with `npm test`, the matching tool_result came back `isError: true` 40 s later, then assistant_text said 'I cannot proceed' and the chat went idle." That precision is what makes Kanna bug reports actionable instead of "it didn't work".
