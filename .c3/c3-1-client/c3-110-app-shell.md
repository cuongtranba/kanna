---
id: c3-110
c3-version: 4
c3-seal: 834933a4f3deb94df59f9ccb378021fd520e6f6d8f486e9fc1ae0e539e3a801a
title: app-shell
type: component
category: feature
parent: c3-1
goal: 'Own the top-level React shell: routing, Kanna state hook (useKannaState), socket wiring, global keybindings, and layout chrome.'
uses:
    - ref-cqrs-read-models
    - ref-ws-subscription
---

# app-shell

## Goal

Own the top-level React shell: routing, Kanna state hook (useKannaState), socket wiring, global keybindings, and layout chrome.

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-1 (client) |
| Parent Goal Slice | "Subscribe to server snapshots… and stay synchronized with server state via WebSocket subscriptions" |
| Category | feature |
| Lifecycle | Mounts once at boot; unmounts only on full reload |
| Replaceability | Hard to replace — defines container linkages for every feature page |

## Purpose

Composes the React tree at boot: react-router, the central `useKannaState` hook, socket bring-up, global keybinding listeners, and persistent layout chrome (sidebar + page outlet). Non-goals: feature-specific rendering, transcript composition, or business logic.

**Chat slice lifecycle.** `useKannaState` refcounts chat subscriptions in a module-scoped `liveChatSubscriptions` map keyed `${chatId}:${chatResyncNonce}`, so one chat may hold several keys at once and several tabs may share one key. Tearing down the LAST subscription for a CHAT — not for a key — is the moment its `chatStateStore` slice (snapshot + transcript + history cursor) becomes provably unreachable, and is where `releaseChat` is called. Without it the slice outlives every tab that showed the chat: tabs stay mounted behind the pane retention cap, and when one is finally unmounted only the socket subscription was torn down (measured heap 129 → 212 MB across ~30 switches, never recovering; now 99–139 MB, reclaimed). Two weaker signals are wrong and must not be substituted: tab unmount, because two tabs can show one chatId (that is why the refcount exists); and subscription-key teardown, because a resync releases the old nonce key and acquires the new one inside ONE commit, so a key-scoped release wipes a chat that never left the screen and forces a refetch. The release is therefore chat-scoped and deferred by one microtask, by which time a resync's replacement subscription is registered. The key → chatId split takes the LAST colon, since chat ids may contain one. Trade-off: a tab the retention cap has unmounted refetches its transcript when revisited. A mounted tab that is not shown keeps its subscription and its slice stays current, but `useChatSlice` hands its view the slice it last showed, so a session streaming in a background tab costs no transcript render; the render that shows the tab reads the current slice. The live answer text has its own store and is held the same way, through the same `useHeldRead`, only when `rendering.holdHiddenLiveText` is on; it is off by default. `chatResyncNonce` is read live, never held, because a hidden tab must still resubscribe after a gap. The project feeds beside it (`project-git`, `project-commands`) are owned by `useWorkspaceTopics`, which keeps one subscription per open tab or project and never recreates them on a tab switch or a sidebar push.

**One subscription means one snapshot, so nothing may reset the slice of a chat being entered.** The scrollback cursor (`history.olderCursor`) reaches the client on exactly one event — the chat snapshot, through `adoptServerHistory` — and the refcount hands that snapshot only to the consumer that CREATED the subscription. Every later `useKannaState` for the same chat (the route-level hook in App.tsx, plus one per ChatTabRoot) joins a live subscription and is never called back, so any write it makes on mount is the last word on the slice and there is no second snapshot to repair it. An effect that cleared the incoming chat's scrollback state used to sit here: it was correct when this state was GLOBAL (one chat at a time), and became destructive once #624 mapped it onto per-chat slices. Measured on a cold load, the adopt wrote a cursor at t+111ms and the second consumer's reset wiped it at t+788ms, after which `loadOlderHistory` early-returned forever — scrolling to the top showed no loader and fetched nothing. A chat never opened already reads as the empty slice, so entering one has nothing to clear.

## Foundational Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Precondition | Browser DOM ready and auth cookie or anonymous mode resolved | c3-203 |
| Input — socket | One KannaSocket created by KannaSocketProvider and started at mount | c3-101 |
| Input — stores | Preference + layout stores hydrated from localStorage | c3-102 |
| Input — primitives | UI primitives composed throughout chrome | c3-103 |
| Internal state | Snapshots live in kannaStateStore and chatStateStore, fed by useAppGlobalState and useKannaState | c3-102 |

