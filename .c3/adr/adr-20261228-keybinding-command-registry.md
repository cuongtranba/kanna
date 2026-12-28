---
id: adr-20261228-keybinding-command-registry
c3-seal: 48a3d96affa990b12b2ae68251f523a6102e303a26feb216b28b634a33715bd1
title: keybinding-command-registry
type: adr
goal: Make every keyboard shortcut one entry in a single keybinding action table, so that a page or action added to the workspace is offered in Search, listed in Settings and dispatched from the keyboard without a second list to remember, and so the user can rebind or unbind any of them, including pages only the client knows about.
status: done
date: "2026-12-28"
---

## Goal

Make every keyboard shortcut one entry in a single keybinding action table, so that a page or action added to the workspace is offered in Search, listed in Settings and dispatched from the keyboard without a second list to remember, and so the user can rebind or unbind any of them, including pages only the client knows about.

## Context

An action was declared in three lists (KEYBINDING\_ACTIONS and DEFAULT\_KEYBINDINGS in src/shared, KEYBINDING\_ACTION\_LABELS in the client) and matched by six separate window keydown listeners. The palette commands that open Home, Projects, Inbox, Automations, Cron, Webhooks and Settings had no shortcut at all, and the server (c3-222) dropped any id outside the fixed list and turned an empty list back into the default, so a plugin page could not be bound and no action could be unbound. The app shell (c3-110) owns the global handlers and the settings page (c3-116) owns the editor.

## Decision

KEYBINDING\_DEFINITIONS in src/shared/app-settings-types.ts is the one table: id, label, group, defaults and whether the binding is modifier-only. The action type, the action list, the defaults and the group membership are derived from it. useKeyCommands is the one hook that turns a keydown into a handler call: it takes a table of id to handler, suppresses a bare key while the user types, and prevents the default only when the handler reports that it acted. Each owner mounts a table typed against its group, so an action added to the session or inbox group without a handler fails the type check. workspaceCommands derives the navigation commands from the navigate group and adds one command per settings section and per plugin sidebar page; App mounts those as key commands, Search lists them and the Keybindings section renders them in groups with a note when two actions share a chord. The server keeps ids it does not define and treats an empty list as no shortcut. Two listeners stay outside the hook because they follow held modifiers rather than one key press: the sidebar number jump and the recent-tab switcher.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-110 | component | The global handlers row now names the single action table and the useKeyCommands hook, and the leak risk names the ratchet that keeps new shortcuts inside it | c3-110#n13188@v1:sha256:cf0e6c68d7814a239fd77d30c20be94d9d8b3f29682d96c6dab1778459814ed6 | ref-cqrs-read-models: the keybindings snapshot is still read from the server projection and never written locally |
| c3-222 | component | The projection is an open map of id to shortcuts and an empty list is a valid value | c3-222#n15135@v1:sha256:cec870f72d8007c1638353c94912320bb292bfc8db06002b657c3d0810bf6aa0 | ref-local-first-data: the map still lives only in the keybindings file under the data root |
| c3-116 | component | The keybindings editor groups its rows, includes settings-section and plugin-page commands and reports shared chords | c3-116#n13499@v1:sha256:28abb5f2a5a0ef37d2cbde94eb99d57100e2fb137d112064142996044b67b389 | ref-cqrs-read-models: the editor sends the whole map through settings.writeKeybindings and renders the snapshot the server returns |

## Alternatives Considered

| Alternative | Rejected because |
| --- | --- |
| One window listener with a global registry of handlers | KannaSidebar, ChatPage and InboxPage receive their keybindings and dom port as props or injected ports, and their tests drive those ports; a module-global registry would need a provider in every such test and a second source for the snapshot |
| Generate a default chord for every command | The Cmd+Alt and Cmd+Ctrl families are already crowded and browsers reserve many chords, so generated defaults would collide; cron, webhooks, settings sections and plugin pages start unbound instead |

## Verification

| Check | Result |
| --- | --- |
| bun run test src/client/app/workspaceCommands.test.ts src/client/lib/keybindings.test.ts src/client/components/panes/paneKeyboard.test.ts src/server/keybindings.test.ts src/ops/parity/keybindings-docs.test.ts | Every fixed page has a command, the Home chord navigates, a user chord opens a settings section, an unbound action stays unbound, the server keeps an unknown id, and the reference page names every action |
| bun run typecheck and bun run lint | Pass |
| bun run check:arch | Passes with the raw-keydown-listeners pin |
