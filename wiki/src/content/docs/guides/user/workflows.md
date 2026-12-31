---
title: Common Workflows
description: Patterns for daily Kanna use.
---

## Give risky work its own checkout

Unless the project's [harness](/guides/user/harness-profile/) is set to Workspace,
agents can write anywhere you can, so the cheapest safety measure is a checkout you
are willing to lose. The board flow does this in one gesture:

1. Add a card to the project's [board](/features/boards/)
2. **Start work** on it

Kanna cuts a branch, creates a worktree in `../.kanna-worktrees/<repo>/` named after
the branch, opens a chat rooted there, and moves the
card to the in-progress column. Your main checkout is untouched, and you can run
several cards at once without the agents colliding.

When the work is done the agent moves the card one column forward. Dragging it
to the **done** column is left to you, and that is when Kanna asks what to do
with the worktree — merge, discard, or leave it.

## Plan-then-execute

For changes you want to review before anything runs:

1. Choose **Plan mode** in the composer and send your prompt, or on a Claude chat
   just ask for a plan: the agent enters plan mode by itself
2. The agent proposes a plan and stops for approval
3. Choose **Approve**, **Approve & Clear**, **Suggest Edits** or **Cancel**
4. Once approved, the agent creates one task per step and carries them all out;
   the Tasks card shows the progress

A pending plan waits as long as you need, but only in memory: a
[server restart does not keep it](/features/security-sandboxing/).

## Provider switching mid-chat

If Claude rate-limits, or you want a second opinion, switch to Codex under
**Provider** in the composer's model picker. Previous turns stay unchanged; the new turn runs
against the picked provider.

## Hand a long job off and get it back

For work that will take a while, ask the agent to delegate it in the background.
It calls `delegate_subagent({ run_in_background: true, … })`, ends its turn, and
Kanna re-enters the chat with the result when the subagent finishes — one wake
rather than a polling loop. See [Subagents](/guides/user/subagents/).

For work that should repeat on a clock, use [cron jobs](/features/cron-jobs/).
For work that should repeat until a goal is met, use a [loop](/features/loops/).

## Import sessions you started in the CLI

**Import Claude sessions** on the **Projects** page brings `~/.claude/projects/` sessions
into Kanna with their transcripts. A session Claude Code is still writing to
keeps catching up as it grows.

## Work across several repositories

Mention another project as `@project/<name>` in a message. The agent is told where
it is and can read and edit it along with the chat's own project, in one turn. See
[Chats across projects](/features/multi-project-chats/).

## Drag-and-drop files into the composer

Drop files (text or images) into the composer to attach them to the next turn.
