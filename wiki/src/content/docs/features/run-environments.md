---
title: Run environments
description: Choose how many agents work at once, which providers may run, and send a Claude Code run to Claude cloud so it does not use this machine.
---

Every run in Kanna works in a **run environment**: a place where agents run,
with a number of **slots**. A slot is held by one run while it works, whichever
provider it uses. When no slot is free, the next run waits in line and Kanna
says why. Open **Settings → Agents → Run environments** to see what is running,
what is waiting, and to change the numbers.

There are two environments. **This machine** is always there. **Claude cloud**
appears after you choose **Add environment**.

## Turning an environment off and choosing the default

One environment is the **default**: a chat runs there unless you choose another
one for it in the composer. **This machine** is the default until you change it.
Open an environment with **Configure** and choose **Make default** to move the
default, for example to send every new Claude Code chat to Claude cloud while
you test it.

**Use this environment** turns an environment off or on. While it is off:

- it is not offered in the composer, and with one environment left the composer
  shows no choice at all;
- a chat that chose it runs in the default environment from its next run;
- its slots, limits and variables are kept, so turning it on again restores them.

Work in progress is not interrupted. The default environment is always on: make
another environment the default before you turn it off or remove it. Subagents
still run on this machine, whichever environment is the default.

A chat whose provider cannot run in the default environment, such as Codex with
Claude cloud as the default, waits and says so. Choose **This machine** for it in
the composer.

## Slots

| Setting | Default | What it does |
| --- | --- | --- |
| Run slots | 3 | How many runs work here at once. 1 or more, with no upper limit. |
| Slots kept for your chats | 1 | Only a message you type can use these. Between 0 and one less than the slots. |
| Slot limit, per provider | 3 | How many shared slots one provider can hold. |
| Allowed, per provider | On | Turn a provider off and its runs wait instead of starting here. |
| Warm processes | 4 | Claude processes kept in memory, working or idle. Never fewer than the slots. |

OpenRouter and custom endpoints run through Claude Code, so they count against
its limit.

A message you type takes a shared slot when one is free and its provider is
under its limit. Otherwise it takes a kept slot, and otherwise it waits ahead of
every automatic run. Loops, scheduled runs, subagents, webhooks and board runs
only use shared slots.

A run that asks for your approval, or asks you a question, **gives its slot
back**. Once you answer, it goes first in line.

## Why a run waits

- Every slot it may use is taken.
- Its provider is at its limit, or is not allowed in that environment.
- Its provider reached its quota, or the percentage where you pause automatic
  runs. Kanna shows the start time when the provider reports it.

A run never waits because another run works in its folder.

The line survives a restart of Kanna.

## Working folder

With **One worktree per run**, a new chat in a git project works in a worktree
of its own, so chats in one project can work side by side. A worktree starts
from the last commit: uncommitted files and ignored folders such as
`node_modules` are not in it. Kanna does not delete worktrees. Scheduled runs
and webhook chats stay in the project folder, and so does a project in a
subfolder that is not committed yet.

With **The project folder**, chats share the folder and work at the same time.

Chats that share a folder can overwrite each other's files or switch each
other's branch. While another chat works in the same folder, a warning above the
composer of both chats names it. The warning goes away when the other chat stops.
Kanna does not prevent the conflict: use a worktree per chat for work that edits
the same files.

## Environment variables

Variables are set for every run on this machine, or for one provider. A name
that looks like a secret (`..._TOKEN`, `..._KEY` and similar) is treated as one:
Kanna never sends its value back to the browser or to MCP clients. Type a new
value to replace it. The agent itself can read every variable of its run.

## Provider quota

The table shows the usage each provider reports. **Not reported** means the
provider gives no figure; Kanna does not estimate one. Loops, scheduled runs and
subagents pause at the percentage you set. Chats you type in continue until the
provider refuses.

## Claude cloud

A cloud run works on Anthropic's servers in a Claude Code session. No agent
process stays on this machine while it works.

You need:

- the Claude Code CLI signed in with a Claude account that can use cloud
  sessions;
- a project whose `origin` is a GitHub repository that account can reach;
- a chat that uses Claude Code. Codex and Antigravity have no cloud here.

Choose **Claude cloud** in the composer, or **Run in Claude cloud** on a waiting
run. Kanna pushes a task branch, starts the session, and then watches the branch
with short `git` calls. While the session works, Kanna also reads its messages
from Claude every few seconds, so what the agent says and the tools it runs
appear in the chat a few seconds after they happen. When the run is done, its
answer, commits and changes appear in the chat. The bar above the composer links
to the session in Claude.

- Starting a cloud run marks the repository as trusted in the Claude Code CLI,
  which otherwise asks first. The CLI remembers this, so it also applies when you
  run `claude` there yourself: the project's settings can then run hooks and
  pre-approve tools without asking. Use Claude cloud only for repositories you
  trust.
- When the session needs a decision from you, Kanna shows its question with
  buttons, as for a run on this machine. Your answer continues the same session.
  The question stays open when Kanna restarts. A scheduled run does not ask: it
  ends and says in the chat what it needs.
- When the session asks for permission, for example to delete a routine, you
  answer in Kanna and do not have to open Claude. A cloud session cannot run
  with permissions bypassed, so Kanna follows the rule it has for agents on this
  machine. Where those run without asking, which is the default, Kanna allows
  the prompt for you and names it in the chat. Where they must ask (Kanna runs
  as root outside a sandbox), the prompt waits in the chat with **Allow** and
  **Deny**. A question the session asks you is never answered for you. When you
  answer a prompt in Claude instead, its card in Kanna closes. A scheduled run
  that would have to ask is denied.
- A follow-up message continues the same session.
- You can also continue in Claude. A message you type in the session on
  claude.ai appears in the chat, marked **sent in Claude**, followed by
  everything the session does next. While a run is open it arrives within a few
  seconds. While the chat is idle, Kanna looks every 15 seconds for ten minutes
  after the last activity, then once a minute, and stops after a day until you
  send a message from Kanna. A question that waits in Kanna closes when you
  answer it by typing in Claude. A turn you start in Claude ends in Kanna when
  the session ends its turn.
- **Continue here** brings the branch and the conversation back to this machine,
  in a worktree.
- The choice stays with the chat until you change it, or until that environment
  is turned off or removed.
- Only commits go to the cloud. Uncommitted changes and your environment
  variables do not.
- Files you attach to a message do go to the cloud. Kanna pushes them to a
  branch of their own on GitHub, named `kanna/cloud-files-…`, and the session
  fetches them from there. Everyone who can read the repository can read that
  branch, so do not attach private files to a cloud run in a public repository.
  Kanna says so in the chat and deletes the branch when the run ends. GitHub can
  keep a deleted commit reachable by its id for some time.
- **Stop** asks the session to stop; no documented command ends it at once, so
  it can still finish the step it is on.
- Cloud runs use the quota of the account signed in to the CLI, not the OAuth
  token pool.
- To read the session's messages and permission prompts, and to answer a
  prompt, Kanna uses the sign-in the Claude Code CLI stores on this machine and
  sends it only to `api.anthropic.com`. Claude does not document this way of
  reading a session, so an update of Claude can stop it. When it stops, or
  Claude refuses this machine, the chat says why once, and the run still ends
  with its answer, commits and changes. A prompt Kanna can no longer read or
  answer waits in Claude, as before. Text arrives one whole
  message at a time, not letter by letter.
