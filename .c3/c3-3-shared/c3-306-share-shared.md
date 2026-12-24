---
id: c3-306
c3-version: 4
c3-seal: 8190820033d990a68fb38a34267f3decfbbe65d8060da454fc242d93588c84a5
title: share-shared
type: component
category: foundation
parent: c3-3
goal: Expose the tunnel share mode with its CLI flag rules, and the read-only session-share types that client and server both import.
uses:
    - ref-strong-typing
    - rule-strong-typing
---

# share-shared

## Goal

Expose the tunnel share mode with its CLI flag rules, and the read-only session-share types that client and server both import.

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-3 (shared) |
| Parent Goal Slice | "Define share/tunnel DTOs shared between client and server" |
| Category | foundation |
| Lifecycle | Pure types and small helpers |
| Replaceability | Replaceable provided exported type shapes preserved |

## Purpose

Holds `ShareMode` for the `--share` and `--cloudflared` flags, its flag helpers, and the guard that refuses them together with `--host` or `--remote`. Also covers read-only session-share types under `src/shared/session-share/` (`ChatSnapshot`, `ShareError`, `ShareSummary`, etc.) imported by both client and server for the session-share feature (c3-228). ChatSnapshot is a union of version 1 (flattened messages, still served for links minted before) and version 2 (TranscriptEntry list plus FrozenDataset rows keyed by datasetFreezeKey); readers branch on version. Non-goals: tunnel runtime, classifier logic.

## Foundational Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Precondition | TypeScript strict mode | c3-3 |
| Input — shared types | Session-share snapshots embed TranscriptEntry | c3-301 |
| Internal state | None | c3-306 |
| Initialization | share.ts imported by CLI, server share and analytics; session-share by client and server | c3-218 |

## Business Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Outcome | CLI and server agree on the share mode; share UI and server use one session-share shape | c3-218 |
| Primary path | CLI parses the flag into ShareMode → server share opens the tunnel → CLI prints the URL and terminal QR | c3-218 |
| Alternate — session share | Client mints, lists and revokes chat links through the SHARE_CMD commands and ShareSummary | c3-228 |
| Alternate — named tunnel | A token ShareMode runs a named Cloudflare tunnel, whose public hostname may stay unknown | c3-218 |

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-strong-typing | ref | Typed share DTOs | must follow | No any in payloads |
| rule-strong-typing | rule | Compliance target added by c3x wire; refine what must be reviewed or complied with before handoff. | wired compliance target beats uncited local prose | Added by c3x wire for explicit compliance review. |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| Share mode exports | OUT | ShareMode, ShareCliFlag, isShareEnabled, isTokenShareMode, getShareCliFlag, assertNoHostOverride | c3-218 | src/shared/share.ts |
| Session-share exports | OUT | ChatSnapshot, FrozenDataset, ShareError, ShareSummary and the SHARE_CMD names | c3-228 | src/shared/session-share/types.ts |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| Cross-wire drift | Type renamed only on one side | typecheck fails on consumer | bun run check against src/shared/session-share/types.ts |
| Field marked required without migration | DTO required-flag flipped | Old client breaks at runtime | Manual mixed-version smoke pairing src/server/session-share/http-routes.ts and src/client/api/share.ts |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| src/shared/share.ts | c3-306 Contract | DTO detail | src/shared/share.ts |
