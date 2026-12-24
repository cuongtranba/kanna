---
id: adr-20261224-claude-models-follow-account
c3-seal: 3c01c2151ec2737f6802d10744d465ef65c798c71c1db8b89d0c7af7bcbdb4d6
title: claude-models-follow-account
type: adr
goal: A bare Claude alias (`opus`, `sonnet`, `haiku`, `fable`) and an unset Claude default run the model Claude Code resolves them to for the signed-in account, and a Claude model Kanna's table does not list yet runs as itself instead of turning into another family.
status: proposed
date: "2026-12-24"
---

## Goal

A bare Claude alias (`opus`, `sonnet`, `haiku`, `fable`) and an unset Claude default run the model Claude Code resolves them to for the signed-in account, and a Claude model Kanna's table does not list yet runs as itself instead of turning into another family.

## Context

`PROVIDER_CATALOG` in `src/shared/provider-model-types.ts` maps the aliases and both Claude defaults by hand, and they said 5.5 while Claude Code resolved them to 5.6. Moving the table to 5.6 was rejected in #1730, because Enterprise plans keep 5.6 off until an admin enables it and some Bedrock regions lack it. The Agent SDK publishes the account's own answer through `Query.supportedModels()`, where each row carries a `resolvedModel`. Codex already reads its list live (adr-20261213-codex-live-model-list, adr-20261220-codex-default-follows-live), but that list gives way to any Codex row in Settings, and every settings file holds seeded rows, so the same rule would leave Claude aliases on 5.5 for everyone.

## Decision

`src/server/claude-models.ts` starts a one-shot `query()` whose prompt never yields, reads `supportedModels()` and closes it. `LiveModelCache` and `readModelList` in `live-model-list.ts` own the hour-long cache, the timeout and the fallback for both Claude and Codex. The CLI reads the list once at startup, so a cron job or subagent that runs before a browser connects also gets it, and `settings.listClaudeModels` refreshes it and carries it to the client, answering null when there is no answer.

`withClaudeModels` lays the list over the catalog after the Settings rows are merged. It moves each bare alias and the default to the row the account names, adds a model Kanna does not ship, and leaves out a built-in the user deleted. `LiveModelCatalogs` carries both live lists as one value.

An empty preference and a bare alias are stored as written and resolved when used, by `resolvePreferredModel` on the client, `normalizeServerModel` for a turn and `withResolvedClaudeModel` for a subagent. An explicit id keeps its model, and stored 5.5 ids are not migrated, because they cannot be told apart from a deliberate choice. The static `defaultModel` becomes `DEFAULT_CLAUDE_CHAT_MODEL`, so there is one built-in Claude default (Opus 5.5) instead of Opus for a new chat and Sonnet for an unknown id.

The probe runs with the credential a chat runs with: one usable account leased from the token pool, or the CLI's own login when the pool holds no token. When the pool has tokens but none is usable, no list is read, since another login could name models these accounts lack. One answer serves every chat, so accounts with different models in one pool should name full ids.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-212 | component | Owns claude-models.ts and live-model-list.ts, and resolves aliases and the default against the account's list | c3-212#n14445@v1:sha256:0e2a9c41a7240517217fde2e0d9f8949ce62ef012573c70f4fced59939607fe7 "Normalize providers, models, reasoning effort levels, and Codex fast-mode flags into a single catalog." | ref-provider-adapter: one catalog shape for both live lists |
| c3-213 | component | Its pooled one-shot credential moves to claude-one-shot-credential.ts and is shared with the model probe | c3-213#n14491@v1:sha256:3eeb4ac39d81fc02f4f7b72be2288061673c43e0c4bbca5633c150e5744d2d1d "Execute lightweight structured queries (titles, commit messages) through the configured OpenAI-compatible provider when enabled, then Claude Haiku, then Codex." | Quick-response behaviour is unchanged |
| c3-301 | component | LiveModelCatalogs, withClaudeModels and the preference rules live in the shared provider types | c3-301#n16478@v1:sha256:f052cf0299d7d5dbfada18fbbf1a7e952442b4016787c6c30723382112309b38 "Declare core domain types (projects, chats, turns, transcript entries, provider catalog shape) shared by client and server." | ref-strong-typing: the wire shape is derived from liveModelCatalogSchema |
| c3-102 | component | liveModelsStore replaces codexModelsStore, and a new Claude composer resolves through it | c3-102#n12783@v1:sha256:d67b854a4ec698edc79613ae615dc5d2002600efd31b355af5ab989c3d41fcbe "Hold UI-local state (chat input, terminal layout, sidebar, preferences) in small Zustand stores, persisting only what must survive reload." | The store stays one reference-stable selector |

## Compliance Refs

| Ref | Why required | Evidence | Action |
| --- | --- | --- | --- |
| ref-provider-adapter | Claude and Codex live lists must reach the UI in one shape | ref-provider-adapter#n17093@v1:sha256:be878af48182620b11e329c436dd48fd4cf56e9767a5efbc93ed57be198b5121 "Normalize Claude Agent SDK, Codex App Server and Antigravity into one transcript + tool-call model so the UI never branches on provider." | comply |
| ref-strong-typing | The list crosses the WebSocket as a schema-derived type | ref-strong-typing#n17144@v1:sha256:390cd8fee6d22c17530c1b9551d02cbd40ea33c56574b7ebc313f21961a707af "No any / untyped shapes at boundaries — everything that crosses client↔server, provider↔coordinator, or log↔read-model is a named type in src/shared or the owni" | comply |

## Alternatives Considered

| Alternative | Rejected because |
| --- | --- |
| Move the static aliases to 5.6 | Breaks Enterprise and Bedrock accounts without 5.6, and is stale again at the next release (#1730) |
| Let Settings rows win, as withCodexModels does | Every settings file holds seeded Claude rows with 5.5 aliases, so nobody would get the live answer |
| Read supportedModels() from a running chat | There may be none when the picker opens or a cron job fires |
| Probe every pooled account and keep only shared models | One process per account each hour, for a case a full model id already solves |

## Verification

| Check | Result |
| --- | --- |
| bun run test src/server/claude-models.test.ts src/server/provider-catalog.test.ts src/shared/settings/provider-defaults.test.ts src/client/stores/chatPreferencesStore.test.ts | pass; the new assertions fail without the change |
| bun run check and bun run check:arch | pass |
| Live probe on a signed-in account | opus and the default resolve to claude-opus-5-6, sonnet to claude-sonnet-5-6 |
