---
id: adr-20261209-claude-resume-target-startup-failure-reason
c3-seal: cc211149c5a782e6c9d75ad7933dfd1990bb9e935fe30ce20682afe0965b3857
title: claude-resume-target-startup-failure-reason
type: adr
goal: 'Detect that a Claude `--resume` target no longer exists from the Agent SDK''s machine-readable `startup_failure_reason: "resume_target_not_found"` (SDK 0.3.334 and later) instead of from the CLI''s English text "No conversation found with session ID", so the poisoned-session self-heal of adr-20260713-poisoned-session-token-selfheal keeps working when the CLI rewords its message. The normalizer copies the field onto the result transcript entry as an optional `startupFailureReason`, `classifyResultFailure` marks the session unresumable from it, and the English pattern is deleted. The Code Mode resume refusal stays text-matched because the SDK has no reason value for it.'
status: done
date: "2026-12-09"
---

## Goal

Detect that a Claude `--resume` target no longer exists from the Agent SDK's machine-readable `startup_failure_reason: "resume_target_not_found"` (SDK 0.3.334 and later) instead of from the CLI's English text "No conversation found with session ID", so the poisoned-session self-heal of adr-20260713-poisoned-session-token-selfheal keeps working when the CLI rewords its message. The normalizer copies the field onto the result transcript entry as an optional `startupFailureReason`, `classifyResultFailure` marks the session unresumable from it, and the English pattern is deleted. The Code Mode resume refusal stays text-matched because the SDK has no reason value for it.

## Context

adr-20260713-poisoned-session-token-selfheal made a failed resume self-heal by matching "No conversation found with session ID" in the result text and its raw JSON, and PR #1505 turned the match into a rerun on a fresh session. Every fixture hard-coded the same English string, so a reworded CLI message would have brought back the chat that fails on every send, with no test noticing. Measured on the bundled CLIs with an empty HOME and a random session id: CLI 2.1.332 writes an error result with only the text; CLI 2.1.336 writes the same text plus `startup_failure_reason: "resume_target_not_found"`. The repository now pins @anthropic-ai/claude-agent-sdk 0.3.337. The CLI writes that result line and then exits 1, so the SDK iterator throws "Claude Code process exited with code 1" after the result. A runner-level test showed that this late throw was charged to the retry turn: settleThrownFailure looked up the chat's active turn without checking that the throwing session owned it, so the fresh-session retry recorded a spurious turn failure (for the Code Mode refusal too).

## Decision

**The SDK field is the only detection for a missing resume target.** claude-message-normalizer.ts, the one place that reads SDK fields, copies a string `startup_failure_reason` onto the result entry as optional `startupFailureReason` (optional in transcript-types.ts and its zod schema, so persisted transcripts without it still parse). claude-session-runner.ts passes it into settleFailedTurn, and claude-turn-failure.ts owns the constant `resume_target_not_found` and sets `sessionUnresumable` from it. The "No conversation found" pattern is removed from claude-prompt-helpers.ts; keeping both detections would keep the English dependency forever. Other SDKStartupFailureReason values are not handled here, because each needs its own remediation.

**A thrown error settles only the turn its session owns.** activeTurnOwnedBy in claude-session-runner.ts is the single owner of the rule the stream-end block already used (the turn's sessionId, or the resident session when the turn has none), and settleThrownFailure now uses it. The exit-1 throw of a superseded session therefore no longer records a failure on the retry turn. With the result line settling the turn first, the thrown path needs no missing-target text check.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-0 | system | N.A - ancestor named only to complete the top-down descent | N.A - ancestor named only to complete the top-down descent | N.A - ancestor named only to complete the top-down descent |
| c3-2 | container | N.A - ancestor named only to complete the top-down descent | N.A - ancestor named only to complete the top-down descent | N.A - ancestor named only to complete the top-down descent |
| c3-210 | component | Owns runClaudeSession, settleFailedTurn and the Claude message normalizer. The result entry gains startupFailureReason, failure classification reads it, the English pattern is dropped, and the thrown path checks turn ownership | c3-210#n13417@v1:sha256:2fcc907f5f464a40ec30349663208bfd905be2e2db86843f673a7b76973370f9 | The transcript field is optional, so stored transcripts replay unchanged; the self-heal outcome (discard the session, rerun on a fresh one) is unchanged |

## Compliance Refs

| Ref | Why required | Evidence | Action |
| --- | --- | --- | --- |
| ref-provider-adapter | Governs c3-210. The SDK field is read only in the Claude normalizer and carried on the shared result entry, so nothing downstream reads raw SDK JSON | ref-provider-adapter#n16239@v1:sha256:6c354267518fab769e6ba895dc71c3d27f8216ea10e1cb84a52a488e8ff7e972 | comply |
| ref-event-sourcing | Governs c3-210. The new field is optional on a persisted transcript entry, so replay of older logs is unaffected | ref-event-sourcing#n16173@v1:sha256:1ff5f5fcbeeb85e1ccfe24b3e3e63babaec81436d2a50381b8e0b560132fd0aa | comply |
| ref-colocated-bun-test | Cited by c3-210. The tests sit beside claude-turn-failure.ts, claude-message-normalizer.ts, claude-prompt-helpers.ts and the coordinator in agent.test.ts | ref-colocated-bun-test#n16105@v1:sha256:21109196beee9320d022834bf1118ff1f09000f2d2b1009e74dd42bb16896135 | comply |

## Alternatives Considered

| Alternative | Rejected because |
| --- | --- |
| Match "resume_target_not_found" in debugRaw with a regex | Trades one string match for another; the normalizer is the one place that reads SDK fields |
| Keep the English pattern beside the reason | Keeps the dependency on the CLI wording forever, which is the defect being removed |
| Set CLAUDE_CODE_STARTUP_FAILURE_RESULTS at spawn | Measured unnecessary for this failure on CLI 2.1.336, and the spawn env lives in claude-session-start.ts |

## Verification

| Check | Result |
| --- | --- |
| bun run test src/server/claude-turn-failure.test.ts src/server/claude-message-normalizer.test.ts src/server/claude-prompt-helpers.test.ts src/server/agent.test.ts | pass; a reworded errors text with the reason retries on a fresh session, the English text without the reason is unhandled, and the CLI's exit-1 throw after the result records no failure on the retry turn |
| bun run check | exit 0 |
| bun run check:arch | pass |
