---
id: c3-221
c3-version: 4
c3-seal: d87314890f37e8318fd94ac2b4f6e9aeffbd3f56a0ba28de8a45f82c574115c2
title: external-open
type: component
category: feature
parent: c3-2
goal: Open local paths in the host's file manager, terminal, editor, Preview or default app.
uses:
    - ref-local-first-data
---

# external-open

## Goal

Open local paths in the host's file manager, terminal, editor, Preview or default app.

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-2 (server) |
| Parent Goal Slice | "Bridge in-app links to the host OS without leaking remote endpoints" |
| Category | feature |
| Lifecycle | Stateless command handler bound at boot |
| Replaceability | Replaceable provided open command contract preserved |

## Purpose

Routes UI requests to open local files and folders to the host OS via platform-specific helpers. Non-goals: file content access, remote URL forwarding.

## Foundational Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Precondition | Local-only execution context | c3-2 |
| Input — paths | resolveLocalPath resolves the path; it is not confined to a root | c3-204 |
| Internal state | Stateless | c3-221 |
| Initialization | Registered on ws-router boot | c3-208 |

## Business Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Outcome | Users follow links/files without leaving Kanna | c3-101 |
| Primary path | UI command → spawn open helper | c3-208 |
| Alternate — editor | open_editor runs a preset (cursor, vscode, windsurf, xcode) or a custom template with {path}, {line} and {column} | c3-221 |
| Failure — missing path | open_editor, open_default and macOS open_preview throw Path not found | c3-208 |

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-local-first-data | ref | Dispatches to local host only | must follow | No remote forwarding |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| openExternal(command) | IN | Takes system.openExternal with localPath, an action (open_finder, open_terminal, open_editor, open_preview, open_default) and optional line, column and editor | c3-208 | src/server/external-open.ts |
| OS dispatcher | OUT | Spawns platform open binary | c3-209 | src/server/external-open.ts |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| Open injection | Payload validation skipped | Arbitrary command runs on host | bun run check against src/server/external-open.ts |
| Platform fallback drift | New OS path not handled | Open fails silently | Manual macOS+Linux smoke against src/server/external-open.ts |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| src/server/external-open.ts | c3-221 Contract | Helper detail | src/server/external-open.ts |
