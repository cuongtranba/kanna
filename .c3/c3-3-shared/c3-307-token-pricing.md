---
id: c3-307
c3-seal: 0f0b8d4252521a53d253b12ecf05629dd11198e0bdd769ec0087d86fed5fbc86
title: token-pricing
type: component
category: foundation
parent: c3-3
goal: Compute per-turn USD token cost and resolve model price schedules for the server providers.
uses:
    - ref-strong-typing
---

# token-pricing

## Goal

Compute per-turn USD token cost and resolve model price schedules for the server providers.

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-3 (shared) |
| Parent Goal Slice | "Pure math module in the thin seam that both client and server import" |
| Category | foundation |
| Lifecycle | Stateless pure functions; no I/O, no side effects |
| Replaceability | Replaceable provided computeCostUsd and resolveModelPrice signatures and ModelPrice shape preserved |

## Purpose

Owns the USD cost arithmetic for per-turn token usage and model-price resolution across providers. Exports `computeCostUsd(usage, ModelPrice)` (applies input/cached-input/output rates to a `ProviderUsage` snapshot), `resolveModelPrice(modelId, openRouterPricing?)` (returns a `ModelPrice` from live OpenRouter pricing or a static fallback table keyed on model-name needles), and the `ModelPrice` / `OpenRouterPricing` interfaces. Non-goals: I/O, network fetches, currency conversion, display formatting — those live in the server modules that call this one and in the client components that show the recorded cost.

## Foundational Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Precondition | TypeScript strict mode; imports ProviderUsage from c3-301 | c3-3 |
| Input — provider usage | ProviderUsage (inputTokens, outputTokens, cachedInputTokens) passed by callers | c3-301 |
| Input — model price | ModelPrice (inputPerMTok, outputPerMTok, cachedInputPerMTok?) constructed by resolveModelPrice or passed directly | c3-307 |
| Input — OpenRouter pricing | OpenRouterPricing struct (promptPerTok, completionPerTok) sourced from the live OpenRouter model catalog; c3-210 passes it for an OpenRouter endpoint session when listOpenRouterModels is configured, or null when the model is not in the list | c3-230 |
| Internal state | STATIC_PRICES is a read-only const array in src/shared/token-pricing.ts; all functions are stateless and referentially transparent | c3-301 |
| Initialization | ES module imported by the Claude session files (claude-session-spawner.ts, claude-harness-stream.ts and the session runners), the subagent orchestrator, turn-metrics.ts and the Codex and Antigravity translators; no runtime init required | c3-210 |

## Business Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Outcome | Every turn with a reported cost or a known model price carries a costUsd field so the UI can display cumulative spend | c3-210 |
| Primary path — Claude SDK | claude-harness-stream.ts takes the turn cost from the SDK total_cost_usd running total minus the previous one; when the SDK reports none or an unpriced model, it calls computeCostUsd with the OpenRouter price that claude-session-spawner.ts resolved; attaches result to context_window_updated and result entries | c3-210 |
| Primary path — Codex | codex-app-server calls resolveModelPrice (static table only; no OpenRouter) then computeCostUsd on the Codex usage snapshot; attaches to context_window_updated and turn-completed/failure result entries | c3-211 |
| Primary path — Antigravity | antigravity-acp-translator.ts prices the turn usage from the static table and attaches costUsd to the result entry | c3-250 |
| Alternate — no price match | resolveModelPrice returns null; callers omit costUsd; UI shows no cost | c3-210 |
| Client readout | computeSessionTotals (c3-110) sums per-turn result.costUsd fields to display cumulative session spend in SessionTokenPill | c3-115 |

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-strong-typing | ref | All exported interfaces and function signatures must use named types; no any | 1 | ModelPrice, OpenRouterPricing are concrete interfaces; ProviderUsage imported from c3-301 |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| computeCostUsd(usage, price) | IN | Accepts ProviderUsage and ModelPrice; returns non-negative number (USD); treats undefined/negative counts as zero | shared → server | src/shared/token-pricing.ts |
| resolveModelPrice(modelId, openRouterPricing?) | IN | Returns ModelPrice or null; prefers live OpenRouter pricing; falls back to static needle-match table; returns null when no match | shared → server | src/shared/token-pricing.ts |
| ModelPrice interface | OUT | { inputPerMTok: number, outputPerMTok: number, cachedInputPerMTok?: number } — USD per 1M tokens | shared → server | src/shared/token-pricing.ts |
| OpenRouterPricing interface | OUT | { promptPerTok: number, completionPerTok: number } — used by callers to bridge OpenRouter model list into ModelPrice | shared → server | src/shared/token-pricing.ts |
| billedUsageOfResult(entry) | IN | The billed usage a result entry reports, with the entry-level cost folded in. Providers put the cost on the entry, inside usage, or nowhere at all, and the entry-level value wins because that is the one the provider itself totalled — settled here so the two runners that stash usage cannot attribute one turn two amounts. Returns undefined when neither is present, keeping nothing-reported distinguishable from free | shared → server | src/shared/token-pricing.ts |
| splitBilledTokens(usage) | IN | Splits ProviderUsage into classes that PARTITION the billed tokens — input, cached_input, output — so summing them is the total and never double-counts. inputTokens arrives ALREADY INCLUDING the cache reads, so input is reported as the non-cached remainder: the same subtraction computeCostUsd makes, kept in this module so the two can never disagree about what was billed. Kinds with a zero or unreported count are omitted rather than emitted as zero, and a provider reporting cached greater than input clamps to zero instead of yielding a negative counter delta. Consumed by the c3-234 token-spend counters | shared → server | src/shared/token-pricing.ts |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| Static price table drift | Anthropic/OpenAI pricing changes after the table was last edited | Cost shown in UI diverges from invoices | bun run test src/shared/token-pricing.test.ts passes with updated STATIC_PRICES entries in src/shared/token-pricing.ts |
| resolveModelPrice needle-match regression | New model ID format breaks regex anchor | New model shows no cost in UI | bun run test src/shared/token-pricing.test.ts covers needle-match cases; add test case for new model format |
| ProviderUsage type shape mismatch | c3-301 renames or removes token count fields | TypeScript error in src/shared/token-pricing.ts at import site | bun run typecheck exits 0 with no errors on src/shared/token-pricing.ts |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| costUsd on context_window_updated and result entries | Contract section: computeCostUsd(usage, price) and billedUsageOfResult(entry) — the cost of that one turn. Codex and price-table paths use the computeCostUsd return value; the Claude SDK path is the SDK running total minus the previous running total, computed in claude-harness-stream.ts. Callers in c3-210 and c3-211 must not invent cost values | May be absent when resolveModelPrice returns null and the provider reports no cost | src/server/claude-harness-stream.ts, src/server/codex-app-server.ts, src/server/codex-transcript-translator.ts |
| cumulativeCostUsd on Claude result entries | Contract section: billedUsageOfResult(entry) never reads it — it is the raw Agent SDK total_cost_usd running total for the session, stored so a respawned SDK process can resume it as the baseline read by EventStore.getLatestClaudeCumulativeCostUsd | Absent on entries written before adr-20260923-claude-cost-running-total and on providers without a running total; never summed | src/server/claude-harness-stream.ts, src/server/event-store-messages.adapter.ts |
