---
title: Remote MCP server
description: Let Claude Code, Codex, Claude Desktop and ChatGPT drive Kanna over MCP — setup per client, how sign-in works, the tools they get, and the security notes.
---

Kanna can act as a **Model Context Protocol (MCP) server**. Once it is on, other
agents and apps — Claude Code, Codex, Claude Desktop and claude.ai, ChatGPT —
can list your projects, send prompts, answer tool requests, move board cards,
read git state and change settings, using the same commands the web UI uses.
Open browsers keep updating, because every action runs through the same server
code as a click in the UI.

The endpoint is `<your Kanna URL>/mcp`.

## Requirements

- **Start Kanna with `--password`.** Without a password the remote MCP server is
  off and `/mcp` answers `404`.
- **For Claude Desktop, claude.ai and ChatGPT, a public https URL.** Those apps
  connect from the vendor's servers, so Kanna must be reachable from the
  internet over https: use a Cloudflare tunnel or `--share`
  ([Self-host basics](/guides/ops/self-host/#reverse-proxy)). Claude Code and
  Codex can use `http://127.0.0.1:<port>` on the same machine.

## Settings page

Open **Settings → Remote MCP**.

- **Remote MCP server** switches the whole surface on or off. Off answers `404`
  on `/mcp`, the sign-in pages and the OAuth endpoints.
- **Public URL** is the address clients use: an https URL, or http on localhost.
  Kanna keeps only the origin (scheme, host and port). The OAuth issuer and the
  MCP resource are derived from it, so set it to the URL your clients actually
  open. Leave it empty to use the loopback address. If you open Settings through
  an https address while it is empty, Kanna warns that clients would be sent to
  loopback and offers a **Use https://your-host** button that saves the address
  you are on. Kanna never guesses this from request headers.
- **Connect a client** shows a copy-ready snippet for each client below, with the
  endpoint filled in. The snippets never contain your password; they use the
  placeholder `<your Kanna password>`.

## Connect a client

### Claude Code

```bash
claude mcp add --transport http kanna https://kanna.example.com/mcp --header "Authorization: Bearer <your Kanna password>"
```

Or add it without the header, run `/mcp` inside Claude Code and choose
**Authenticate** to sign in with OAuth.

### Codex

Add to `~/.codex/config.toml` and export your password as `KANNA_PASSWORD`:

```toml
[mcp_servers.kanna]
url = "https://kanna.example.com/mcp"
bearer_token_env_var = "KANNA_PASSWORD"
```

For OAuth instead, drop `bearer_token_env_var` and run `codex mcp login kanna`.

### Claude Desktop and claude.ai

**Settings → Connectors → Add custom connector**, URL
`https://kanna.example.com/mcp`. Either add the request header
`Authorization: Bearer <your Kanna password>`, or leave it empty to sign in with
OAuth. The URL must be https and reachable from the internet.

### ChatGPT

Open [ChatGPT Plugins](https://chatgpt.com/plugins), select the plus button, then
**Add custom MCP server**. Choose **Server URL**, enter
`https://kanna.example.com/mcp`, and choose **OAuth** as the authentication;
the default **Advanced OAuth settings** work as they are. ChatGPT supports OAuth
only. The URL must be https and reachable from the internet, and **Public URL**
in Settings must be set to that same address. Custom MCP servers are limited by
ChatGPT plan; see OpenAI's
[Connect to ChatGPT](https://developers.openai.com/plugins/deploy/connect-chatgpt)
guide.

ChatGPT speaks MCP protocol revision `2026-07-28`, which Kanna 1.74 and later
serve. An older Kanna answers its first request with `400` and ChatGPT reports
"Some app settings were rejected".

## How sign-in works

- **Password header.** The client sends your launch password as a bearer token.
  Kanna signs in once through its normal password check and reuses that session
  for later calls. Kanna never stores the password; Better Auth keeps only its hash
  and applies the same check and the same rate limiter as the login page.
- **OAuth.** The client discovers Kanna's authorization server, registers itself,
  and opens a Kanna page in your browser. You enter your password on
  `/oauth/login`, then choose **Allow** or **Deny** on `/oauth/consent`. The client
  receives a short-lived access token (one hour) and a refresh token (30 days)
  bound to the `/mcp` resource.

## What the client can do

Two generic tools reach the web UI's commands: `kanna_commands` lists every
command with its parameters as a JSON Schema and a risk level (`read`, `write`,
`destructive` or `local`), and `kanna_command` runs one. `kanna_read` reads any
subscription snapshot. The typed tools below cover the common flows.

Every capability of the web UI is reachable except the few listed here, and each
of them has a stated reason in code. A CI gate keeps this page, the command
registry and the HTTP route inventory in step.

| Left out of `kanna_command` | Why |
| --- | --- |
| `push.*` (`subscribe`, `unsubscribe`, `identifyDevice`, `test`, `setProjectMute`, `setChatMute`, `setFocusedChat`) | Web push state belongs to one browser: it keys on the service-worker device identity and the socket that is viewing a chat, and a remote client has neither |
| `chat.setDraftProtection` | Draft protection is state of one browser socket, so the command would protect nothing for a remote client |
| `webhooks.*` (`create`, `update`, `delete`, `rotateSecret`) | A webhook secret is a credential that a hook accepts, so managing webhooks stays in the browser UI |
| `project.setHarness` | It can lift the boundary that confines a project's agents, so only the local UI may change it. See [Project harness](/guides/user/harness-profile/) |
| `project.route` | It finds the project for a message typed on Home without one. A remote client reads `list_projects` and names the project itself |

The browser also makes a few plain HTTP requests. They are not commands, and
their MCP counterpart is:

| Browser request | Remote client |
| --- | --- |
| Resumable upload at `/api/projects/:projectId/uploads/tus` | `upload_attachment` |
| File bytes at `/api/projects/:projectId/files/*/content` and `/api/projects/:projectId/uploads/:storedName/content` | `read_project_file`; a stored upload is the project file `.kanna/uploads/<name>` |
| `/api/inbox/proposals/approve`, the Send button of an inbox push notification | The `inbox.approveProposal` command, through `kanna_command`; the route runs the same approval |
| Path autocomplete, deleting an unsent upload, listing and reloading plugins | The `project.listPaths`, `upload.delete`, `plugins.list` and `plugins.reload` commands, through `kanna_command` |
| `/auth/status`, `/auth/login`, `/auth/logout` | None: the MCP endpoint has its own bearer token or OAuth sign-in |
| `/api/share/:token` | None: it is the public read-only page of a shared chat; read chats with `get_chat` or `kanna_read` |
| `/api/local-file` | None: it serves any absolute path on the host, which stays out of scope for a remote client; `read_project_file` reads files inside a project |
| `/api/plugins/:pluginId/client.js` | None: it is code a browser runs; manage plugins with `plugins.list` and `plugins.reload` |
| `/ws` | None: it is the transport that carries the commands, which `kanna_command` runs directly |

| Area | Tools |
| --- | --- |
| Generic | `ping`, `kanna_commands`, `kanna_command`, `kanna_read` |
| Projects | `list_projects`, `open_project`, `create_project`, `list_chats`, `search`, `fetch` |
| Chats | `create_chat`, `get_chat`, `send_message`, `wait_for_chat`, `enqueue_message`, `get_operation`, `wait_for_operation`, `cancel_operation`, `cancel_chat`, `rename_chat`, `archive_chat`, `unarchive_chat`, `fork_chat`, `delete_chat` |
| Tool requests | `list_pending_tool_requests`, `answer_tool_request`, `respond_tool` |
| Git | `get_git_status`, `commit_changes`, `list_branches`, `checkout_branch`, `sync_branch` |
| Boards | `list_boards`, `get_board`, `create_card`, `move_card`, `comment_card`, `start_work_on_card` |
| Cron | `list_cron_jobs`, `pause_cron_job`, `resume_cron_job`, `remove_cron_job` |
| Settings | `read_app_settings`, `patch_app_settings`, `list_subagents`, `list_installed_packages`, `check_package_updates` |
| Observability | `list_workflows`, `get_workflow_run`, `get_subagent_run`, `get_subagent_run_entries`, `get_background_task_output` |
| Files | `upload_attachment`, `read_project_file` |
| System | `get_update_status`, `server_info`, `wait_for_events` |

`send_message` starts a turn and waits for it. If the chat stops at
`waiting_for_user`, the reply lists the pending tool requests; answer them with
`answer_tool_request` or `respond_tool`. The server also publishes the resources
`kanna://projects`, `kanna://chats/{chatId}`, `kanna://boards/{boardId}` and
`kanna://events` (see [Following events](#following-events)), and
sends the client written instructions on how to use the chat tools.

Secrets never leave Kanna through the MCP endpoint, whichever tool you use:
`read_app_settings`, `patch_app_settings`, `kanna_read` with the `app-settings`
topic and `kanna_command` with the settings commands all mask Claude OAuth tokens,
custom MCP server environment and header values, MCP OAuth tokens and the LLM
provider API key. The masked entries keep their shape, so a client can still see
that a token exists. Values you ask for on purpose, such as a share link or a
beacon pairing code, are returned as they are.

## Long turns, progress and waiting

A turn can run for many minutes, so `send_message` does not hold the connection
open for the whole turn. It waits up to `timeoutSeconds` (default 45) and then
answers with what it has:

| Field | Meaning |
| --- | --- |
| `done` | `true` when the turn has finished. `false` means it is still running, queued or waiting for you |
| `assistantText`, `activity` | The reply so far and up to 20 recent entries (tool calls, text) |
| `cursor` | A position in the chat. Pass it to `wait_for_chat` to get only what is newer |
| `queued`, `queuedMessageId` | The chat was busy, so the message waits behind the running turn |
| `next` | A plain instruction for the client, such as "call `wait_for_chat`, do not send again" |

`wait_for_chat` follows a chat without sending anything and returns the same
shape; call it repeatedly until `done` is `true`. A client that sends a progress
token also receives `notifications/progress` while Kanna waits, which keeps the
connection alive. Without progress, one call waits at most 100 seconds, which is
below the idle limits of Bun (10 seconds by default, raised to 130 seconds for
`/mcp`) and of a Cloudflare tunnel (125 seconds); a shorter wait is reported in
`timeoutClamp`. Clients on the 2025 protocol revisions keep the connection open
with SSE pings and may wait up to 600 seconds.

## Following one piece of work

`send_message` and `enqueue_message` return an `operationId` (`op.<chatId>.<callId>`) that names exactly the work that call started. A retried call with the same `idempotencyKey` returns the original `operationId`, so one request is one operation however often a client repeats it.

| Tool | What it does |
| --- | --- |
| `wait_for_operation` | Long-polls one operation and returns when its status changes, it finishes or it needs input. Works in every client, because it needs no push channel |
| `get_operation` | Reads the operation now |
| `cancel_operation` | Cancels only that operation: a queued one leaves the queue, a running one stops its turn, a finished one stays as it is |

`status` is `queued`, `working`, `input_required` (the reply lists `pendingToolRequests`), `completed`, `failed` or `cancelled`. A cancelled or failed operation may carry a `reason` (`interrupted` when the turn was cancelled or cut by a restart, `turn_failed` when the turn ended in an error), and a finished one may carry `resultText`. Unlike `wait_for_chat`, which reports a chat as idle after a cancel, an operation stays `cancelled`. Kanna reads the state from the transcript, so it survives a restart; an operation cancelled while still queued leaves no record, and `get_operation` then answers that it was not found.

## Following events

A client does not have to poll to learn that something happened. Kanna keeps a
feed of the last 2000 events and tells a listening client when it changes.

**Push (protocol 2026-07-28).** Open a `subscriptions/listen` stream whose
filter names the resources you care about:

```json
{ "resourceSubscriptions": ["kanna://events", "kanna://chats/<chatId>"] }
```

Kanna sends `notifications/resources/updated` for `kanna://events` whenever a
new event arrives, and for `kanna://chats/<chatId>` when the event belongs to
that chat. The notification carries no data; read the resource to see what
changed. Nothing is sent while the remote MCP server is turned off in Settings.

**Read the feed.** `kanna://events` returns the latest page. To continue from a
position, read `kanna://events?after=<cursor>` with the cursor exactly as you
received it. Both return:

```json
{
  "cursor": "<bootId>:<seq>",
  "reset": false,
  "dropped": 0,
  "events": [
    {
      "seq": 3,
      "envelope": {
        "v": 1,
        "id": "…",
        "subject": "kanna.chat.toolPending",
        "ts": 1794034865053,
        "source": { "kind": "store", "log": "turns" },
        "direction": "internal",
        "idempotencyKey": "store:chat_tool_pending:question-1:1794034865053",
        "chatId": "…",
        "projectId": "…",
        "payload": { "type": "chat_tool_pending", "toolUseId": "question-1", "toolKind": "ask_user_question" }
      }
    }
  ]
}
```

| Field | Meaning |
| --- | --- |
| `cursor` | Where you are. Read again with `?after=<cursor>` to receive only newer events; right after a read it returns nothing new |
| `reset` | `true` when the cursor belongs to another run of Kanna (it restarted) or is not a cursor at all. The events are then the latest page, not a continuation, so re-read state with `get_chat` or `list_chats` |
| `dropped` | How many events were pushed out of the 2000-event window before you read them. Anything above `0` means you missed events; re-read state |
| `events` | `{ seq, envelope }` entries, oldest first, at most 100 per read. `envelope.chatId` and `envelope.projectId` say where it happened |

`payload` is the Kanna event that produced the envelope; for example
`turn_started` carries the run configuration and `chat_tool_pending` carries the
questions. The feed holds only these subjects, and nothing else ever enters it:

| Subject | When |
| --- | --- |
| `kanna.turn.started`, `kanna.turn.finished`, `kanna.turn.failed`, `kanna.turn.cancelled` | A chat turn changes state |
| `kanna.chat.created` | A chat was created |
| `kanna.chat.toolPending`, `kanna.chat.toolResolved` | An `AskUserQuestion` or plan approval is waiting for an answer, or was answered, interrupted or superseded; answer it with `answer_tool_request` or `respond_tool` |
| `kanna.cron.runStarted`, `kanna.cron.runOutcome`, `kanna.cron.runSkipped` | A scheduled run fired, finished or was skipped |

Transcript text, tool output, inbox, webhook and MCP source messages are never in
the feed, and secret-looking values in a payload (keys, tokens, passwords) are
replaced with `[redacted]`. The feed lives in memory: a restart empties it and
changes the cursor, which is what `reset` reports.

**No push? Long-poll.** Clients on the 2025 protocol revisions, or any client
that cannot hold a listen stream, call `wait_for_events` with `after` set to the
last cursor and `timeoutSeconds` (default 45, at most 100). It returns the same
`{ cursor, reset, dropped, events }` as soon as an event arrives, or an empty
`events` list when the time runs out. Without `after` it waits for the next
event from now. Call it again with the returned `cursor` to keep following.

## Notifications by MCP Events (poll, push and webhook)

A client that speaks MCP Events on protocol 2026-07-28 can ask Kanna to tell it when work finishes instead of polling a chat. Kanna serves Events through the extension in the MCP SDK (`io.modelcontextprotocol/events`), advertised by `server/discover`; a 2025-era `initialize` does not advertise it. Claude Code 2.1.349 and later (with `CLAUDE_CODE_EXPERIMENTAL_MCP_EVENTS=1`) subscribes by poll or push, and ChatGPT Work chats and dots subscribe by webhook.

**Delivery modes.** Every event offers all three:

| Mode | Method | How events arrive |
| --- | --- | --- |
| poll | `events/poll` | The client asks again after `nextPollMs`, passing the cursor it was given |
| push | `events/stream` | Kanna streams events on the open `/mcp` response, with heartbeats |
| webhook | `events/subscribe` and `events/unsubscribe` | Kanna posts a signed event to the client's https callback |

Subscriptions belong to the client that made them (its OAuth client id, or the launch password), so two clients polling the same arguments each receive every event.

| Event | Fires when | Arguments | Payload |
| --- | --- | --- | --- |
| `kanna.operation.updated` | One operation needs input, completes, fails or is cancelled. A queued message removed before it ran reports `cancelled` with reason `dequeued` | `operationId` (required) | `operationId`, `chatId`, `status`, `reason` when there is one, `updatedAt` |
| `kanna.chat.updated` | A chat's turn starts (`working`), finishes (`completed`), fails (`failed`), is cancelled (`cancelled`) or waits for an answer (`input_required`) | `chatId` and `projectId`, both optional; omit both for every chat | `chatId`, `projectId` when known, `status` |

`events/list` returns both events with their JSON Schemas and delivery modes. A payload carries ids and a status only, never transcript text, tool input or error text, so a prompt injected into a chat cannot ride out through an event. Read `get_operation` or `get_chat` for details. Subscribing to an operation that has already finished or is waiting for input delivers that state once. `kanna.operation.updated` is checked every 5 seconds and resumes from a client's cursor; `kanna.chat.updated` is delivered as it happens and is not replayed after a disconnect or a restart.

**Webhook security.**

- The callback must be an absolute `https` URL. Before a subscription is active, Kanna posts a signed verification challenge and requires the endpoint to answer `2xx` with the same challenge; an endpoint that does not is refused with error `-32027` and a `reason` such as `challenge_failed`, `timeout`, `tls_error` or `connection_refused` (also given for an address Kanna will not send to).
- Kanna sends only to public addresses. It resolves the host name on every attempt, refuses it unless every address is publicly routable (no loopback, private, link-local, carrier-grade NAT, documentation or multicast ranges, in IPv4 or IPv6), connects to the address it checked and still verifies the certificate for the host name.
- Redirects are never followed and responses are read up to 64 KiB.
- Every delivery is signed with Standard Webhooks: `webhook-id` names the delivery and stays the same across its retries, `webhook-timestamp` is the time of that attempt in unix seconds, and `webhook-signature` is `v1,` plus the base64 HMAC-SHA256 of `id.timestamp.body` with the key from the `whsec_` secret. The body carries the event's `eventId`, and `X-MCP-Subscription-Id` names the subscription. When a client changes its secret, Kanna signs with both the new and the old one during a grace period.
- A failed delivery is retried after 5 seconds, 30 seconds, 2 minutes and 10 minutes, each attempt with a fresh timestamp and signature. A `410` or `413` answer ends the attempts.
- Subscriptions last up to 24 hours and the client refreshes them by subscribing again. They are stored with their secrets in `remote-mcp-event-subscriptions.json` in the data directory with mode 0600, survive a restart, and deliver only while the remote MCP server is enabled in Settings. After a restart Kanna resumes every stored operation subscription and delivers what changed while it was down. A subscription file Kanna cannot read is ignored, and clients subscribe again on their next refresh.
- `events/unsubscribe` answers `{}`, or `notFound` (`-32023`) when the subscription does not exist.

**How each client learns that work finished.**

| Client | How |
| --- | --- |
| ChatGPT Work chats and dots | Subscribes to `kanna.operation.updated` or `kanna.chat.updated` and receives a webhook |
| Claude Code with MCP events on | Subscribes to `kanna.operation.updated` or `kanna.chat.updated` by poll or push |
| Claude Desktop and claude.ai | Calls `wait_for_operation` with the `operationId`, or listens on `kanna://chats/<chatId>` and reads it after each update |
| Claude Code without MCP events | Calls `wait_for_operation`, or listens on `kanna://events` |
| Any client without a push channel | Calls `wait_for_operation` again after each timeout, or `get_operation` |

## Skills

Besides tools and resources, `/mcp` serves the Agent Skills on this machine through the MCP skills extension (`io.modelcontextprotocol/skills`). A client that supports it, such as one built on the SDK's `SkillsClient`, lists them with `skills/list`, reads each file with `resources/read` and lists a skill's folder with `resources/directory/read`. The server declares `directoryRead`, and the `kanna://` resources above keep working beside it.

Skills appear under `skill://`, grouped by where they come from:

| URI | Where it comes from |
| --- | --- |
| `skill://personal/<skill>/SKILL.md` | `~/.claude/skills` |
| `skill://plugins/<plugin>/<skill>/SKILL.md` | Enabled Claude plugins |
| `skill://projects/<projectId>/<skill>/SKILL.md` | The `.claude/skills` of each project that is not hidden or deleted |

A personal or plugin skill is listed once, not once per project. Every file carries its size and sha256 digest, which a client can check. Names are made URI-safe, and if two skills would share a name in one group the first is kept and the other is skipped.

The skill list reloads at most every 30 seconds, when the next request arrives, and clients are told when it changed. A skill folder is read through the SDK's folder reader. The folder itself may be a symlink, as with skills linked in from `~/.agents/skills`, but the reader refuses symlinks and `..` paths inside it. A skill over 512 files or 16 MiB is still listed, but clients that follow the extension, Kanna among them, decline to load it.

A skill whose `SKILL.md` frontmatter is not valid YAML is left out of the list. The usual cause is an unquoted `description` that contains `: `. Claude Code accepts that, but the extension does not, so wrap the value in quotes.

A client signed in with your password or an OAuth token can read every skill on the list, so keep secrets out of skill files.

## Duplicate protection

Retrying `send_message` never starts the same work twice:

- **`idempotencyKey`.** Pass a stable string per user request. A repeat with the
  same key within 30 minutes returns the original chat with `duplicate: true`.
- **Identical requests in flight.** Without a key, a message with the same
  client, destination (chat or project) and text is not dispatched again while
  the first one is still running, waiting for you, or queued. Kanna follows the
  original instead and says so in `next`. Once the first turn has finished, the
  same words are a new request.
- `enqueue_message` and `kanna_command` with `chat.send` or `message.enqueue`
  follow the same rule.

A message sent to a busy chat is queued. If the running turn fails, Kanna does
not start the queued message by itself; the result says so and names
`message.dequeue` to clear it.

## Where a message came from

A message sent over MCP is marked in the transcript as "via MCP · client name",
with the client id, tool and call id in the tooltip. Kanna sets the mark itself
from the authenticated connection; a browser cannot claim it. Board cards, comments
and moves made through MCP are attributed to an "MCP client" and, like agent
writes, are not pushed to a connected tracker unless the binding allows agent
pushes.

Every tool call is also appended to `remote-mcp-calls.jsonl` in the Kanna data
directory (`~/.kanna/data/` by default), one JSON object per line, rotated to
`remote-mcp-calls.jsonl.1` at 10 MiB. A record holds the time, `callId`, tool,
`clientId`, `clientName`, `via` (`oauth` or `password`), protocol era, duration,
`outcome` (`ok`, `error` or `duplicate`), the chat and project ids and the
arguments with secrets removed and long text cut to 500 characters. The
`callId` matches the call id on the transcript mark, so a chat can be traced back
to the exact tool call and a retry loop shows up as repeated records from one
client.

Agents that Kanna runs can also message each other chat to chat; see [Messaging between chats](/guides/user/peer-messaging/).

## Security notes

- **A client with your password or an OAuth token can do what you can do** in the
  UI, including deleting chats and running commands in your projects. Only
  approve clients you trust, and use **Deny** on the consent page otherwise.
- **Rate limiting.** Wrong passwords are throttled — three attempts in ten seconds,
  then `429` with a `Retry-After` header — whether they arrive at the login page,
  the OAuth sign-in page or as a bearer token. Client registration and token
  requests have their own per-address limits, keyed on the real connection
  address; a client-supplied address header is ignored.
- **Fail closed.** No password, or the setting off, means `404` — never a
  half-open endpoint.
- **No MCP sessions.** `/mcp` serves protocol revision `2026-07-28` and the
  2025 revisions statelessly: every request is authorized on its own, Kanna keeps
  no per-client MCP state, and restarting Kanna interrupts only requests in flight.
- **To disable it**, switch **Remote MCP server** off in Settings, or start Kanna
  without `--password`.
- See [Security & sandboxing](/features/security-sandboxing/) for how the password
  gate works in general.
