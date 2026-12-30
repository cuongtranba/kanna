<p align="center">
  <img src="assets/icon.png" alt="Kanna" width="80" />
</p>

<h1 align="center">Kanna</h1>

<p align="center">
  <strong>A web UI for the Claude Code, Codex and Antigravity agents, built for long sessions across many projects.</strong>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@cuongtran001/kanna"><img src="https://img.shields.io/npm/v/@cuongtran001/kanna.svg?style=flat&colorA=18181b&colorB=f472b6" alt="npm version" /></a>
  <a href="https://www.npmjs.com/package/@cuongtran001/kanna"><img src="https://img.shields.io/npm/dm/@cuongtran001/kanna.svg?style=flat&colorA=18181b&colorB=f472b6" alt="npm downloads" /></a>
  <a href="https://github.com/cuongtranba/kanna/actions/workflows/test.yml?query=branch%3Amain"><img src="https://github.com/cuongtranba/kanna/actions/workflows/test.yml/badge.svg?branch=main" alt="Tests on main" /></a>
  <a href="https://github.com/cuongtranba/kanna/actions/workflows/e2e.yml"><img src="https://github.com/cuongtranba/kanna/actions/workflows/e2e.yml/badge.svg?branch=main" alt="Browser specs on main" /></a>
  <a href="https://github.com/cuongtranba/kanna/actions/workflows/visual.yml"><img src="https://github.com/cuongtranba/kanna/actions/workflows/visual.yml/badge.svg?event=pull_request" alt="Visual comparison on the latest pull request" /></a>
  <a href="https://github.com/cuongtranba/kanna/actions/workflows/release-please.yml"><img src="https://github.com/cuongtranba/kanna/actions/workflows/release-please.yml/badge.svg?branch=main" alt="Release Please" /></a>
  <a href="https://github.com/cuongtranba/kanna/blob/main/LICENSE"><img src="https://img.shields.io/npm/l/@cuongtran001/kanna.svg?style=flat&colorA=18181b&colorB=f472b6" alt="license" /></a>
</p>

<p align="center">
  <a href="https://kanna-wiki.lowbit.link"><strong>Documentation</strong></a> ·
  <a href="https://kanna-wiki.lowbit.link/getting-started/install/">Install guide</a> ·
  <a href="CHANGELOG.md">Changelog</a>
</p>

<br />

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/screenshot.png" />
    <source media="(prefers-color-scheme: light)" srcset="assets/screenshot-light.png" />
    <img src="assets/screenshot.png" alt="Kanna Home: a composer to start a session, and every session listed with its project and status" width="800" />
  </picture>
</p>

## What Kanna is

Kanna runs on your machine and puts a browser UI in front of the coding agents you already use: the Claude Agent SDK, the Codex app-server, Google's `agy` CLI (Antigravity), OpenRouter models, and any Anthropic-compatible endpoint you register. Every chat belongs to a project, every event is saved to disk, and the UI works on a desktop, a phone, or through a tunnel.

## Quickstart

```bash
npm install -g @cuongtran001/kanna   # or: bun install -g @cuongtran001/kanna
kanna                                # opens http://localhost:3210
```

