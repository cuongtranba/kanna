---
id: c3-222
c3-version: 4
c3-seal: f7d3e0eb9c06345f32337c207fbd28b0bc48b0acd6e33213bfa57a1a0011f17b
title: keybindings
type: component
category: feature
parent: c3-2
goal: Persist per-user keybindings in ~/.kanna/keybindings.json and sync them with the client.
uses:
    - ref-local-first-data
---

# keybindings

## Goal

Persist per-user keybindings in ~/.kanna/keybindings.json and sync them with the client.

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-2 (server) |
| Parent Goal Slice | "Persist user keybindings in ~/.kanna/keybindings.json and broadcast them" |
| Category | feature |
| Lifecycle | Singleton store with on-disk persistence |
| Replaceability | Replaceable provided projection + setter contract preserved |

## Purpose

Stores keybinding overrides on disk, exposes a typed projection, and accepts `settings.writeKeybindings` commands from the client. Non-goals: rendering shortcuts, conflict resolution UI.

## Foundational Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Precondition | Home dir resolved | c3-202 |
| Input — paths | getKeybindingsFilePath | c3-305 |
| Input — ws-router | Pushes the keybindings topic over WS | c3-208 |
| Initialization | Loads keybindings on boot | c3-222 |

## Business Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Outcome | Shortcut prefs survive restart and sync across tabs | c3-116 |
| Primary path | UI sets binding → store writes → projection push | c3-208 |
| Alternate — boot | Replays persisted file into projection | c3-222 |
| Failure — write error | Surfaces typed error envelope | c3-208 |

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-local-first-data | ref | Persisted in ~/.kanna/keybindings.json | must follow | No remote sync |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| Keybinding projection | OUT | Map of id → shortcut strings: every keybinding action filled with its default, plus any other id the file holds (a settings section or plugin page the client defines). An empty list means the action has no shortcut | c3-208 | src/server/keybindings.ts |
| settings.writeKeybindings | IN | Replaces the map, keeps ids the server does not define, persists and broadcasts | c3-208 | src/server/keybindings.ts |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| Lost prefs on schema bump | Field rename without migration | Settings reset after upgrade | bun run check against src/server/keybindings.ts |
| Push regression | Setter skips broadcast | Other tabs out of sync | Manual two-tab smoke + grep src/server/ws-router-broadcast.ts for keybinding push |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| src/server/keybindings.ts | c3-222 Contract | Persistence detail | src/server/keybindings.ts |
