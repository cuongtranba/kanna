---
id: adr-20261213-codex-usage-limit-auto-continue
c3-seal: 409fe71fede0c3b57fb17801ca01f19de9a4864db87dad6c2ca4426added79c7
title: codex-usage-limit-auto-continue
type: adr
goal: Make auto-continue schedule a resume when a Codex chat hits its usage limit, from the reset time Codex actually sends, without routing the Codex chat through the Claude OAuth pool.
status: proposed
date: "2026-12-13"
---

## Goal

Make auto-continue schedule a resume when a Codex chat hits its usage limit, from the reset time Codex actually sends, without routing the Codex chat through the Claude OAuth pool.

## Context

Auto-continue never scheduled for a Codex chat. CodexLimitDetector matched a JSON-RPC error with code -32001 or data.code "rate_limit" and a resets_at_ms field, a shape Codex app-server never sends: -32001 is its overloaded code and resets_at_ms does not exist upstream. A real usage limit arrives as an error notification, or a failed turn/completed, carrying codexErrorInfo "usageLimitExceeded". The Codex manager settles that as an error result entry, so the turn stream never throws and the detector in runTurn's catch was never reached. The reset time Codex does send, account/rateLimits/updated with resetsAt in Unix seconds per window, fell into the notification switch's default branch. runTurn also ignored the rate_limit harness event that the Claude session runner already handles. Separately, handleLimitDetection is Claude-shaped: it rotates to any active Claude OAuth pool token and clamps the wait to the pool's earliest unlimit, neither of which can serve a Codex chat. Tracked in issue 1662.

## Decision

**The Codex adapter turns a usage limit into a rate_limit harness event.** A new CodexRateLimits (c3-211, src/server/codex-rate-limits.ts) per Codex session keeps the latest account/rateLimits/updated snapshot, observed before the thread and pending-turn filters because the notification is account-scoped and can arrive between turns. When a turn ends in usageLimitExceeded, through either the error notification or a failed turn/completed, it pushes { type: "rate_limit", rateLimit: { resetAt, tz: "system" } } before the result entry. resetAt is the later resetsAt of the exhausted windows (usedPercent at least 100) times 1000. With no snapshot it asks account/rateLimits/read once per turn with a timeout and pushes nothing if that fails. It pushes nothing for sessionBudgetExceeded, for a rateLimitReachedType ending in credits depleted, or for a null resetsAt, since no time window ends those.

**runTurn handles the event without the Claude pool.** runTurn (c3-210) passes the event to a new handleLimitDetectionWithoutPool, which keeps the live-schedule dedupe and the armed-loop and auto-resume choice of handleLimitDetection but schedules or proposes at the provider's own reset, never rotates and never clamps to the Claude pool. A failed result after a handled limit is recorded with RATE\_LIMIT\_FAILURE\_LABEL. The pooled path keeps its pool clamp, now computed in handleLimitDetection itself.

**CodexLimitDetector is deleted** with its codexLimitDetector and handleLimitError plumbing, because it matched no real Codex error and counted overload as a rate limit. runTurn's catch now only records the turn error.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-0 | system | N.A - ancestor named only to complete the top-down descent | N.A - ancestor named only to complete the top-down descent | N.A - ancestor named only to complete the top-down descent |
| c3-2 | container | N.A - ancestor named only to complete the top-down descent | N.A - ancestor named only to complete the top-down descent | N.A - ancestor named only to complete the top-down descent |
| c3-211 | component | Gains the usage-limit reset contract and codex-rate-limits.ts; its protocol gains the account/rateLimits/updated notification and the rate-limit snapshot types | c3-211#n13601@v1:sha256:4b18a555164c24e622a310d778b4c6c3cfced1867fabd8aa0b169ebd14a91753 | Adapter-internal; the only new output is the existing rate\_limit harness event |
| c3-227 | component | Codex usage limits now reach auto-continue through a harness event rather than a detector, and CodexLimitDetector is removed from limit-detector.ts | c3-227#n14360@v1:sha256:0ef718fb27e7c02a2e8fbf87c689c52d8fff12f8b2db15415c79e8d40e8dca12 | Event shapes and the schedule read-model are unchanged |
| c3-210 | component | runTurn handles rate\_limit, the error handler gains handleLimitDetectionWithoutPool and loses handleLimitError, and the coordinator drops codexLimitDetector | c3-210#n13579@v1:sha256:11941fbd539f206b16307ca323378a8aaeb7e5fbb45bcc4f5eab4c1368aaefc5 | Emits the same auto\_continue\_accepted and auto\_continue\_proposed events |

