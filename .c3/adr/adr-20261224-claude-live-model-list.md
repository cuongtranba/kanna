---
id: adr-20261224-claude-live-model-list
c3-seal: 8bd0d532bfcb1e816ebaf755f2f88af29daddb9bdc500434feebcfb3edb2d2b6
title: claude-live-model-list
type: adr
goal: Kanna resolves the Claude aliases `opus`, `sonnet`, `haiku` and `fable`, the Claude default and a Claude id newer than its static table the way Claude Code resolves them for the signed-in accounts, by reading `Query.supportedModels()` from the Agent SDK, instead of a hand-kept table that still maps `opus` and `sonnet` to 5.5 and turns an unknown Claude id into Sonnet 5.5.
status: proposed
date: "2026-12-24"
---

## Goal

Kanna resolves the Claude aliases `opus`, `sonnet`, `haiku` and `fable`, the Claude default and a Claude id newer than its static table the way Claude Code resolves them for the signed-in accounts, by reading `Query.supportedModels()` from the Agent SDK, instead of a hand-kept table that still maps `opus` and `sonnet` to 5.5 and turns an unknown Claude id into Sonnet 5.5.

## Context

The Claude entry of the static catalog in `src/shared/provider-model-types.ts` (c3-301) maps `opus` to claude-opus-5-5 and `sonnet` to claude-sonnet-5-5, and `normalizeServerModel` (c3-212) returns its `defaultModel` claude-sonnet-5-5 for any Claude id it does not list. Claude Code 2.1.354 resolves `opus` and its default to claude-opus-5-6 and `sonnet` to claude-sonnet-5-6 on most plans, but leaves 5.6 off on Enterprise plans until an admin enables it, so moving the static table (rejected in #1730) would break those accounts. Kanna sends the concrete id to the SDK, so Claude Code's own alias resolution never runs. The SDK publishes the per-account answer: every `ModelInfo` row from `supportedModels()` carries `resolvedModel`. adr-20261213-codex-live-model-list already reads the Codex list live, through a cache private to codex-models.ts. Issue #1765 measured the gap.

## Decision

`src/server/claude-models.ts` opens a one-shot SDK `query()` whose prompt never yields, calls `supportedModels()` with a 20 s timeout, and closes it. It runs with the quick-response isolation options (`isolatedClaudeOptions` in c3-213: no tools, no MCP servers, no hooks, no session file) and once per Claude account a chat may run with: each pooled OAuth token that is not in error or disabled, with its `baseUrl`, or the ambient login when the pool is empty. `claudeModelCatalogOf` keeps only the rows on which every account agrees, so an alias moves only when all pooled accounts resolve it to the same model; an alias any account resolves elsewhere stays on its static model. Each agreed bare alias moves to the static entry whose id equals its `resolvedModel`; a `resolvedModel` the static list lacks becomes a new entry labelled from the first segment of its description, with its `supportedEffortLevels`; the `default` row's `resolvedModel` becomes the catalog default. Rows whose value or resolved id is not a plain id (a `[1m]` variant) are skipped, so context-window handling is unchanged. Every static model stays, so a stored explicit id such as claude-opus-5-5 still resolves to itself. Any failure, timeout or empty answer yields the static catalog. The one-hour cache that adr-20261213 kept inside codex-models.ts becomes `ModelListCache` in `src/server/model-list-cache.ts`, shared by both providers, and `CodexModelCatalog` becomes `LiveModelCatalog`. Both live lists travel together as `LiveModelCatalogs` (claude and codex), through `buildAgentAppSettingsView` (`liveModels`), `getProviderSettings` and `normalizeServerModel`, and on the client through the `settings.listClaudeModels` WS command, `useLiveModelsStore` (which replaces codexModelsStore) and `withLiveModels`, which yields to custom models from Settings for either provider. An empty Claude preference is not changed in this decision: `createDefaultProviderDefaults` and `normalizeClaudePreference` still fill DEFAULT_CLAUDE_CHAT_MODEL, because the static fallback (claude-sonnet-5-5) differs from that new-chat default (claude-opus-5-5), so following the live default from an empty preference needs its own decision.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-212 | component | Owns claude-models.ts and model-list-cache.ts; normalizeServerModel takes LiveModelCatalogs and resolves Claude aliases against the live list | c3-212#n13614@v1:sha256:0e2a9c41a7240517217fde2e0d9f8949ce62ef012573c70f4fced59939607fe7 "Normalize providers, models, reasoning effort levels, and Codex fast-mode flags into a single catalog." | Colocated claude-models, model-list-cache and provider-catalog tests |
| c3-211 | component | codex-models.ts builds its cache from the shared ModelListCache | c3-211#n13562@v1:sha256:4b18a555164c24e622a310d778b4c6c3cfced1867fabd8aa0b169ebd14a91753 "Drive the Codex App Server over JSON-RPC: boot, run turns, translate Codex events into coordinator-friendly shapes." | codex-models tests unchanged in substance |
| c3-301 | component | LiveModelCatalog, LiveModelCatalogs, NO\_LIVE\_MODELS and withLiveModels live in provider-model-types.ts | c3-301#n15964@v1:sha256:f052cf0299d7d5dbfada18fbbf1a7e952442b4016787c6c30723382112309b38 "Declare core domain types (projects, chats, turns, transcript entries, provider catalog shape) shared by client and server." | provider-model-types tests for both providers |
| c3-102 | component | liveModelsStore holds both live catalogs for the composer, the picker and the cron dialog | c3-102#n12238@v1:sha256:d67b854a4ec698edc79613ae615dc5d2002600efd31b355af5ab989c3d41fcbe "Hold UI-local state (chat input, terminal layout, sidebar, preferences) in small Zustand stores, persisting only what must survive reload." | chatPreferencesStore and CronJobEditDialog tests |
| c3-0 | system | N.A - root system named to complete the top-down descent; system goal unchanged | c3-0#n3@v1:sha256:5a5a3f2537f84a7b219a0894ea28a714322ae36ef90bcf1963d8ff838d69c0c6 "Run coding agents from a browser on the user's own machine: one local Bun server drives the Claude Agent SDK, the Codex app-server, OpenRouter models, custom An" | No delta |
| c3-1 | container | N.A - parent of c3-102; container goal unchanged | c3-1#n12150@v1:sha256:e6ee951578f4d61705ac19fe636ff75594655216f900a12ae302ea0a1d8607a8 "Render the chat experience: hydrate transcripts, accept input, drive sidebar/settings, and stay synchronized with server state via WebSocket subscriptions." | No delta |
| c3-2 | container | N.A - parent of c3-211 and c3-212; container goal unchanged | c3-2#n13759@v1:sha256:8b34ae9ba46698162f14a3ad04e2cf28b4999741e06e638905211ffac045a066 "Run the local Bun backend: serve HTTP+WebSocket on localhost, coordinate agent turns across the Claude, Codex, Antigravity, OpenRouter and custom-endpoint provi" | No delta |
| c3-3 | container | N.A - parent of c3-301; container goal unchanged | c3-3#n15938@v1:sha256:14758c535c5f7fc755f25004ead7b6d64058321bc3599252e111f640e63dc53e "Publish the wire protocol, core domain types, tool-call normalization, port and branding config that both client and server import — a thin seam that keeps the " | No delta |

## Compliance Refs

| Ref | Why required | Evidence | Action |
| --- | --- | --- | --- |
| ref-provider-adapter | Claude model resolution now follows the live catalog shape the Codex adapter already uses | ref-provider-adapter#n17093@v1:sha256:be878af48182620b11e329c436dd48fd4cf56e9767a5efbc93ed57be198b5121 "Normalize Claude Agent SDK, Codex App Server and Antigravity into one transcript + tool-call model so the UI never branches on provider." | comply |
| ref-strong-typing | SDK ModelInfo rows are narrowed into a typed LiveModelCatalog with the parity-checked liveModelCatalogSchema | ref-strong-typing#n16438@v1:sha256:390cd8fee6d22c17530c1b9551d02cbd40ea33c56574b7ebc313f21961a707af "No any / untyped shapes at boundaries — everything that crosses client↔server, provider↔coordinator, or log↔read-model is a named type in src/shared or the owni" | comply |

## Alternatives Considered

| Alternative | Rejected because |
| --- | --- |
| Move the static opus and sonnet aliases and both defaults to 5.6 | Wrong for Enterprise accounts with 5.6 off and some Bedrock regions, and stale again at the next release; #1730 rejected it |
| Read supportedModels() from a live chat's Query | There may be no chat running when the picker opens, as adr-20261213 found for Codex |
| Use the answer of whichever pooled account is leased next | An alias would resolve to a model another pooled account refuses; requiring agreement keeps every account runnable |
| Pass unknown Claude ids through unchanged | A retired or mistyped id would fail at the API instead of resolving to the account default; the Codex rule (pass through only without a live list) is kept for Codex only |
| Keep a second copy of CodexModelCache for Claude | Two copies of one TTL and in-flight rule; ModelListCache owns it once |

## Risks

| Risk | Mitigation | Verification |
| --- | --- | --- |
| The CLI hangs on supportedModels() | 20 s timeout, the query is closed, and the static catalog is used | claude-models.test.ts timeout test |
| A pooled account cannot be probed | Any failure yields null and the static catalog; error and disabled tokens are not probed | claude-models.test.ts failure and account tests |
| An Enterprise account with 5.6 off shares a pool with a Pro account | Rows on which accounts disagree are dropped, so opus stays claude-opus-5-5 | claude-models.test.ts disagreement test |
| One probe process per account per hour | Probes are cached for an hour and shared between concurrent requests; one probe took 656 ms on the KSEP container | model-list-cache.test.ts |

## Verification

| Check | Result |
| --- | --- |
| bun run test src/server/claude-models.test.ts src/server/provider-catalog.test.ts src/shared/provider-model-types.test.ts src/server/model-list-cache.test.ts | pass; the new Claude assertions fail at the base commit |
| bun run check and bun run check:arch | pass |
