---
id: adr-20261229-run-environments
c3-seal: 203e9cfec6b77a85470420616efdaca59d26f4885c80ca53cc70af1abb1ce64d
title: run-environments
type: adr
goal: 'Give Kanna run environments: a place where agents run, with a number of run slots shared by every provider, so the owner decides how much works at once on the machine and can send a run to Claude cloud where it executes with no agent process left on the machine. One scheduler decides which run starts, on which slot, and tells every other run why it waits.'
status: proposed
date: "2026-12-29"
---

## Goal

Give Kanna run environments: a place where agents run, with a number of run slots shared by every provider, so the owner decides how much works at once on the machine and can send a run to Claude cloud where it executes with no agent process left on the machine. One scheduler decides which run starts, on which slot, and tells every other run why it waits.

## Context

Nothing bounds how many turns run at once today. AgentCoordinator (c3-210) starts a turn for any idle chat, SubagentOrchestrator keeps its own permit pool of four, and claudeDriver.lifecycle.maxConcurrent caps resident Claude processes with LRU eviction, which limits memory but not work. Loops, cron jobs, webhooks, boards and peer messages all start runs beside the chats the user types in, so the machine runs out of resources and the user's own message competes with automation. Quota is read for display only.

A spike on 2026-12-29 with claude 2.1.358 and the CLI login ran a real cloud round trip through documented commands only. claude --cloud "task" refuses to run without a terminal and works under a pseudo-terminal: it returned a session id and URL in 4.4 s and exited by itself. The session cloned the repository, committed and pushed to the branch it was told to use, and git ls-remote saw the commit about 20 s later while no agent process for it existed locally. Git trailers on the final commit (Kanna-Run-Id, Kanna-Run-Status, Kanna-Run-Summary) parsed back with git log. claude -p "text" --cloud ID sends a follow-up without a terminal, and claude -p "/context" --teleport ID creates a local resumable session with no model turn. A second session told to do something impossible returned status blocked on an empty commit. codex cloud exec exists in codex-cli 0.172.0 and answered that no cloud environments are available for this workspace, so a Codex round trip could not be run and Codex has no cloud capability. The SDK createSessionsWatch call is alpha and needs the account access token from the caller, so it is not used. No documented command stops a cloud session.

## Decision

A run occupies a slot of an environment, not of a provider. planRuns in src/server/run-scheduler/plan-runs.ts is a pure function from environments, running runs, waiting runs, quota readings and the time to the runs that start and a reason for each run that does not. Order in line is answered runs, then typed messages, then automatic runs, each by arrival. A run held back by its provider, folder or quota never holds back the run behind it.

Slot occupancy is derived from the turns and subagent runs that are actually live, never counted up and down. A crash, a cancel, a failed spawn or a lost cloud session therefore frees its slot by no longer being live. Only the slot class (shared or kept) is remembered, and it is dropped with the run. The waiting line for chats is the durable queued-message list that already survives a restart; each queued message records its run origin. Waiting subagent runs and answered approvals live in memory because the turn that owns them does too.

A run waiting for an answer is not live for the scheduler. The answer is recorded at once and handed to the provider when the run is admitted again, ahead of everything else. It also gives up its folder, since a question left open overnight must not lock a folder, and it takes the folder back before it continues.

The subagent permit pool is removed. A subagent run is an ordinary automatic run. A parent turn blocked on its subagents gives up its slot and folder until the last of them ends and is then first in line, so a parent never holds the slot its children need and one slot is enough for any depth of delegation.

Two runs never work in one folder. A chat in a git project gets its own worktree on its first run under the default working-folder policy; a chat that already has history keeps its folder, because a Claude session is tied to the folder it was started in. A subagent uses its parent's folder unless it is given its own worktree.

Providers declare traits in PROVIDER_RUN_TRAITS and HARNESS_TRAITS (harness, quota readable, confinable, cloud). OpenRouter and custom endpoints run through the Claude harness and share its limit but do not draw on its quota. The scheduler reads traits and never compares a provider name.

A cloud run is a turn whose provider stream is a watched branch. Kanna pushes a task branch, creates the session from a clean worktree of that branch under a pseudo-terminal with the CLI login, records the run on the chat and polls the branch with git ls-remote. The final commit's trailers end the turn. After a restart the watch is attached again from the record.

Slots, provider limits and warm processes have a minimum and no maximum. Warm processes replaces claudeDriver.lifecycle.maxConcurrent, keeps the stored value and is never lower than the slots.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-210 | component | Turn start, queue drain, approvals and the subagent pool go through the scheduler | c3-210#n14522@v1:sha256:547618c94223b7be6a2906b966c40e1642037848e7967afe41ce5046c1a231c5 | ref-provider-adapter: a cloud run is a HarnessTurn behind the coordinator; ref-event-sourcing: origin, environment and cloud run records are events |
| c3-206 | component | Queued messages carry a run origin and a chat records its environment and cloud run | c3-206#n14296@v1:sha256:01c95d973dced5c332703b40db32d3b5b03f30fbfe2c3bebd1b4d30857f7b778 | ref-event-sourcing: new kinds are appended before broadcast and replay without a migration |
| c3-212 | component | Provider traits sit beside the catalog and replace provider-name checks | c3-212#n14657@v1:sha256:0e2a9c41a7240517217fde2e0d9f8949ce62ef012573c70f4fced59939607fe7 | ref-provider-adapter: traits describe a provider without importing its driver |
| c3-116 | component | Settings gains the Run environments pages | c3-116#n13496@v1:sha256:1713c861cf8df0cc0bc633bdbaee1314c8183efb4ee8b97d09bad5d5c3a90112 | ref-cqrs-read-models: pages render the server snapshot and send commands |

## Alternatives Considered

| Alternative | Rejected because |
| --- | --- |
| Slots as permits that are acquired and released | Every exit path must release; the orchestrator already needs careful finally blocks for its own pool, and a missed path would lose a slot until restart |
| Keep the subagent pool beside the slots | Two owners of how much runs at once; a parent could hold the only slot while its child waits in the other pool |
| Read cloud progress from the session API | The documented watch call needs the CLI's access token, and lifting a token out of the CLI is not allowed |
| Claude Managed Agents | Streams events but needs an API key and is billed apart from the subscription; the spike showed the subscription route works |
| Cloud runs on the OAuth token pool | The pool would route around a quota the owner wants respected; cloud uses the one CLI login |

## Risks

| Risk | Mitigation | Verification |
| --- | --- | --- |
| A new chat starts in its own worktree and misses uncommitted files of the project folder | The chat says which folder and branch it uses and how many uncommitted files were left behind; the policy can be set to the project folder | Local check on a separate dev instance |
| A cloud session goes on after Kanna stops waiting for it | The chat says so and links to the session, because no documented stop exists | Cancel path test and wiki page |
| Parallel subagents in one folder now take turns | Loop workers and delegations can ask for their own worktree | bun run test src/server/run-scheduler |

## Verification

| Check | Result |
| --- | --- |
| bun run test src/server/run-scheduler | Order in line, kept slots, provider limits, folders, quota holds and cloud capability behave as decided |
| claude --cloud spike on branch feat/run-environments-cloud-spike | Commits 6879e032, e37c7c43 and c4fb6a61 were made by cloud sessions and read back from the remote |
| bun run check | Pass |
