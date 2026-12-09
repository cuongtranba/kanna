---
id: adr-20261209-telemetry-tool-calls-failure-kind
c3-seal: 4b9c26a7c5aad050b01bee8a96d78f0f5aa6ec6dea4ed7babd83f7248d3de11e
title: telemetry-tool-calls-failure-kind
type: adr
goal: Make agent tool calls and the reasons turns fail visible in fleet telemetry, so the maintainer can read Grafana later and decide what in Kanna to improve. Add one histogram, `kanna.tool_call.duration_ms`, labelled by provider, scope (chat or subagent), a bounded tool label and outcome (ok, error, unfinished), and add a bounded `failure_kind` attribute to the existing `kanna.turn.duration_ms` histogram for failed turns only.
status: done
date: "2026-12-09"
---

## Goal

Make agent tool calls and the reasons turns fail visible in fleet telemetry, so the maintainer can read Grafana later and decide what in Kanna to improve. Add one histogram, `kanna.tool_call.duration_ms`, labelled by provider, scope (chat or subagent), a bounded tool label and outcome (ok, error, unfinished), and add a bounded `failure_kind` attribute to the existing `kanna.turn.duration_ms` histogram for failed turns only.

## Context

A fleet read on 2026-12-09 showed 404 failed turns in seven days (about 11 percent), 386 of them on one model, and nothing in the stream could say why: `kanna.turn.duration_ms` carries only provider, model and outcome, and the turn-terminal subscriber dropped the error argument the EventStore already passes. Agent tool calls (Bash, Edit, MCP and the rest) had no instrument at all; the only tool counter is `kanna.remote_mcp.tool_call`, which counts calls INTO Kanna's /mcp endpoint, not calls an agent makes. The `kanna.turn.start` span covers only the spawn pipeline, so a turn that fails after it started leaves no error span either. Reading the maintainer's own transcripts showed the real failure mix: 305 of about 370 failed results had an empty result text, then OAuth pool refusals, ENOSPC and "Claude Code process exited with code 143". Provider tool entries reach the server through three drains — runTurn (Codex and the Claude turn path), runClaudeSession, and the subagent drainOneTurn — and the telemetry stream goes to a shared collector that every install reports to, so labels must never carry user content.

## Decision

**Tool calls are timed by pairing the transcript entries every drain already appends.** A small ToolCallMeter (c3-234, src/server/tool-call-meter.ts) remembers each tool_call by toolId with its createdAt, records the histogram when the matching tool_result arrives (error when isError), and on the turn's result entry records every still-pending call as unfinished, so a tool a cancel or crash interrupted is visible instead of silently missing. One meter is created per drain run in runTurn, runClaudeSession and drainOneTurn, the three places provider entries flow; no entry passes through two of them. Durations are differences of timestamps the entries already carry, so no clock reads are added. The duration includes any time the call waited for a user approval.

**The tool label is bounded and private.** It is the closed toolKind union from normalizeToolCall; an MCP call to Kanna's own server keeps its full name (mcp__kanna__tool) because those are Kanna's tools to improve, and any other MCP server collapses to "mcp" so a user's server and tool names never leave the machine. No chat id, tool id, input or path is a label.

