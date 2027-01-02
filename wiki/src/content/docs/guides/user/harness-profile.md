---
title: Project harness — boundary and defaults
description: Choose what agents in a project may write, whether they can reach the network, which prompt sections they load, and the defaults new chats start with.
---

Each project has a **harness profile**. Switch the sidebar to **By project** and
open it from the project's menu: **Harness**. It decides what the agents in that project may touch and
what they are told about the work. A change applies to the next turn; a running
session is restarted when the boundary changes, so an old session never keeps
wider access than the new setting allows.

## Which projects get which boundary

| Project | Boundary |
| --- | --- |
| Created after the harness profile shipped, with **Confine new projects to their folder** on (Settings → Providers) and the Claude sandbox installed | **Workspace** |
| Created after the harness profile shipped, with that setting off (the default) or no sandbox on the machine | **Full access**. Kanna checks for the sandbox when it creates the project: on Linux it needs `bubblewrap` and `socat`, and native Windows has none. |
| Created earlier, with no profile | **Full access**, exactly as before. Kanna does not migrate them. |
| Any project you switch | Whatever you choose in the dialog |

The setting only decides the boundary of projects created after you turn it on. It never changes an existing project. Hiding a project and opening its folder again keeps the profile it had.

## The profile

| Setting | Choices | Effect |
| --- | --- | --- |
| Boundary | Workspace, Full access | Workspace confines writes to the project, its worktrees and the other projects you add to the chat. Full access is the older behaviour: agents can write anywhere you can. |
| Network | Open, Allowlist | With Workspace only. An allowlist limits which domains the agent's commands and `WebFetch` can reach. |
| Identity | Coding, General | General swaps the opening line about being a coding agent for a neutral one, for projects that are not code. |
| Prompt sections | Generative UI, Mermaid diagrams, Workflow resume rule | Each one you switch off removes its rules from the prompt and stops its end-of-turn check. The `KANNA_GENUI` and `KANNA_MERMAID_GUARD` switches still turn a feature off everywhere. |
| Defaults for new chats | Model and effort for Claude, Codex and Antigravity | A new chat in the project starts on them, including one you start by typing in the home composer. A model or effort you pick in the composer for that message wins over them. |
| Unattended time budget | Minutes, or none | Cron jobs and loops in the project use it when they set no budget of their own. |

## What Workspace enforces

### Claude

- Commands run in the Claude Code sandbox, which can write only to the project,
  its Kanna worktrees, the chat's checkout and the other projects you add to the chat. A command
  cannot ask to run outside the sandbox.
- Kanna gives Claude Code those folders as the session's working directories and
  turns on its own write block (`permissions.blockWritesOutsideWorkingDirectories`),
  so `Edit`, `Write` and `NotebookEdit` are refused outside them. It follows
  `..` and symlinks, so a link inside the project that leads elsewhere does not
  open a way out. The refusal comes from Claude Code and names the folders that
  are allowed.
- The files Claude Code keeps for the session are still writable: plan mode
  writes its plan file and the project's auto memory keeps working. Claude Code
  settings files are refused even inside the project, because one could lift the
  block.
- Claude starts in `acceptEdits` instead of `bypassPermissions`. Plan mode and
  `AskUserQuestion` work as before.
- If this machine cannot run the sandbox, the session does not start and the chat
  says so. It never falls back to full access. On Linux install `bubblewrap` and
  `socat`; native Windows has no sandbox, so a Workspace project cannot run
  Claude there until you switch it to Full access.
- With an allowlist, Claude's commands may reach only the listed domains, and
  `WebFetch` is refused for any other host. Write a domain as `github.com` or
  `*.npmjs.org`.

### Codex

- The thread runs in Codex's `workspace-write` sandbox with the same folders
  writable, and with approvals on request.
- When Codex wants to step outside the sandbox, Kanna shows the request in the
  chat as a question with **Allow once**, **Allow for this session** and **Deny**,
  and waits. Nothing is approved on its own, and any answer that is not an
  approval declines.
- Codex cannot filter by domain. With an allowlist its sandbox gets no network at
  all.

### Antigravity

Antigravity approves every request itself, so Kanna refuses to start it in a
Workspace project and says why. Use Claude or Codex there, or switch the project
to Full access.

### What the boundary does not cover

Tools you connect yourself, such as custom MCP servers, run as their own
processes with your permissions. [Beacons](/features/beacons/) keep their own
scope. The boundary limits the agent's built-in file tools and commands.

## Subagents that are limited to certain paths

A [subagent](/guides/user/subagents/) with allowed paths gets the normal Claude
tools back, inside a sandbox that can write only those paths. The sandbox also
keeps its commands from reading your home directory outside those paths, though
it still lets them read system locations elsewhere on disk. The file check
covers `Read`, `Glob` and `Grep` for the whole machine, so those tools can read
only the allowed paths. This holds whatever the project's boundary is. Such a subagent cannot delegate further, so a
child run cannot escape its paths, and it gets no `LSP` or `Monitor` tool,
which the check cannot see.

## Switching to Full access

The dialog warns you when you move a Workspace project to Full access: agents in
that project can then write anywhere on the machine, including files outside the
project. The setting can be changed only from Kanna's own UI, not through the
[remote MCP server](/guides/user/remote-mcp/).
