---
id: c3-1
c3-version: 4
c3-seal: 52b2a2d7df91bfdd07a494fe1216b761cee8035abdf3abc222dc54a55e169b89
title: Client
type: container
boundary: app
parent: c3-0
goal: 'Render the chat experience: hydrate transcripts, accept input, drive sidebar/settings, and stay synchronized with server state via WebSocket subscriptions.'
---

# client

## Goal

Render the chat experience: hydrate transcripts, accept input, drive sidebar/settings, and stay synchronized with server state via WebSocket subscriptions.

## Responsibilities

- Own the browser-side state surface (Zustand stores, React context, URL routing).
- Subscribe to server snapshots over WebSocket and diff them into the local view model.
- Render hydrated transcripts including provider-agnostic tool calls, plan-mode prompts, and diffs.
- Accept user input: chat composer, provider/model switches, settings, drag-to-reorder projects, terminal keystrokes.
- Degrade gracefully when the socket drops or auth is required.

## Components

| ID | Name | Category | Status | Goal Contribution |
| --- | --- | --- | --- | --- |
| c3-101 | socket-client | foundation | active | Single WS transport + typed envelope dispatch |
| c3-102 | state-stores | foundation | active | UI-local state via per-concern Zustand stores |
| c3-103 | ui-primitives | foundation | active | Radix + shadcn primitives used by every feature |
| c3-110 | app-shell | feature | active | Router, central state hook, socket wiring |
| c3-111 | sidebar | feature | active | Sessions and By project views with drag-order + status dots |
| c3-112 | chat-page | feature | active | Chat route shell composing transcript + input + terminal |
| c3-113 | transcript | feature | active | Virtualized hydrated transcript list |
| c3-114 | messages-renderer | feature | active | Per-kind renderers for transcript entries |
| c3-115 | chat-ui-chrome | feature | active | Composer + provider/model/effort pickers |
| c3-116 | settings-page | feature | active | Preferences, keybindings, provider keys, notifications |
| c3-117 | local-projects-page | feature | active | List + open locally discovered projects |
| c3-118 | terminal-workspace | feature | active | Embedded xterm panel with layout persistence |
| c3-104 | pane-layout | foundation | active | Own the user-editable pane tree: the split/close/move/focus algebra, its persistence as one workspace shared by every project, and the resizable renderer the chat route composes. |
| c3-119 | boards-ui | feature | active | Render a project's boards as a live workspace tab — drag cards, edit a card in a drawer, edit the card schema, drive a sync binding, and start work on a card. |
| c3-120 | cron-ui | feature | active | Render the cron feature in the client: six transcript cards for cron entries, the per-chat Cron Jobs footer panel, and the global /cron page across all projects. |
| c3-121 | plugins-ui | feature | active | Render what plugins contribute to the running app — sidebar entries that open plugin pages, chat-footer panels and slash-picker prompts — each isolated so one bad plugin cannot take the shell down. |
| c3-122 | stacks-ui | feature | active | Render stacks in the sidebar: create one, edit its projects and instructions, start a chat on it, and read what is running across it. |
| c3-123 | genui-ui | feature | active | Render kanna-ui fences in the transcript as validated interactive views, run their local and Kanna actions, and hand agent actions back after the user confirms. |
| c3-124 | remote-mcp-ui | feature | active | Show the Remote MCP settings page where the owner turns the server on or off, sets its public URL and copies per-client setup snippets. |
| c3-125 | webhooks-ui | feature | active | Render the inbound webhook feature in the client: a Webhooks page opened as a workspace pane tab, the one-time secret dialog, and the transcript card for each delivery. |
| c3-126 | inbox-ui | feature | active | Give the user one page where inbound threads and attention items are read, the agent's verdict and draft are reviewed, and a reply or instruction is sent, and make a thread that needs them reach them through a toast, the sidebar badge, the window title and a push notification. |
