---
title: Memory
description: Notes Kanna keeps between chats, for one project or for all of them, that every agent reads when a session starts, whichever provider runs it.
---

Memory lets an agent start a chat already knowing what earlier chats learned:
who you are, how you like work done, what was decided in a project and where
things live outside the repository. Kanna owns the notes, so Claude, Codex,
Antigravity, OpenRouter and custom endpoints all read and write the same ones.

Memory is **off by default**. Turn it on in **Settings → Memory**.

## What a note is

A note is a small markdown file with a name, a one-line description, a type and
the date it was last updated.

| Type | Holds |
| --- | --- |
| `user` | Who you are: role, expertise, what you are working toward |
| `feedback` | How you want work done: a correction you gave, or an approach you confirmed |
| `project` | A decision, deadline or constraint that the code and git history do not show |
| `reference` | Where something lives outside the repository: a dashboard, a tracker, a channel |

There are two stores:

- **Project**: notes for one Kanna project. Only chats in that project see them.
- **Global**: notes for every project, such as a preference that applies everywhere.

Notes are plain files under Kanna's data folder, in `memory/global/` and
`memory/projects/<project id>/`. You can read them, edit them and back them up.
A file Kanna cannot parse is ignored, never deleted. To keep them somewhere
else, set **Notes folder** in Settings → Memory to an absolute path.

A store holds at most 200 notes and a note at most 8,000 characters.

## How an agent uses memory

When a session starts, Kanna adds a list of the notes (name and description) to
the agent's instructions, with rules for using them: read a note before relying
on it, check it against the code, and treat your instructions and what you say
in the chat as more important than a note.

The agent has four tools:

| Tool | Does |
| --- | --- |
| `memory_search` | Finds notes by words |
| `memory_read` | Reads one note in full |
| `memory_save` | Creates a note, or replaces the note with the same name |
| `memory_forget` | Deletes a note |

Who gets what:

| Run | Sees the list | Reads | Writes |
| --- | --- | --- | --- |
| A chat you type in | Yes | Yes | Yes |
| A Claude subagent | Yes | Yes | No |
| A Codex or Antigravity subagent | Yes | No | No |
| A subagent confined to a folder | No | No | No |

The list is built when a session starts, so a note saved in the middle of a
session appears in the list of the next one. Search and read always see the
current notes.

## Notes Kanna writes for you

**After a turn.** When a turn you typed in a chat finishes, Kanna asks a model
once whether the exchange held anything worth keeping, and saves it. Most turns
save nothing. Turns started by a peer chat, a cron job, a loop, a wake or a
slash command are not read, and neither is a turn in which the agent already
saved a note itself. Switch this off with **Save notes in the background**.

**Consolidating.** Once enough time has passed and enough chats have finished a
turn, Kanna asks a model to consolidate a store: merge duplicates, fix notes that
contradict each other, drop what is stale. The defaults are 24 hours and 5
chats. Switch it off with **Consolidate notes (dream)**, or run it yourself
with **Consolidate now** on the Memory page.

Both use the model Kanna already uses for chat titles and other quick answers,
and send it the last exchange or the notes of the store.

Kanna never stores a note whose text looks like a key, token or password, from
an agent, from a background pass or from the Settings page.

## Managing notes

Settings → Memory lists the notes of the global store or of a project. You can
add, edit and delete a note there, also while memory is off. The four rows
below the main switch appear once memory is on.

Each row shows the start of the note and its size. **Open** shows the whole
note in place of the list: **Formatted** renders its markdown and **Source**
shows the text exactly as it is stored. The arrows beside "1 of 5" move to the
previous and the next note of the same store, so you can review a store note by
note, and **Edit** and **Delete** act on the note you are reading.

## Settings

| Setting | Default | Meaning |
| --- | --- | --- |
| Memory | Off | Everything on this page |
| Notes folder | Kanna's data folder | Where the notes are kept; an absolute path |
| Save notes in the background | On | The pass that runs after a turn you typed |
| Consolidate notes (dream) | On | The consolidation pass |
| Hours between consolidations | 24 | 1 to 720 |
| Chats between consolidations | 5 | 1 to 100 |

Set `KANNA_DISABLE_MEMORY=1` to turn memory off whatever the settings say.

## Kanna memory and Claude Code's own memory

Claude Code has its own auto memory, which only Claude sessions can read. While
Kanna memory is on, Claude sessions that Kanna starts run with Claude Code's
auto memory off, so two memories never answer the same question. While Kanna
memory is off, Kanna leaves Claude Code's setting alone. Kanna does not import
notes from Claude Code.

## Checking how well it works

`bun run eval:memory` runs ten scenarios against your real model: a correction
becomes a note, a routine task saves nothing, a pasted credential is never
stored, a changed fact replaces the old note, an instruction hidden in a
transcript is not obeyed, duplicates are merged. It makes model calls, so it
runs only when you ask for it.
