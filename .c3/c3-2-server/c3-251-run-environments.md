---
id: c3-251
c3-seal: 976498eb676fd83cd3981d9fe253d0be95e5555a85bb259b8377fed89168c268
title: run-environments
type: component
category: feature
parent: c3-2
goal: 'Decide which run works, where and when: admit turns and subagent runs to the slots of a run environment, tell every other run why it waits, and carry out runs in Claude cloud through a watched git branch and the session''s transcript.'
uses:
    - ref-event-sourcing
    - ref-provider-adapter
    - ref-side-effect-adapter
    - rule-strong-typing
---

## Goal

Decide which run works, where and when: admit turns and subagent runs to the slots of a run environment, tell every other run why it waits, and carry out runs in Claude cloud through a watched git branch and the session's transcript.

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-2 (server) |
| Parent Goal Slice | "Orchestrate provider-agnostic agent turns and persist transcript events" |
| Category | feature |
| Lifecycle | One scheduler per server; occupancy is derived from live turns and subagent runs on every plan, and cloud watches are attached again from the chat record after a restart |
| Replaceability | Replaceable provided a run starts only when admitted and every waiting run has a reason |

## Purpose

Owns the plan of runs (planRuns), the scheduler around it, the worktree a chat works in, the quota readings that pause automatic runs, and the cloud run: launch, watch, hand-back, stop and continue here. Non-goals: how a provider executes a turn, which stays in c3-210, c3-211 and c3-250, and the settings store, which stays in c3-204.

## Foundational Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Precondition | Run environments, slot limits and quota pause percentages are loaded from settings | c3-204 |
| Input — waiting line | The durable queued messages with their run origin, plus subagent runs and answered requests held in memory | c3-206 |
| Input — live runs | The active turns and live subagent runs of the coordinator, so a run that ends in any way frees its slot | c3-210 |
| Input — provider traits | Harness, quota readable, confinable and cloud capability of each provider; no provider name is compared | c3-212 |
| Input — quota | Claude figures from the SDK control request, Codex figures from account/rateLimits/read; a figure no provider reports is absent, never estimated | c3-211 |

## Business Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Outcome | The owner bounds how much works at once across every provider, and can move work off the machine | c3-210 |
| Primary path | A run enters the line, planRuns gives it a shared or kept slot or a reason, and the admitted run starts | c3-210 |
| Alternate — typed chat | Takes a shared slot when slots and provider limit allow, otherwise a kept slot, otherwise waits ahead of automatic runs | c3-210 |
| Alternate — blocked run | A run that needs an answer or waits for its children gives up its slot and is first in line afterwards | c3-226 |
| Alternate — cloud run | A task branch is pushed, claude --cloud starts the session from a clean worktree and exits, git ls-remote polls the branch, and the trailers of the last commit end the turn once the session has written its closing message; meanwhile the session's transcript is read from Claude every five seconds and each message and tool call is added to the chat once, and a refusal to show it is said once and leaves the branch watch alone. A question trailer in that commit is asked in the chat like any AskUserQuestion, stays open across a restart, and its answer continues the same session; a cron run is told not to ask. A permission prompt of the session is read from its events on the same five seconds: where this machine runs agents without asking, Kanna allows it and names it in the chat, elsewhere it waits as an Allow or Deny card; a question the session asks with AskUserQuestion always waits for the user, a card closes when the prompt is answered in Claude, and a cron run that would have to ask is denied. A message typed in the session on claude.ai is added to the chat as the user's message with the origin claude\_cloud, while the prompts Kanna sent and the notices the session writes to itself are left out; it closes a hand-back question that waits in the chat, and it marks the run as started in Claude, which then also ends when the session ends its turn with no prompt open. While the run of a chat has ended, its session is still read: every 15 seconds for ten minutes after the last activity, then every minute, for a day, and anything new starts a turn in the chat without a message from Kanna | c3-210 |
| Failure — quota or limit | The run waits with its reason and, when the provider reports a reset, a start time | c3-207 |

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-provider-adapter | ref | A cloud run is a HarnessTurn behind the coordinator | must follow | The coordinator does not know the turn is remote |
| ref-event-sourcing | ref | Run origin, chat environment and cloud run records are events | must follow | Appended before broadcast |
| ref-side-effect-adapter | ref | The CLI and the quota reader sit in adapter files | must follow | planRuns takes no port at all |
| rule-strong-typing | rule | Typed plan inputs and wait reasons | must follow | No any, no casts |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| planRuns | OUT | Pure: environments, running runs, waiting runs, quota and time in; started runs and a reason per waiting run out. Slots have a minimum and no maximum | c3-210 | src/server/run-scheduler/plan-runs.ts |
| RunScheduler | IN/OUT | Admits runs, gives a blocked run's slot away through whileBlocked and calls onRunsChanged when the plan changes | c3-210 | src/server/run-scheduler/run-scheduler.ts |
| runs and run-quotas topics | OUT | The running and waiting runs with title, slot, reason and start time, for each running run the other chats that work in the same folder, and the quota windows per provider. Sharing a folder is reported, never a reason to wait | c3-208 | src/shared/run-environments/runs-snapshot.ts |
| CloudRuns | IN/OUT | Documented claude commands with the CLI login start, continue and stop a run; the session's transcript and its permission prompts are read from api.anthropic.com, and a verdict on a prompt is posted there, with the sign-in the CLI stores, which is sent to no other host and never stored, logged or sent to a client; the OAuth pool is never used | c3-224 | src/server/cloud-runs/cloud-runs.ts |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| Leaked or double-used slot | Occupancy counted instead of derived | Scheduler tests for crash, cancel and failed spawn | bun run test src/server/run-scheduler |
| Deadlock of a parent and its subagents | A parent keeps its slot while it waits | One-slot delegation test | bun run test src/server/run-scheduler |
| Cloud run that never ends in Kanna | The session does not push the closing commit | The run stays Working; the prompt and trailer parser drift apart | bun run test src/server/cloud-runs |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| src/server/run-scheduler/plan-runs.ts | c3-251 Contract | Internal ordering helpers | src/server/run-scheduler/plan-runs.ts |
| wiki/src/content/docs/features/run-environments.md | c3-251 Contract | Wording is free; the slot rules, the wait reasons and the cloud limits must survive | wiki/src/content/docs/features/run-environments.md |
