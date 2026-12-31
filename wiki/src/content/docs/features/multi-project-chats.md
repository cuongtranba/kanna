---
title: Chats across projects
description: Mention another project in a chat so the agent can read and edit it too — what each provider can reach, where instructions come from, and the limits.
---

A chat belongs to one project, but a change often does not stay in one. Type
`@project/` in the composer and pick another saved project, and the agent can
read and edit that project as well, in the same chat. Use it when a change
touches the API and the web client and you do not want two chats juggling it.

## Add a project to a chat

Mention the project anywhere in a message, for example
`regenerate the client in @project/web`. When you send it, Kanna adds that
project's saved folder to the chat, and it stays there for the rest of the chat.
You can mention several projects, in one message or over time.

Each project in the chat has a **role**:

| Role | Meaning |
| --- | --- |
| `primary` | The chat's own project, and its working directory. It never moves. |
| `additional` | A project you mentioned, which the chat can also read and write. |

The name is the project's folder name. When two saved projects share a folder
name, the picker puts the parent folder in front of both, such as
`@project/work-api` and `@project/personal-api`. A name Kanna does not
recognise, or a project whose folder is missing, adds nothing.

## What each provider can reach

Every provider gets the same `## Projects in this chat` block in its system
prompt, naming each project's title, role and path. What differs is how the
filesystem access is granted:

| Provider | Reach |
| --- | --- |
| Claude | Every folder in the chat, via the SDK's `additionalDirectories`. |
| OpenRouter | Same as Claude — it runs the SDK path. |
| Codex | The session declares one working directory (the primary). With full access it can still reach the other folders **by absolute path**. |

### Each project's `CLAUDE.md` is loaded

Claude Code does not read an additional folder's memory files by default, so a
chat could write a project while knowing none of its conventions. Kanna sets
`CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD=1` on any session that has
additional folders, which loads each one's `CLAUDE.md`, `.claude/CLAUDE.md`,
`.claude/rules/*.md` and `CLAUDE.local.md`.

This costs context on every turn, so it happens only when the chat has additional
folders; a single-project chat is unchanged. Set `KANNA_STACK_MEMORY=disabled` to
turn it off.

## Where instructions come from

A turn's system prompt carries up to three layers, broadest first:

1. **Workspace instructions** — one global setting, edited in Settings →
   Instructions. Applies everywhere.
2. **Project instructions** — one block per project in the chat, each headed with
   that project's title. Edited from the project's menu in the sidebar's
   **By project** view → **Edit instructions**. *(e.g. "never edit `generated/` by hand")*
3. **Projects in this chat** — the title, role and path listing above, when there
   is more than one.

A project's instructions apply to any chat that can write it. Subagents inherit
all of it too, except when a subagent is path-restricted — one that cannot reach
every folder is not told every folder's rules.

Each block is capped at the same length as the global setting, and a blank
value clears it.

## Autonomous loops

A loop armed from a chat runs in **that chat's** working directory. On a chat
started from a board card that is the card's worktree, not the project's
registered checkout — so the verify command runs against the tree the agent is
editing, and parallel workers' branches merge back into it. Pass
`workdir` to `setup_loop` only to point a loop at a *different* tree; it must
still be the project's checkout or a worktree of it.

## Known limitations

- A mention adds the project's saved folder, not a worktree of it. To keep the
  work on its own branch, create a worktree yourself, add that worktree as a
  project, and mention it instead.
- The `/` command and skill picker is scoped to the primary project, so skills
  committed in an additional project do not appear.
- A loop is scoped to one repository, so a single loop cannot drive a goal that
  spans several projects.
