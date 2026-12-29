---
id: c3-2
c3-version: 4
c3-seal: a8a87c424f266494edcd03e7017c374244b96ca0911666ad3338a0b4caff05fe
title: Server
type: container
boundary: service
parent: c3-0
goal: 'Run the local Bun backend: serve HTTP+WebSocket on localhost, coordinate agent turns across the Claude, Codex, Antigravity, OpenRouter and custom-endpoint providers, persist events, and broadcast derived read models.'
---

## Goal

Run the local Bun backend: serve HTTP+WebSocket on localhost, coordinate agent turns across the Claude, Codex, Antigravity, OpenRouter and custom-endpoint providers, persist events, and broadcast derived read models.

## Responsibilities

- Own the authoritative event log and derived read models; every state mutation lands as a JSONL event first.
- Accept WebSocket subscriptions and commands; push fresh snapshots on every change.
- Drive multi-provider agent turns (Claude Agent SDK, which also serves OpenRouter and custom endpoints; Codex App Server; Antigravity over ACP) through a single coordinator.
- Host the in-process MCP server for the `mcp__kanna__*` tool surface and gate beacon tool calls through a durable approval protocol.
- Detect rate-limit / auth-error turn endings and auto-resume the chat at the right wake-up moment without user intervention.
- Discover local projects, manage terminals and uploads, operate share tunnels.
- Gate network access (auth), supervise its own CLI lifecycle, and refuse to leave localhost unless explicitly asked.

## Components