## Compliance Refs

| Ref | Why required | Evidence | Action |
| --- | --- | --- | --- |
| ref-provider-adapter | Governs c3-210 and c3-211. The Codex quirk (settled error, snapshot notification, seconds) stays in the Codex adapter, which emits the provider-neutral rate\_limit event the Claude harness already emits | ref-provider-adapter#n16406@v1:sha256:6c354267518fab769e6ba895dc71c3d27f8216ea10e1cb84a52a488e8ff7e972 | comply |
| ref-strong-typing | Governs c3-211 and c3-227. The snapshot and window are named protocol types and the read response is narrowed from JsonValue without casts | ref-strong-typing#n16477@v1:sha256:390cd8fee6d22c17530c1b9551d02cbd40ea33c56574b7ebc313f21961a707af | comply |
| ref-event-sourcing | Governs c3-210 and c3-227. The schedule still lands as auto-continue events through emitAutoContinueEvent; no new event kind | ref-event-sourcing#n16340@v1:sha256:1ff5f5fcbeeb85e1ccfe24b3e3e63babaec81436d2a50381b8e0b560132fd0aa | comply |
| ref-cqrs-read-models | Cited by c3-227. Reviewed and unaffected: the dedupe reads deriveChatSchedules and deriveLoopState as before | ref-cqrs-read-models#n16307@v1:sha256:768802027896fc8c9ebd415cf63483f64e0c5f2f4bc10f21079a8f7d51c38dcd | review |
| ref-tool-hydration | Cited by c3-210. Reviewed and unaffected: no tool entry changes | ref-tool-hydration#n16510@v1:sha256:376e5fee261bd3b463633f19523020439854d9bd11ddc28ff5cffe12d8ed485e | review |
| ref-colocated-bun-test | Cited by c3-210. Each behaviour is tested beside its module: codex-rate-limits.test.ts, codex-app-server.test.ts, claude-turn-runner.test.ts, claude-session-error-handler.test.ts | ref-colocated-bun-test#n16272@v1:sha256:21109196beee9320d022834bf1118ff1f09000f2d2b1009e74dd42bb16896135 | comply |

## Compliance Rules

| Rule | Why required | Evidence | Action |
| --- | --- | --- | --- |
| rule-colocated-bun-test | Cited by c3-210 and c3-227; every new behaviour has a colocated test | rule-colocated-bun-test#n16609@v1:sha256:48dcb9602c7cfb6e2a8b3933fc13f87f51f51520d2d99aaa9ab9569233ccff2b | comply |
| rule-strong-typing | Cited by c3-211 and c3-227; no any, unknown or cast on the snapshot or detection | rule-strong-typing#n16671@v1:sha256:7e110467821b764c655f13db69c1331592e23c71af38ac5825037c97b15ea180 | comply |

## Alternatives Considered

| Alternative | Rejected because |
| --- | --- |
| Parse the reset time out of the English error message | Fragile, and the structured resetsAt already exists |
| Make the Codex harness throw on usageLimitExceeded so the old catch runs | It would treat a settled turn as a transport failure and still need the snapshot for the reset time |
| Route Codex through handleLimitDetection | Any active Claude pool token makes canRotate true for a Codex chat, which retries within seconds and repeats; the wait would also clamp to a Claude token's unlimit |
| Fix CodexLimitDetector's shape instead of deleting it | Nothing throws for a usage limit, so no error reaches a detector |

## Risks

| Risk | Mitigation | Verification |
| --- | --- | --- |
| A resumed turn still hits the limit | Codex says resetsAt is a retry time only; the next limit takes the same path and the live-schedule dedupe prevents a duplicate | claude-session-error-handler.test.ts live-schedule case |
| account/rateLimits/read never answers | Bounded by a timeout; the turn still ends with its error result | codex-rate-limits.test.ts timeout case |
| Field names drift in a later Codex release | Snapshot reads are defensive; a missing field yields no schedule rather than a wrong one | codex-app-server.test.ts no-reset cases |

## Verification

| Check | Result |
| --- | --- |
| bun run test src/server/codex-app-server.test.ts src/server/codex-rate-limits.test.ts src/server/claude-turn-runner.test.ts src/server/claude-session-error-handler.test.ts src/server/auto-continue/ | pass |
| bun run check, bun run check:arch, bun run lint:limits, bun run lint:usestate, bun run test | pass |
| c3x check | pass |
