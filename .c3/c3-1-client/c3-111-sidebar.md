---
id: c3-111
c3-version: 4
c3-seal: 9ac1822672a19c811f45e11478fd7fd6c0bdb072ecec529602cd522de8376e6f
title: sidebar
type: component
category: feature
parent: c3-1
goal: 'Render the sidebar: a Sessions view (pinned and recent chats) and a By project view (project groups), with live status dots, drag-to-reorder project groups and number-key jumps.'
uses:
    - ref-cqrs-read-models
    - ref-zustand-store
    - rule-zustand-store
---

# sidebar

## Goal

Render the sidebar: a Sessions view (pinned and recent chats) and a By project view (project groups), with live status dots, drag-to-reorder project groups and number-key jumps.

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-1 (client) |
| Parent Goal Slice | "Render hydrated transcripts… Accept user input… drag-to-reorder projects" |
| Category | feature |
| Lifecycle | Mounts inside app-shell; persists across route changes |
| Replaceability | Replaceable provided sidebar projection contract preserved |

## Purpose

Renders the navigation rail in two views, Sessions (the default) and By project: chats, project groups, live agent status dots, drag-to-reorder, number-key shortcuts to jump chats. Non-goals: chat content, project creation flow, agent control.

## Foundational Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Precondition | App-shell mounted and socket subscribed | c3-110 |
| Input — sidebar projection | Server sidebar snapshot (SidebarData) streamed over WS | c3-207 |
| Input — sidebar store | Rail view, width, collapsed and expanded groups | c3-102 |
| Input — primitives | Buttons, popover, dialog, tooltip | c3-103 |
| Internal state | Number-jump hint flag, resize flag, bulk selection | c3-111 |

## Business Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Outcome | User can navigate or reorder projects without leaving the sidebar | c3-1 |
| Primary path | Render projection → click chat → route push | ref-cqrs-read-models |
| Alternate — drag reorder | dnd-kit reorder → optimistic order in kannaStateStore → sidebar.reorderProjectGroups command; a failure clears the optimistic order | ref-zustand-store |
| Alternate — number jump | Number key handler maps to nth chat, focuses route | c3-111 |
| Failure — empty projection | Sessions says "No sessions yet. Start one from Home or Projects."; By project says "No conversations yet"; still allow add | c3-117 |

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-cqrs-read-models | ref | Read the sidebar projection, never raw events | must follow | Server owns derivation |
| ref-zustand-store | ref | Rail view, width and group folding live in the sidebar store; the server owns project order | must follow | One sidebar store |
| rule-zustand-store | rule | Compliance target added by c3x wire; refine what must be reviewed or complied with before handoff. | wired compliance target beats uncited local prose | Added by c3x wire for explicit compliance review. |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| Mounted sidebar tree | OUT | Renders projects + chats; click navigates | c3-110 | src/client/app/KannaSidebar.tsx |
| Drag-end command | OUT | sidebar.reorderProjectGroups command with the new project order | c3-208 | src/client/components/chat-ui/sidebar/LocalProjectsSection.tsx |
| Number-jump callback | IN/OUT | KannaSidebar registers its own window key listeners; the module resolves a key to a chat position | c3-110 | src/client/app/sidebarNumberJump.ts |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| Reorder desync | Optimistic order kept after the server has answered | Project groups show an order the server does not have | bun run test src/client/app/useAppGlobalState.test.ts plus manual reorder smoke |
| Drag breaking accessibility | dnd-kit upgrade | Keyboard reorder fails | bun run check + keyboard nav smoke on src/client/components/chat-ui/sidebar/LocalProjectsSection.tsx |
| Stored width lost to the clamp | Viewport clamp written back to storage instead of only to the rendered width | Sidebar never returns to the user's chosen width after the window widens | bun run test src/client/stores/kannaSidebarStore.test.ts + widen-window smoke |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| src/client/app/KannaSidebar.tsx | c3-111 Contract | Layout/skin detail | src/client/app/KannaSidebar.tsx |
| src/client/app/sidebarNumberJump.ts | c3-111 Contract | Key map detail | src/client/app/sidebarNumberJump.ts |
