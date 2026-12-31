---
id: adr-20261231-shared-folder-runs
c3-seal: 98fa6c8f9729313919ce452c2c5a2267cc47ba05560e76413d573d646ada446a
title: shared-folder-runs
type: adr
goal: Let runs that share a working folder work at the same time, limited only by slots, provider limits and quota, and warn the user in every chat whose folder another chat is working in.
status: done
date: "2026-12-31"
---

## Goal

Let runs that share a working folder work at the same time, limited only by slots, provider limits and quota, and warn the user in every chat whose folder another chat is working in.

## Context

adr-20261229-run-environments decided that two runs never work in one folder. In use this made scheduled runs of one project wait for hours behind an unrelated run of the same project while slots were free, and it held back old chats, forked chats, projects without git and parallel subagents, which have no worktree of their own. It also protected less than it promised: the scheduler knows the folder a run starts in, not the folders an agent changes to. Giving cron runs and forks their own worktree does not solve it: a worktree lacks the uncommitted files a scheduled run needs and a spawning cron job would leave one behind on every run, and a Claude session is tied to the folder it was started in.

## Decision

This replaces the one-folder rule of adr-20261229-run-environments; the rest of that ADR stands. planRuns no longer compares folders and the folder\_busy wait reason is gone. A run still carries its folder, because runsSnapshot derives from the running runs which other chats work in the same folder and sends their ids as sharesFolderWith on each running row. Nothing about sharing is stored, so it ends when the other run ends. The chat shows a warning above the composer that names the other chat. New chats in a git project still get their own worktree by default, and a subagent that edits files beside another is told to use one.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-251 | component | The plan of runs drops the folder hold and the runs topic reports shared folders | c3-251#n16980@v1:sha256:b5dcfe51090d4879575dd395608627f17a3bea511a6497574158d0bc250797fa | rule-strong-typing: the wait reasons stay a closed union and the new field is typed in the shared snapshot |

## Alternatives Considered

| Alternative | Rejected because |
| --- | --- |
| Keep the hold for automatic runs only | Scheduled runs are the ones that waited for hours |
| A worktree for every cron run and fork | Uncommitted files are missing, worktrees pile up, and a moved Claude session can lose its context |
| Allow sharing without a warning | The user could not tell why files change under a chat |

## Risks

| Risk | Mitigation | Verification |
| --- | --- | --- |
| Two agents overwrite each other's files or switch each other's branch | A warning in both chats, and worktrees by default for new chats and on request for subagents | bun run test src/server/run-scheduler |

## Verification

| Check | Result |
| --- | --- |
| bun run test src/server/run-scheduler | Runs in one folder start together, and each chat names the other until it stops |