Add a Claude OAuth token or an OpenRouter key in **Settings → Providers**, or use the login of your `codex` or `agy` CLI, then open a project folder and start a chat. The [install guide](https://kanna-wiki.lowbit.link/getting-started/install/) covers requirements and flags.

## How it fits together

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/diagrams/kanna-architecture-dark.svg" />
    <img src="assets/diagrams/kanna-architecture.svg" alt="Architecture diagram: the Kanna web app talks to a Bun server over WebSocket; its agent coordinator records every event, runs turns on the Claude Agent SDK or the Codex app-server, and those agents edit your project worktree and call your MCP servers and Kanna's own tools." width="900" />
  </picture>
</p>

One process owns everything: a native executable, compiled ahead of time with Bun. The browser sends commands over a WebSocket, the agent coordinator runs each turn on a provider, and every change lands in an append-only event log under `~/.kanna/data`. Refresh the page or restart the server and the chat comes back exactly as it was.

## Features

**Chat with any agent**

- **Claude, Codex, Antigravity and OpenRouter** in one composer, with per-chat model, reasoning effort and context-window controls. [Providers & models](https://kanna-wiki.lowbit.link/features/providers-models/)
- **Custom endpoints**: register any Anthropic-compatible API (GLM, Qwen, Kimi, DeepSeek, MiniMax, a local Ollama) in Settings and pick its models in the composer. [Custom endpoints](https://kanna-wiki.lowbit.link/guides/user/custom-endpoints/)
- **OAuth token pool**: register several Claude tokens and Kanna rotates between them, failing over when one hits a rate limit. [OAuth pool](https://kanna-wiki.lowbit.link/getting-started/oauth-pool-setup/)
- **Live output**: on chats that run on the Claude Agent SDK, thinking, text and tool input stream in as the model writes them, with the reply typed out behind a caret. Codex chats publish their plan as a live task list.
- **Rich transcript**: grouped tool calls, inline diffs, plan-mode approval, mermaid diagrams checked before you see them, and interactive charts, reports and flow diagrams the agent composes ([generative UI](https://kanna-wiki.lowbit.link/features/generative-ui/)).
- **Slash commands everywhere**: `/clear`, `/compact`, `/cron`, plus your local Claude Code skills, on every provider. [Slash commands](https://kanna-wiki.lowbit.link/features/slash-commands/)

**Let it work while you're away**

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/diagrams/kanna-turn-queue-dark.svg" />
    <img src="assets/diagrams/kanna-turn-queue.svg" alt="Fan-in diagram: a typed message, a cron job, a loop wake, a background subagent and a board card all enter one durable per-chat queue, which starts a turn only when the chat is idle and writes its output to the transcript." width="900" />
  </picture>
</p>

- **Subagents**: named agents with their own prompt, provider and model. The main agent delegates, runs them in parallel or in the background, and gets the result back as a new turn. [Subagents](https://kanna-wiki.lowbit.link/guides/user/subagents/)
- **Autonomous loops**: give a goal and a verify command; Kanna works through a durable task list until the check passes and stops on its own. [Loops](https://kanna-wiki.lowbit.link/features/loops/)
- **Cron jobs**: `/cron` schedules a recurring instruction, down to the second, in the same chat or a fresh one. [Cron jobs](https://kanna-wiki.lowbit.link/features/cron-jobs/)
- **Durable queue**: messages, wakes and scheduled runs wait in a per-chat queue that survives a server restart.
- **Background tasks and workflows**: dev servers, long builds and Claude Code workflows show live status, and Kanna keeps their session alive while they run.

**Organize the work**

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/diagrams/kanna-board-card-dark.svg" />
    <img src="assets/diagrams/kanna-board-card.svg" alt="State diagram of a board card: Kanna moves it to In progress on Start work and creates its worktree and chat, the agent advances it one column when the work is verified, and only you move it to Done, which asks whether to merge, discard or keep the worktree." width="900" />
  </picture>
</p>

- **Projects and session tabs**: chats grouped by project with live status, a split-pane workspace where Settings, Inbox, Cron, Workflows, Boards and Webhooks open as tabs beside your chats, a project quick switcher, and one-click import of existing Claude Code sessions. [Projects & sessions](https://kanna-wiki.lowbit.link/features/projects-sessions/)
- **Kanban boards**: *Start work* on a card creates a branch, a git worktree and a chat, so several agents can work at once without touching each other's files. Boards sync with GitHub issues. [Boards](https://kanna-wiki.lowbit.link/features/boards/)
- **Chats across projects**: mention `@project/<name>` and the chat can read and edit that repository too. [Chats across projects](https://kanna-wiki.lowbit.link/features/multi-project-chats/)

**Extend and connect**

- **Your MCP servers** (`stdio`, `http`, `sse`, `ws`, with OAuth 2.1) are available in every chat. [Advanced](https://kanna-wiki.lowbit.link/features/advanced/)
- **Kanna as an MCP server**: Claude Code, Codex, Claude Desktop and ChatGPT can drive Kanna itself over MCP. [Remote MCP](https://kanna-wiki.lowbit.link/guides/user/remote-mcp/)
- **Inbound webhooks**: CI, GitHub or a `curl` call can post a card into a chat, queue a prompt, or start a new chat. [Webhooks](https://kanna-wiki.lowbit.link/guides/user/webhooks/)
- **Inbox**: messages from webhooks and MCP sources become threads that an agent reads first and you answer in one place. [Inbox](https://kanna-wiki.lowbit.link/guides/user/inbox/)
- **Kanna plugins** add sidebar pages, panels and `/` commands, with a server half running in its own process. [Plugins](https://kanna-wiki.lowbit.link/features/plugins/)
- **Beacons** pair another machine you own, so the agent can read files or run commands there within limits you set. [Beacons](https://kanna-wiki.lowbit.link/guides/user/beacons/)
- **Package updates** for installed skills, Claude Code plugins and Codex plugins, checked and applied from Settings. [Package auto-update](https://kanna-wiki.lowbit.link/features/package-auto-update/)

**Run it anywhere**

- **Project boundary**: choose per project whether agents may write outside its folder. [Project harness](https://kanna-wiki.lowbit.link/guides/user/harness-profile/)
- **Password gate**, LAN or Tailscale binding, and Cloudflare tunnels (`--share`, `--cloudflared`), plus an agent tool that exposes a dev server on request. [Self-host](https://kanna-wiki.lowbit.link/guides/ops/self-host/)
- **Read-only share links** to a frozen snapshot of a chat. [Session share](https://kanna-wiki.lowbit.link/sharing/session-share/)
- **Resumable uploads** for multi-gigabyte files, even behind a tunnel's request-size limit.
- **Web push, PWA install, phone layout**, customizable keybindings, and **in-app self-update** under pm2, systemd, Docker or a plain shell. [Self-update](https://kanna-wiki.lowbit.link/guides/ops/self-update/)

## Usage

```bash
kanna                         # localhost only, opens a browser
kanna --port 4000             # custom port
kanna --remote                # bind 0.0.0.0 (LAN, Tailscale)
kanna --password <secret>     # require a password for the app, WebSocket and API
kanna --password-file <path>  # same, without showing the password in the process list
kanna --share                 # temporary public trycloudflare.com URL + terminal QR
kanna --cloudflared <token>   # run a named Cloudflare tunnel
kanna plugin ls               # manage Kanna plugins
```

`kanna --help` lists every flag. State lives in `~/.kanna`; back it up to keep your chat history. Deployment recipes for [pm2](https://kanna-wiki.lowbit.link/guides/ops/pm2/), [systemd](https://kanna-wiki.lowbit.link/guides/ops/systemd/), [Docker](https://kanna-wiki.lowbit.link/guides/ops/docker/) and a [Cloudflare tunnel](https://kanna-wiki.lowbit.link/guides/ops/cloudflare-tunnel/) are in the wiki.

## Development

```bash
git clone https://github.com/cuongtranba/kanna.git && cd kanna
bun install
bun run setup:hooks   # gitleaks + commit-message hooks, once per clone
bun run dev           # Vite client on :5174, server on :5175
bun run check         # lint + types, comments, client build
bun run test          # Vitest via vp test, run under Bun
```

Start with [`CLAUDE.md`](CLAUDE.md) and the [contributing guide](https://kanna-wiki.lowbit.link/guides/contributing/overview/). The server is event-sourced, IO is sealed behind `*.adapter.ts` files, and the lint gates enforce both; the [architecture page](https://kanna-wiki.lowbit.link/guides/contributing/architecture/) explains the shape. Releases are cut by release-please; see [Releasing](https://kanna-wiki.lowbit.link/guides/contributing/releasing/).

## Documentation website

The docs at [kanna-wiki.lowbit.link](https://kanna-wiki.lowbit.link) are built from [`wiki/`](wiki/) in this repo: an Astro Starlight site with its own `package.json`, kept apart from the root build, lint and tests. Every push to `main` that touches `wiki/**` rebuilds it and deploys it to GitHub Pages.

```bash
cd wiki
bun install
bun run dev           # live preview of the docs site
bun run build         # the same build CI deploys
```

Pages live in `wiki/src/content/docs/`. Change a page in the same PR as the behavior it describes.

The [GitHub Wiki](https://github.com/cuongtranba/kanna/wiki) is a generated mirror of the same pages, rewritten from `wiki/` on every push to `main` that touches it. Edit `wiki/`, never the GitHub Wiki: changes made there are overwritten on the next sync. To preview the mirror, run `bun run export:github-wiki <dir>` in `wiki/`.

## Partners

[Undercroft](https://undercroft.lowbit.link) is an open-source, Vietnamese-first data platform (any REST source into an immutable raw lake, Postgres, dbt models and BI) whose MCP endpoint Kanna connects to as an MCP client over OAuth.

## Star History

<a href="https://www.star-history.com/?repos=cuongtranba%2Fkanna&type=date&legend=top-left">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/image?repos=cuongtranba/kanna&type=date&theme=dark&legend=top-left" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/image?repos=cuongtranba/kanna&type=date&legend=top-left" />
   <img alt="Star History Chart" src="https://api.star-history.com/image?repos=cuongtranba/kanna&type=date&legend=top-left" />
 </picture>
</a>

## License

[MIT](LICENSE)
