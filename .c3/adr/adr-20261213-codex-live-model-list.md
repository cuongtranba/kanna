---
id: adr-20261213-codex-live-model-list
c3-seal: b8807a5dddf96e37cb057052b0a88056e4113b19c2f68864180270c3f8120ebe
title: codex-live-model-list
type: adr
goal: Kanna's Codex model picker and the server's Codex model resolution read the model list the installed Codex CLI publishes through app-server `model/list`, instead of a static list that ends at gpt-5.5, and the server stops silently substituting the static default for a Codex model id it does not know.
status: proposed
date: "2026-12-13"
---

## Goal

Kanna's Codex model picker and the server's Codex model resolution read the model list the installed Codex CLI publishes through app-server `model/list`, instead of a static list that ends at gpt-5.5, and the server stops silently substituting the static default for a Codex model id it does not know.

## Context

The Codex catalog in `src/shared/provider-model-types.ts` is hard-coded and went eight months without an update, so gpt-5.6 and every gpt-6.x model could not be picked. `normalizeServerModel` (c3-212) returned the catalog default for any id outside the static list, so a chat, subagent or cron job asking for a newer model ran on gpt-5.5 without saying so, the same bug adr-20260619-openrouter-model-passthrough fixed for OpenRouter. The app-server Kanna already drives (c3-211) answers `model/list` with `{ data, nextCursor }`. `codex-app-server.ts` sits two lines under its MODULE_ALLOWANCES pin, so the listing cannot live on `CodexAppServerManager`.

## Decision

A new module `src/server/codex-models.ts` (owned by c3-211) starts a short-lived app-server through the same injected `SpawnCodexAppServer` port, sends `initialize`, `initialized` and `model/list` with `includeHidden: false` (following `nextCursor`), and kills the child. Each visible model becomes `{ id: Model.model, label: displayName }`: `model` is the slug `thread/start` and `turn/start` take, falling back to `id`. The `isDefault` model becomes the default. `CodexModelCache` keeps the last live list for an hour, shares one in-flight fetch, and answers `list()` with the static catalog when Codex is missing, exits, times out or errors, so nothing regresses. The `settings.listCodexModels` WS command feeds a client store that `useProviderCatalog` and `useLiveProviderCatalog` merge into the Codex entry with `withCodexModels`, which yields to custom Codex models from Settings. On the server, `buildAgentAppSettingsView` carries the cached list as `liveCodexModels`, so `getProviderSettings` resolves Codex ids against it: an id in the live list is kept, an unknown id with a live list falls back to the live default, and an id with no live list cached is passed through so app-server rejects a bad model visibly instead of Kanna substituting gpt-5.5.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-211 | component | Owns the new codex-models module that drives model/list over the app-server port | c3-211#n13562@v1:sha256:4b18a555164c24e622a310d778b4c6c3cfced1867fabd8aa0b169ebd14a91753 "Drive the Codex App Server over JSON-RPC: boot, run turns, translate Codex events into coordinator-friendly shapes." | Code map lists codex-models.ts and its test |
| c3-212 | component | normalizeServerModel accepts the live Codex list and passes unknown ids through when none is cached | c3-212#n13614@v1:sha256:0e2a9c41a7240517217fde2e0d9f8949ce62ef012573c70f4fced59939607fe7 "Normalize providers, models, reasoning effort levels, and Codex fast-mode flags into a single catalog." | Colocated provider-catalog tests cover both paths |
| c3-0 | system | N.A - root system named to complete the top-down descent; system goal unchanged | c3-0#n3@v1:sha256:c9f10a833b3e499d1329f9637c65ac8e7c7b9f78b6210e91ff3f44b8d31e38bc "${GOAL}" | No delta |
| c3-2 | container | N.A - parent of c3-211 and c3-212; container goal unchanged | c3-2#n12929@v1:sha256:87984e312939cc03eed326c220cafc5c1bc82c40e789678100477a162a4901ce "Run the local Bun backend: serve HTTP+WebSocket on localhost, coordinate Claude + Codex agent turns, persist events, and broadcast derived read models." | No delta |

## Compliance Refs

| Ref | Why required | Evidence | Action |
| --- | --- | --- | --- |
| ref-provider-adapter | Codex model resolution must match the shape of its catalog, which is now dynamic like OpenRouter's | ref-provider-adapter#n16367@v1:sha256:6c354267518fab769e6ba895dc71c3d27f8216ea10e1cb84a52a488e8ff7e972 "Normalize Claude Agent SDK and Codex App Server into one transcript + tool-call model so the UI never branches on provider." | comply |
| ref-strong-typing | The model/list response is untyped JSON narrowed in codex-models.ts and carried as a typed CodexModelCatalog with a parity-checked zod schema | ref-strong-typing#n16438@v1:sha256:390cd8fee6d22c17530c1b9551d02cbd40ea33c56574b7ebc313f21961a707af "No any / untyped shapes at boundaries — everything that crosses client↔server, provider↔coordinator, or log↔read-model is a named type in src/shared or the owni" | comply |

## Compliance Rules

| Rule | Why required | Evidence | Action |
| --- | --- | --- | --- |
| rule-strong-typing | codex-models.ts parses untyped app-server JSON; it narrows JsonValue with isJsonObject and typeof checks, with no casts or any | rule-strong-typing#n16632@v1:sha256:7e110467821b764c655f13db69c1331592e23c71af38ac5825037c97b15ea180 "All values crossing a Kanna boundary (client↔server WebSocket envelopes, JSONL events↔read-models, provider adapter↔agent coordinator, shared module exports) mu" | comply |

## Alternatives Considered

| Alternative | Rejected because |
| --- | --- |
| Add gpt-5.6 and the 6.x ids to the static list | Stale again at the next OpenAI release, and it can list a model the installed CLI or account cannot run |
| Add listModels to CodexAppServerManager | codex-app-server.ts is pinned at 957 lines in MODULE_ALLOWANCES and is 955 today; raising the pin is forbidden |
| Read the list from a live chat's app-server | There may be none running when the picker opens |
| Always pass unknown Codex ids through | Once the live list is known, an id outside it cannot run on the installed CLI, so the live default is the better answer for retired ids |

## Risks

| Risk | Mitigation | Verification |
| --- | --- | --- |
| Codex app-server hangs on model/list | 20 s timeout, then the static catalog | codex-models.test.ts fallback tests |
| Persisted chat model no longer offered by the CLI | With a live list it resolves to the live default; with none it reaches app-server, which reports the error | provider-catalog.test.ts |

## Verification

| Check | Result |
| --- | --- |
| bun run test src/server/codex-models.test.ts src/server/provider-catalog.test.ts | pass |
| bun run check:arch | pass |
