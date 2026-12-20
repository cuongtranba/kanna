---
id: adr-20261220-codex-default-follows-live
c3-seal: 9281cfd3e6b788ae78e290adcd8e27c9ad0d11bd38817ae4793ae3f506d292dc
title: codex-default-follows-live
type: adr
goal: A Codex provider default with no model chosen follows the model Codex itself marks `isDefault` in app-server `model/list`, so a new Codex chat, Codex subagent or Codex cron job starts on Codex's own default instead of the static gpt-5.5, and an explicit choice is kept.
status: proposed
date: "2026-12-20"
---

## Goal

A Codex provider default with no model chosen follows the model Codex itself marks `isDefault` in app-server `model/list`, so a new Codex chat, Codex subagent or Codex cron job starts on Codex's own default instead of the static gpt-5.5, and an explicit choice is kept.

## Context

adr-20261213-codex-live-model-list made the `isDefault` model the default of the cached Codex catalog, but `createDefaultProviderDefaults` and `normalizeCodexPreference` filled an unset Codex preference with `DEFAULT_CODEX_CHAT_MODEL`, and `normalizeProviderDefaults` runs on every settings read, so the composer, the subagent draft and the cron dialog always sent a concrete gpt-5.5 and the server never saw an unset model. Issue #1721 measured it.

## Decision

An empty Codex preference model means "follow Codex's default". `normalizeCodexPreference` keeps an unset or unknown model as the empty string (the first custom Codex model when the user lists their own), and an explicit known id as itself. `resolvePreferredModel` in provider-model-types.ts is the one place an empty preference becomes a concrete id: the merged catalog entry's `defaultModel`, which is the live `isDefault` model when model/list is cached and `DEFAULT_CODEX_CHAT_MODEL` when it is not. The chat composer, the subagent draft, the cron edit dialog and Settings → Providers resolve through it, and `mergedProviderCatalog` is the one composition of the static catalog, the live Codex list and custom models on the client. On the server `providerDefaultSelection` sends no model for an empty Codex preference but keeps its options, so `normalizeServerModel` picks the live default. Settings already stored with `gpt-5.5` are not migrated: that value cannot be told apart from an explicit choice.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-301 | component | Provider preference semantics and the shared resolver live in provider-model-types.ts and provider-defaults.ts | c3-301#n15964@v1:sha256:f052cf0299d7d5dbfada18fbbf1a7e952442b4016787c6c30723382112309b38 "Declare core domain types (projects, chats, turns, transcript entries, provider catalog shape) shared by client and server." | Colocated provider-defaults and provider-model-types tests |
| c3-102 | component | chatPreferencesStore resolves a new Codex composer through the live catalog | c3-102#n12238@v1:sha256:d67b854a4ec698edc79613ae615dc5d2002600efd31b355af5ab989c3d41fcbe "Hold UI-local state (chat input, terminal layout, sidebar, preferences) in small Zustand stores, persisting only what must survive reload." | chatPreferencesStore tests cover live, static and explicit cases |
| c3-0 | system | N.A - root system named to complete the top-down descent; system goal unchanged | c3-0#n3@v1:sha256:c9f10a833b3e499d1329f9637c65ac8e7c7b9f78b6210e91ff3f44b8d31e38bc "${GOAL}" | No delta |
| c3-1 | container | N.A - parent of c3-102; container goal unchanged | c3-1#n12150@v1:sha256:e6ee951578f4d61705ac19fe636ff75594655216f900a12ae302ea0a1d8607a8 "Render the chat experience: hydrate transcripts, accept input, drive sidebar/settings, and stay synchronized with server state via WebSocket subscriptions." | No delta |
| c3-3 | container | N.A - parent of c3-301; container goal unchanged | c3-3#n15938@v1:sha256:14758c535c5f7fc755f25004ead7b6d64058321bc3599252e111f640e63dc53e "Publish the wire protocol, core domain types, tool-call normalization, port and branding config that both client and server import — a thin seam that keeps the " | No delta |

## Compliance Refs

| Ref | Why required | Evidence | Action |
| --- | --- | --- | --- |
| ref-colocated-bun-test | The new and changed tests sit next to the modules they cover | ref-colocated-bun-test#n16552@v1:sha256:21109196beee9320d022834bf1118ff1f09000f2d2b1009e74dd42bb16896135 "Tests sit next to the file under test, named *.test.ts(x), and run on Vitest through vp test inside the Bun runtime — no separate test directory, no second runn" | comply |
| ref-strong-typing | resolvePreferredModel and mergedProviderCatalog are typed shared exports over ProviderCatalogEntry and CodexModelCatalog | ref-strong-typing#n16757@v1:sha256:390cd8fee6d22c17530c1b9551d02cbd40ea33c56574b7ebc313f21961a707af "No any / untyped shapes at boundaries — everything that crosses client↔server, provider↔coordinator, or log↔read-model is a named type in src/shared or the owni" | comply |
| ref-zustand-store | chatPreferencesStore reads the codexModelsStore catalog to resolve a new Codex composer | ref-zustand-store#n16856@v1:sha256:53e3365a2350860110617c32292965a5051709854e758fc7470752136627d86e "Client UI state lives in small Zustand stores scoped by concern (chat input, preferences, sidebar, terminal), persisted selectively via localStorage." | comply |

## Compliance Rules

| Rule | Why required | Evidence | Action |
| --- | --- | --- | --- |
| rule-colocated-bun-test | Tests import from vite-plus/test and run under vp test, next to their files | rule-colocated-bun-test#n16889@v1:sha256:48dcb9602c7cfb6e2a8b3933fc13f87f51f51520d2d99aaa9ab9569233ccff2b "Every Kanna test must sit next to the file under test, share its basename" | comply |
| rule-strong-typing | The resolver crosses client and server through src/shared with named types and no casts | rule-strong-typing#n16951@v1:sha256:7e110467821b764c655f13db69c1331592e23c71af38ac5825037c97b15ea180 "All values crossing a Kanna boundary (client↔server WebSocket envelopes, JSONL events↔read-models, provider adapter↔agent coordinator, shared module exports) mu" | comply |
| rule-zustand-store | The composer resolution is a store function, not JSX logic | rule-zustand-store#n16983@v1:sha256:f4987b0b2521426050c0c2a5307760c102f3ed1e0a9334b074ed1913fe818f64 "All client state in Kanna lives in Zustand stores, and so does every transition of it. Singleton feature state lives under `src/client/stores/<concern>Store.ts`" | comply |

## Alternatives Considered

| Alternative | Why rejected |
| --- | --- |
| Set DEFAULT_CODEX_CHAT_MODEL to gpt-6.3-astra | Stale at Codex's next default, and wrong for accounts Codex does not default to it, since isDefault is per account |
| Resolve on the server only | The composer already sends a concrete id, so the server never sees an unset model |
| Treat a stored gpt-5.5 as unset | Cannot be told apart from an explicit choice and raises the default spend; left to the owner |

## Verification

| Check | Result |
| --- | --- |
| bun run test src/shared/settings/provider-defaults.test.ts src/shared/provider-model-types.test.ts src/shared/turn-model-selection.test.ts src/client/stores/chatPreferencesStore.test.ts src/client/lib/subagentDraft.test.ts src/client/app/CronJobEditDialog.test.tsx | passes; the new assertions fail at the base commit |
| bun run check and bun run check:arch | pass |