**Failure kind is classified once, at the metric seam, from owners that already exist.** The subscriber now passes the error it already received; handleTurnTerminal makes one call into turn-metrics.ts (renamed from turn-spend.ts), which records the duration, adds failure_kind only when the outcome is failed, and records spend as before. classifyTurnFailure prefers the Codex error tag (stashed on ActiveTurn beside usage, mapped through codex-error-classification's failure class) and otherwise reuses the existing detectors and labels: the rate_limit and auth_error labels, isAuthErrorText, isPromptTooLongMessage, isUnresumableSessionMessage, the OAuth pool prefix, the stream-ended reason, plus two patterns with no prior owner (process exit, ENOSPC). Empty text or the "Turn failed" fallback is its own kind, empty_result, because it is the largest real bucket. The vocabulary is a closed union.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-0 | system | N.A - ancestor named only to complete the top-down descent | N.A - ancestor named only to complete the top-down descent | N.A - ancestor named only to complete the top-down descent |
| c3-2 | container | N.A - ancestor named only to complete the top-down descent | N.A - ancestor named only to complete the top-down descent | N.A - ancestor named only to complete the top-down descent |
| c3-234 | component | Owns the instrument facade, the bucket views and the alert allowlist. Gains TOOL_CALL_DURATION_MS with its own sub-second bucket view, the EXPORTED_PROM_METRICS rows, and the ToolCallMeter module | c3-234#n14680@v1:sha256:e4c9860c4a378ba5f8a2c4df5ee46d98bf42692f576c163846d12cd3878a05f8 | Facade stays pure; the only adapter change is one bucket-view entry |
| c3-210 | component | Owns the turn-terminal observer, ActiveTurn and the three provider drains. The observer passes the error through to turn-metrics, ActiveTurn gains codexErrorInfo, and each drain feeds a ToolCallMeter | c3-210#n13417@v1:sha256:2fcc907f5f464a40ec30349663208bfd905be2e2db86843f673a7b76973370f9 | subscribeTurnTerminal signature unchanged; agent-coordinator.ts shrinks and its module pin is lowered |

## Compliance Refs

| Ref | Why required | Evidence | Action |
| --- | --- | --- | --- |
| ref-local-first-data | Governs c3-234 because OTLP export opens outbound sockets. The new histogram and attribute ride the existing exporter and telemetry gate, and the tool label is bounded so no user MCP server or tool name, path or prompt leaves the machine | ref-local-first-data#n16206@v1:sha256:6b71d8a9c2f48d47b9acda0a867f9936d76727141dc2efbbdfead90101e7fd49 | comply |
| ref-strong-typing | TurnFailureKind and the tool-call outcome are closed unions and the classifier reads typed CodexErrorInfoTag values, so a new kind is a compile-time decision rather than a free string | ref-strong-typing#n16310@v1:sha256:390cd8fee6d22c17530c1b9551d02cbd40ea33c56574b7ebc313f21961a707af | comply |
| ref-event-sourcing | Governs c3-210. The recording reads the event-sourced terminal signal and the appended transcript entries and writes no event; ActiveTurn.codexErrorInfo is live state, not a persisted fact | ref-event-sourcing#n16173@v1:sha256:1ff5f5fcbeeb85e1ccfe24b3e3e63babaec81436d2a50381b8e0b560132fd0aa | comply |
| ref-provider-adapter | Governs c3-210. Tool calls are read from the already-normalised tool_call and tool_result entries every provider produces, so the meter has no provider-specific branch | ref-provider-adapter#n16239@v1:sha256:6c354267518fab769e6ba895dc71c3d27f8216ea10e1cb84a52a488e8ff7e972 | comply |
| ref-tool-hydration | Cited by c3-210. Reviewed and unaffected: the meter reads toolKind and toolName from normalised calls and touches no hydration path | ref-tool-hydration#n16343@v1:sha256:376e5fee261bd3b463633f19523020439854d9bd11ddc28ff5cffe12d8ed485e | review |
| ref-colocated-bun-test | Cited by c3-210 and c3-234. The new behaviour is tested beside the code it drives: agent.turn-duration-metric.test.ts and claude-turn-runner.test.ts | ref-colocated-bun-test#n16105@v1:sha256:21109196beee9320d022834bf1118ff1f09000f2d2b1009e74dd42bb16896135 | comply |

## Compliance Rules

| Rule | Why required | Evidence | Action |
| --- | --- | --- | --- |
| rule-colocated-bun-test | Cited by both affected components, and the change adds behaviour to both; each new promise has a colocated test through the runner and the coordinator listener | rule-colocated-bun-test#n16442@v1:sha256:48dcb9602c7cfb6e2a8b3933fc13f87f51f51520d2d99aaa9ab9569233ccff2b | comply |

## Alternatives Considered

| Alternative | Rejected because |
| --- | --- |
| Label tools by their raw toolName | MCP names embed user-configured server and tool names, which are unbounded and private, and the collector is shared by every install |
| Record tool calls inside EventStore.appendMessage | That method also receives session imports and live tails, so it would count calls that were never made by a live turn |
| Classify failures at each of the six recordTurnFailed sites | Six sites guaranteed to drift; the reason string already reaches one observer, so one classifier there is the single owner |
| Put the raw error message on the metric | Unbounded cardinality and user content; the message stays in the transcript and event log |
| Add a separate tool-call counter beside the histogram | The histogram count already is the counter; a second instrument would only duplicate it |

## Risks

| Risk | Mitigation | Verification |
| --- | --- | --- |
| A tool waiting on a user approval inflates its duration | Documented in the telemetry skill; read p50 per tool, and outcome unfinished separates interrupted calls | Skill text in .claude/skills/kanna-telemetry/SKILL.md |
| A new failure text lands in other and hides a trend | other is a visible bucket; its share is a PromQL query, and a new kind is one rule in classifyTurnFailure | agent.turn-duration-metric.test.ts pins rate_limit, empty_result and the Codex tag path |
| A private MCP name leaks into a label | Non-Kanna MCP calls collapse to mcp | claude-turn-runner.test.ts asserts a foreign MCP call is labelled mcp |
| A rule names the new histogram before it is exported | The three Prometheus names are in EXPORTED_PROM_METRICS | rules.test.ts |

## Verification

| Check | Result |
| --- | --- |
| bun run test src/server/agent.turn-duration-metric.test.ts src/server/claude-turn-runner.test.ts src/server/observability.test.ts src/ops/alerting | pass |
| bun run test | full suite pass |
| bun run check | exit 0 |
| bun run check:arch | pass, agent-coordinator.ts pin lowered to its new length |
| bun run lint:limits | all ceilings tight |
