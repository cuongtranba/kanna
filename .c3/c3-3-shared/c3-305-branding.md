---
id: c3-305
c3-version: 4
c3-seal: a6167663666f95ed41edb16edf6937772958484917dbee574f045967e084e09c
title: branding
type: component
category: foundation
parent: c3-3
goal: Publish the product name and data-dir constants (kanna, ~/.kanna/data/...).
uses:
    - ref-local-first-data
---

# branding

## Goal

Publish the product name and data-dir constants (kanna, ~/.kanna/data/...).

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-3 (shared) |
| Parent Goal Slice | "Publish app name + data-dir constants used by both containers" |
| Category | foundation |
| Lifecycle | Constants and pure path helpers |
| Replaceability | Replaceable provided constant names preserved |

## Purpose

Exposes the product name and the data-dir path helpers, imported wherever app-name or `~/.kanna/data` would otherwise be hard-coded. Non-goals: filesystem I/O, theming.

## Foundational Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Precondition | TypeScript strict mode | c3-3 |
| Input — package and profile | package.json gives APP_VERSION; KANNA_RUNTIME_PROFILE=dev selects ~/.kanna-dev | c3-305 |
| Internal state | None | c3-305 |
| Initialization | Imported by event store, settings, CLI and app shell | c3-206 |

## Business Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Outcome | Renaming the app touches one file | c3-3 |
| Primary path | Consumer imports APP_NAME or calls getDataDir | c3-206 |
| Alternate — UI title | Client reads constant for window title | c3-110 |
| Alternate — CLI output | CLI prints APP_NAME, CLI_COMMAND and LOG_PREFIX | c3-201 |

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-local-first-data | ref | Anchors the local data path layout | must follow | Single canonical prefix |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| APP_NAME constant | OUT | String used in window titles and UI text | c3-110 | src/shared/branding.ts |
| getDataRootDir and getDataDir | OUT | Data root ~/.kanna (~/.kanna-dev under the dev profile) and its data dir | c3-206 | src/shared/branding.ts |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| Hard-coded literal regression | New consumer hard-codes string | grep finds raw kanna literals | bun run check against src/shared/branding.ts |
| Path migration miss | Constant changed without a data move | Existing data inaccessible | Manual upgrade smoke pairing src/shared/branding.ts and src/server/event-store.ts |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| src/shared/branding.ts | c3-305 Contract | Constant detail | src/shared/branding.ts |
