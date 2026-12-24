---
id: c3-115
c3-version: 4
c3-seal: c31dcf9ce3446ba8d6f0baea56efe523034bb7aeceaeece7012c8b0647a8ea28
title: chat-ui-chrome
type: component
category: feature
parent: c3-1
goal: 'Provide the composer and chat chrome: input dock, provider/model/effort pickers, attachment controls, queued message alignment.'
uses:
    - ref-provider-adapter
    - ref-zustand-store
    - rule-zustand-store
---

# chat-ui-chrome

## Goal

Provide the composer and chat chrome: input dock, provider/model/effort pickers, attachment controls, queued message alignment.

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-1 (client) |
| Parent Goal Slice | "Accept user input: chat composer, provider/model switches" |
| Category | feature |
| Lifecycle | Mounts inside chat-page for active session |
| Replaceability | Replaceable provided composer command contract preserved |

## Purpose

Owns the composer and surrounding chrome: Lexical rich-text editor input, provider/model/effort pickers, attachment controls, queued message indicator, send action. Non-goals: transcript rendering, server command execution, chat history.

## Foundational Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Precondition | Chat-page provides session context | c3-112 |
| Input — chat input store | Pending text + Lexical editor state, attachments | c3-102 |
| Input — preferences | Theme, provider/model defaults | c3-102 |
| Input — primitives | Lexical contenteditable editor, popover, select, tooltip | c3-103 |
| Input — provider catalog types | Provider/model/effort options | c3-301 |
| Composer editor | Lexical 0.54 (nodes + plugins + serialize) under src/client/components/lexical | c3-1 |

## Business Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Outcome | User sends a message to the agent with chosen provider/model | c3-1 |
| Primary path | Type → choose model → click Send → emit chat.send command | c3-208 |
| Alternate — mention/slash picker | @ and / typeahead open at start OR after whitespace (not only line start); Arrow keys navigate with scroll-into-view; Enter or click inserts a chip node, never submits; the slash list is project-keyed so a new chat renders it with no fetch. Disk-scanned entries show on every provider, since c3-210 expands them itself; entries of scope cli show only where the provider expands slash commands | c3-231 |
| Alternate — drag-attach | Drop file → upload → reference inserted in payload | c3-217 |
| Alternate — provider switch | Picker writes to preferences store; persists across sessions | ref-zustand-store |
| Failure — send rejected | Composer clears; the message is kept in the store as a held send with its reason, Restore and Discard | c3-115 |

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-provider-adapter | ref | Use normalized catalog, not per-provider forms | must follow | One UI for all providers |
| ref-zustand-store | ref | Persist pending input + preferences | must follow | Survives reload |
| rule-zustand-store | rule | All local UI state in chat-ui-chrome lives in zustand stores, not React state | wired compliance target beats uncited local prose | Added by c3x wire for explicit compliance review. |
| c3-231 | ref | Picker reads a project-keyed store fed by the project-commands snapshot: every local scope, no merge, no loading state | wired compliance target beats uncited local prose | Local-skill catalog wiring |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| Composer component | OUT | The one session composer: card, Lexical editor and its plugins, attachment strip and preview, attach button, preference controls. ChatInput adds immediate uploads, held sends, stop and the cron lock; the start surface adds its project picker, drafts and files held until the send. Neither reimplements a composer part | c3-112, c3-117 | src/client/components/chat-ui/Composer.tsx |
| Send callback | OUT | Calls socket command chat.send with provider/model | c3-101 | src/client/components/chat-ui |
| Attachment controls | OUT | Opens file picker; pushes to upload pipeline | c3-217 | src/client/components/chat-ui |
| Public link button | OUT | Renders one "Public link" control in the chat header (a menu item in the roomy layout); opens the share popover, which sends share.mint and share.revoke | c3-228 | src/client/components/chat-ui/ChatNavbar.tsx |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| Provider/model mismatch | Catalog type change | Picker shows wrong options | bun run check against src/client/components/chat-ui |
| Lost draft on reload | Persistence regression | Pending text disappears | bun run check + manual reload smoke against src/client/stores/ |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| src/client/components/chat-ui/**/*.tsx | c3-115 Contract | Layout/skin detail | src/client/components/chat-ui |
