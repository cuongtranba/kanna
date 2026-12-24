---
id: c3-213
c3-version: 4
c3-seal: c7c02460d105d467b826aec399439686ee37bf24d0ad80affdc50c7c7e607057
title: quick-response
type: component
category: feature
parent: c3-2
goal: Execute lightweight structured queries (titles, commit messages) through the configured OpenAI-compatible provider when enabled, then Claude Haiku, then Codex.
uses:
    - ref-provider-adapter
---

# quick-response

## Goal

Execute lightweight structured queries (titles, commit messages) through the configured OpenAI-compatible provider when enabled, then Claude Haiku, then Codex.

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-2 (server) |
| Parent Goal Slice | "Run cheap helper queries (titles, commit messages) without involving the full coordinator" |
| Category | feature |
| Lifecycle | Stateless module invoked per helper request |
| Replaceability | Replaceable provided JSON-shape input/output contract preserved |

## Purpose

Performs short structured-output LLM calls (chat title generation, commit message synthesis, project routing). It tries the provider in the LLM provider settings when that is enabled, then Claude Haiku, then Codex. Non-goals: agent turn lifecycle, persistence, transcript events.

## Foundational Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Precondition | QUICK\_RESPONSE model constants defined in shared code | c3-301 |
| Input — Codex fallback | Codex App Server reused | c3-211 |
| Input — diff store | Passes the selected files and their patches for commit synthesis | c3-215 |
| Internal state | Stateless | c3-213 |

## Business Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Outcome | UI gets fast titles/commits without spinning a full turn | c3-208 |
| Primary path | Helper request → enabled OpenAI-compatible provider, else Haiku → parsed JSON | c3-210 |
| Alternate — fallback | Haiku error → Codex with the same schema | c3-211 |
| Failure — all fail | Returns no value with one failure reason per provider; titles and commit subjects fall back to local text | c3-210 |

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-provider-adapter | ref | Fallback honors adapter contract | must follow | No bespoke per-provider shapes |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| generateTitleForChatDetailed(messageContent, cwd) | OUT | Returns { title, usedFallback, failureMessage } | c3-210 | src/server/generate-title.ts |
| generateCommitMessageDetailed({ cwd, branchName, files }) | OUT | Returns { subject, body, usedFallback, failureMessage } from the selected files' patches | c3-215 | src/server/generate-commit-message.ts |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| Fallback regression | Codex path skipped on Haiku error | Titles and commit messages drop to local text | bun run test src/server/quick-response.test.ts |
| Schema drift | JSON shape change without parse update | parse returns null and the next provider is tried | bun run test src/server/quick-response.test.ts |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| src/server/quick-response.ts | c3-213 Contract | Helper detail | src/server/quick-response.ts |