## Business Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Outcome | Every feature page sees a hydrated, route-aware app shell | c3-1 |
| Primary path | Boot → connect socket → subscribe → render <Routes> | ref-ws-subscription |
| Alternate — auth required | Render the full-page password screen until auth status is ready; the socket provider mounts only then | c3-203 |
| Alternate — disconnected | Sidebar shows the Disconnected or Connecting status; route stays mounted | c3-101 |
| Failure — snapshot decode error | The socket drops a frame that is not valid JSON; last good state stays | ref-cqrs-read-models |

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-ws-subscription | ref | How shell opens + threads snapshots | must follow | Single socket per session |
| ref-cqrs-read-models | ref | Consume derived projections, never raw events | must follow | No event-log access on client |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| Mounted <Routes> | OUT | Every workspace route mounts WorkspacePage: chat, board, and each top-level page (home, projects, one project, automations, settings, cron, webhooks, inbox, workflows, boards, plugin pages), so opening a page adds or focuses a workspace tab instead of unmounting the workspace. Page params reach the page as props from its tab, never from the URL | c3-104, c3-112, c3-116, c3-117 | src/client/app/App.tsx |
| useKannaState() hook | OUT | Returns snapshot-derived view models | c3-112, c3-115 | src/client/app/useKannaState.ts |
| Global keybinding handlers | OUT | Every shortcut is one keybinding action in KEYBINDING\_DEFINITIONS (label, group, defaults). useKeyCommands is the one hook that matches a keydown to a table of action handlers, skips a bare key while the user types and claims the key only when the handler acts. App mounts it for the navigation commands that workspaceCommands derives for every fixed page, settings section and plugin page; the quick switcher, sidebar, chat page and inbox mount their own tables. The sidebar number jump and the recent-tab switcher keep their own listeners because they follow held modifiers | c3-111, c3-118 | src/client/hooks/useKeyCommands.ts, src/client/app/workspaceCommands.ts |
| Viewport measurement | OUT | Mounts the single window-resize subscription and owns the responsive widths: BREAKPOINT_MD (768), RAIL_DRAWER_MAX_WIDTH (800), COMPACT_RAIL_MAX_WIDTH (1000), ROOMY_MAX_WIDTH (580) | c3-102, c3-111, c3-112 | src/client/lib/viewport.ts |
| Sidebar swipe gesture | OUT | Window-level swipes open and close the sidebar at RAIL_DRAWER_MAX_WIDTH (800 px) and below, except when the gesture starts inside a surface marked data-swipe-scroll-x — that surface owns its own horizontal scroll, and it advertises the attribute only while it overflows | c3-104 | src/client/app/sidebarSwipeGesture.ts |
| Command feedback | OUT | withCommandFeedback and surfaceCommandError settle an async call and clear or set kannaStateStore commandError, and sendCommandWithFeedback does so for a socket command (failing with a not-connected error when the socket is null); surfaceErrorIn does the same for a component-local error state | c3-102 | src/client/lib/commandFeedback.ts |
| Device presence | OUT | usePushPresence reports push.setPresence on connect and on every visibility or focus change, renews it every 20 seconds while in front, and closes the device notification of the page that is open; pushDeviceListener tells the user when their device could not subscribe again and offers Turn on again | c3-101, c3-244 | src/client/app/usePushPresence.ts |
| Notifications | OUT | deriveNotices is the in-app part of every notification: a waiting session, a failed session, an unread finished session with no background work left, an inbox thread that raises a notification, an unread attention item no session already covers, and an available update, with what needs you first and with the words of src/shared/notifications.ts. The header bell opens that list as the notification center, a titled modal popover with an All and a Needs you filter; useNoticeToasts raises one toast for each notice that arrives after the first full snapshot, except an update, on the page that already shows it and for a silenced session or project, and the chat sound follows the same rule | c3-102, c3-126 | src/client/app/notices.ts |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| Snapshot/projection desync | Hook subscribing to wrong topic | Stale page after server change | bun run test src/client/app/useKannaState.test.ts and manual chat smoke |
| Route regression | Router config edit drops route | 404 on previously-working URL | Manual nav across /chat, /settings, /projects |
| Global keybinding leak | A shortcut added through its own window keydown listener instead of useKeyCommands | The shortcut is missing from Settings and Search, or fires while typing | bun run check:arch (raw-keydown-listeners pin) and bun run test src/client/app/workspaceCommands.test.ts |
| Scrollback permanently dead | Any mount-time write that clears a chat slice field only adoptServerHistory sets | Scrolling a long chat to the top shows no loader and loads no older messages | bun run test src/client/app/useKannaState.scrollback.test.tsx |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| src/client/app/App.tsx | c3-110 Contract | Layout chrome detail | src/client/app/App.tsx |
| src/client/app/useKannaState.ts | c3-110 Contract | Memoization detail | src/client/app/useKannaState.ts |
| src/client/hooks/** | c3-110 Contract | Hook composition allowed | src/client/hooks |