| ID | Name | Category | Status | Goal Contribution |
| --- | --- | --- | --- | --- |
| c3-201 | cli-entry | foundation | active | CLI parsing, supervisor, browser launcher |
| c3-202 | http-ws-server | foundation | active | HTTP + WS + static serving |
| c3-203 | auth | foundation | active | Password + session cookie gating |
| c3-204 | paths-config | foundation | active | Project path, .kanna folder and subagent-root resolution, plus the machine name |
| c3-205 | events-schema | foundation | active | Typed event unions for the log |
| c3-206 | event-store | foundation | active | Append-only JSONL + replay + snapshot compaction |
| c3-207 | read-models | foundation | active | Derived views from event state |
| c3-208 | ws-router | foundation | active | WS subscribe/command multiplexer |
| c3-209 | process-utils | foundation | active | Shared process lifecycle helpers |
| c3-210 | agent-coordinator | feature | active | Multi-provider turn orchestration |
| c3-211 | codex-app-server | feature | active | Codex App Server JSON-RPC adapter |
| c3-212 | provider-catalog | feature | active | Provider/model/effort normalization |
| c3-213 | quick-response | feature | active | Structured helper queries: configured OpenAI-compatible provider, then Claude Haiku, then Codex |
| c3-214 | discovery | feature | active | Auto-discover local Claude + Codex projects |
| c3-215 | diff-store | feature | active | Per-checkout git state, diffs, and branch and commit operations |
| c3-216 | terminal-manager | feature | active | PTY sessions for embedded terminal |
| c3-217 | uploads | feature | active | File upload handling |
| c3-218 | share | feature | active | Cloudflare quick + named tunnels + QR |
| c3-219 | update-manager | feature | active | Version checks and installs through an npm or git strategy |
| c3-220 | restart | feature | active | In-place server relaunch |
| c3-221 | external-open | feature | active | Open local files and folders in external apps |
| c3-222 | keybindings | feature | active | Persist user keybindings |
| c3-223 | cloudflare-tunnel | feature | active | Expose local ports the agent proposes through cloudflared quick tunnels |
| c3-224 | oauth-token-pool | feature | active | Multi-account OAuth token pool: per-chat reservation, rate-limit/auth-error rotation, refusal classifier |
| c3-226 | kanna-mcp-host | feature | active | In-process MCP server + durable approval protocol for beacon tools + path-deny |
| c3-227 | auto-continue |  | active | Detect rate-limit / auth-error endings, schedule retries, replay queued prompts |
| c3-228 | session-share | feature | active | Mint read-only share tokens for chats; serve frozen snapshots at /api/share/:token without auth |
| c3-229 | workflow-status |  | active | Disk-watch sidecar read-model for Claude workflow runs; WorkflowRegistry + WorkflowsSnapshot WS topic |
| c3-230 | openrouter-models | feature | active | Tool-capable OpenRouter model catalog: HTTPS fetch + parse + TTL cache; feeds the composer model picker via settings.listOpenRouterModels RPC |
| c3-231 | local-catalog | feature | active | Scan local Claude skills + slash commands (user, project, plugin) and serve them on the project-commands topic so the composer / picker mirrors Claude Code |
| c3-232 | boards | feature | active | Persist boards, project them to subscribers, turn a card into an isolated worktree-branch-chat, reconcile a bound tracker, and expose the board to the agent as a work queue. |
| c3-233 | cron-scheduler | feature | active | Run armed cron jobs: dispatch /cron commands into durable events, keep recurring timers, fire inline and spawn runs, record outcomes, and project the per-chat and global cron read models. |
| c3-234 | observability |  | active | Own the server's process- and turn-level observability: the pure instrument facade domain code calls, the single adapter that exports it, and the alert rules that turn the exported fleet data into a GitHub ticket. |
| c3-235 | secret-scanning | feature | active | Block a credential from reaching the repository, at the commit and again at the merge, using one pinned scanner and one shared configuration so the local and CI verdicts cannot disagree. |
| c3-236 | architecture-budget | feature | active | Hold every structural-defect population in the codebase at or below a recorded pin, so a pull request that makes a filed architecture issue worse fails CI instead of merging unobserved. |
| c3-237 | package-autoupdate | feature | active | Detect and apply updates for the three package kinds Kanna installs (skill, claude-plugin, codex-plugin), serialized and deferred while any chat is busy. |
| c3-238 | plugin-system | feature | active | Run third-party plugins for Kanna: compile a plugin directory to two bundles, run its server half as a subprocess speaking typed RPC over a unix socket, keep a bounded log ring per plugin, and expose one service that the HTTP routes, the CLI and the MCP authoring tools all drive. |
| c3-239 | chat-project-bindings | feature | active | Bind several project checkouts into one chat, and resolve those bindings into the roots a turn may reach and the instruction blocks its prompt must carry. |
| c3-240 | genui | feature | active | Resolve generative UI datasets from workspace files and MCP tools under the chat's authorization, and ask the model once to fix an invalid view. |
| c3-241 | beacon-daemon | feature | active | Run a user-authorized companion daemon on the user's own machine that dials out to Kanna and executes scoped file and shell requests. |
| c3-242 | remote-mcp | feature | active | Serve Kanna to external MCP clients (Claude Code, Codex, Claude Desktop, ChatGPT) over an authenticated Streamable HTTP endpoint at /mcp, with Better Auth acting as the OAuth 2.1 authorization server. |
| c3-243 | webhooks | feature | active | Accept inbound webhooks from external systems and turn each authenticated delivery into a card, a queued prompt, or a new chat, without widening the session-cookie boundary or leaking the hook secrets. |
| c3-244 | push-notifications | feature | active | Tell a user's subscribed browsers when a chat needs them, failed, or finished, without notifying for a chat they are already looking at or for work that is still running in the background. |
| c3-245 | docs-site | feature | active | Keep wiki/src/content/docs as the single place Kanna's user and operator docs are written, and publish it to two generated outputs, the Starlight site and the repository's GitHub Wiki, so neither output can drift from the source. |
| c3-246 | service-bus | feature | active | Publish every durable fact the server records on one in-process service bus, so that the inbox, notifications and an optional external mirror read a single stream instead of each tapping the EventStore and the registries separately. |
| c3-247 | inbox | feature | active | Turn every inbound message Kanna receives, from a webhook or an MCP source, into a conversation thread the user can read, have pre-handled by an agent in its own chat, and answer from one place, while every other bus event is kept as a browsable activity record. |
| c3-248 | mcp-sources | feature | active | Let Kanna itself hold a long-lived connection to a user-configured MCP server and turn the messages that server exposes, by resource subscription or by polling a list tool, into inbox threads, so a conversation that happens on another service reaches the user and their agent without the model having to poll. |
| c3-249 | peer-messaging | feature | active | Let an agent in one Kanna chat message an agent in another chat, in any project on this server, with the sender stamped by the server and the target protected by fixed guardrails. |
| c3-250 | antigravity-acp | feature | active | Drive Google's agy CLI over the Agent Client Protocol on stdio: boot, run turns, translate ACP session updates into coordinator-friendly transcript entries, and expose Kanna's peer tools to agy through a token-gated loopback MCP endpoint. |
| c3-251 | run-environments | feature | active | Decide which run works, where and when: admit turns and subagent runs to the slots of a run environment, tell every other run why it waits, and carry out runs in Claude cloud through a watched git branch. |
| c3-252 | memory | feature | active | Give every agent Kanna runs, on any provider, notes that survive between chats: a project store and a global store that Kanna owns, reads into the instructions, lets the agent edit through tools, and keeps current with background model calls. |
