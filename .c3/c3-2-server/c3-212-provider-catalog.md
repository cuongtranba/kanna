---
id: c3-212
c3-version: 4
c3-seal: 31c6e3c416de61a6d2debda4375488a6ef458c5b864b885956a63da1128b5c50
title: provider-catalog
type: component
category: feature
parent: c3-2
goal: Normalize providers, models, reasoning effort levels, and Codex fast-mode flags into a single catalog.
uses:
    - ref-provider-adapter
---

# provider-catalog

## Goal

Normalize providers, models, reasoning effort levels, and Codex fast-mode flags into a single catalog.

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-2 (server) |
| Parent Goal Slice | "Expose a single normalized provider/model catalog server-side" |
| Category | feature |
| Lifecycle | Static module, evaluated on import |
| Replaceability | Replaceable provided typed catalog shape preserved |

## Purpose

Serves the shared provider catalog (`PROVIDERS` in `src/shared/provider-model-types.ts`) to the server and normalizes a requested model, reasoning effort and provider-specific flag against it, merged with custom models, the live Codex list and the models the Claude account reports. Non-goals: actual model invocation, transport.

## Foundational Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Precondition | Shared types defined | c3-301 |
| Input — adapter conventions | Catalog shape derives from adapter | c3-210 |
| Internal state | Static copy of the shared PROVIDERS list | c3-301 |
| Initialization | Imported at first lookup | c3-210 |

## Business Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Outcome | Coordinator and UI agree on provider/model identity | c3-115 |
| Primary path | Lookup by id → returns typed entry | c3-210 |
| Alternate — quick-response | Uses the fixed QUICK\_RESPONSE model constants from shared code, not this catalog | c3-213 |
| Alternate — UI picker | Reads availableProviders from the chat snapshot and the shared PROVIDERS list | c3-301 |

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-provider-adapter | ref | Catalog is adapter vocabulary | must follow | All providers conform |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| Catalog lookup | OUT | getServerProviderCatalog and normalizeServerModel resolve a provider entry and a model id; an unknown model falls back to the default, except a Codex id while no live list is loaded; a bare Claude alias and an unset Claude model resolve to what the account's live list says, and to the static table while none is loaded | c3-210 | src/server/provider-catalog.ts |
| Catalog types | IN | ProviderCatalogEntry and the option types are declared in shared code; nothing is re-exported to the client | c3-301 | src/shared/provider-model-types.ts |
| Custom Anthropic-compatible endpoints | IN/OUT | A model id provider-id/vendor-model resolves to an SdkEndpoint carrying its own base URL, API key, alias model and context window, and the session is respawned when that fingerprint changes | Credentials come from the settings custom providers list; a snapshot carries only a short API key hint, never the key | src/server/sdk-endpoint.ts |
| Provider run traits | OUT | PROVIDER\_RUN\_TRAITS and HARNESS\_TRAITS declare the harness a provider runs through, whether its quota is readable, whether it can be confined and whether it runs in the cloud | c3-251 | src/shared/run-environments/provider-traits.ts |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| Picker desync | Catalog entry added without client release | UI shows wrong options | bun run check against src/server/provider-catalog.ts |
| Type drift | Effort enum widened without consumers | bun run typecheck fails downstream | bun run check plus grep src/client/ for stale enum branches |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| src/server/provider-catalog.ts | c3-212 Contract | Catalog detail | src/server/provider-catalog.ts |
