---
id: c3-104
c3-seal: ebc50bd6a90dd3804e237ad82a63ba25f5a7db4f7495d901ff26bedc30107e1e
title: pane-layout
type: component
category: foundation
parent: c3-1
goal: 'Own the user-editable pane tree: the split/close/move/focus algebra, its persistence as one workspace shared by every project, and the resizable renderer the chat route composes.'
uses:
    - ref-colocated-bun-test
    - ref-strong-typing
    - ref-zustand-store
---

# pane-layout

## Goal

Own the user-editable pane tree: the split/close/move/focus algebra, its persistence as one workspace shared by every project, and the resizable renderer the chat route composes.

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-1 (client) |
| Parent Goal Slice | "Render the chat experience" — the arrangement layer the chat route is composed into |
| Category | foundation |
| Lifecycle | One tree persists for the whole app; panes mount and unmount as the user splits and closes |
| Replaceability | The renderer may swap resize libraries; the pure tree algebra is the stable contract |

## Purpose

Owns the pane tree as a pure data structure and the components that render it: a binary tree of split groups and leaf panes, each pane holding an ordered tab list. Owns split, close, move, focus, reorder, geometric neighbour navigation, size distribution, and repair of untrusted persisted state. Non-goals: what a tab renders (supplied by the host route through a content registry), transcript or terminal behaviour, and any server state.

## Foundational Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Precondition | The chat route supplies a content registry keyed by tab kind; no project needs to be selected — a tab resolves what it needs from its own target | c3-112 |
| Input — persisted layout | One tree rehydrated from local storage, repaired before use | ref-local-first-data |
| Input — content registry | Host maps each tab target kind to a renderer, so panes carry no view-model | c3-112 |
| Internal state | The tree itself plus per-pane scoped UI slices | c3-102 |
| Sizing | Sibling sizes live only in the tree; there is no parallel override map | c3-102 |

## Business Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Outcome | The user arranges chat, changes, and terminals into a layout they control, and it survives reload | c3-1 |
| Primary path | Split a pane → tree gains a group → renderer mounts the new pane without remounting its sibling | c3-112 |
| Alternate — tab open | Tab ids derive from their target, so opening chat or changes twice is idempotent; opening a page whose tab already exists retargets that tab to the new path instead of adding one, which is how a single Settings tab follows its section | c3-112 |
| Alternate — close | Closing the last tab collapses the pane and its parent group cascades away | c3-112 |
| Alternate — not enough room | No pane renders below PANE\_MIN\_EXTENT (360 by 240 px). When the workspace cannot hold every pane at that size, fitPaneTree folds adjacent panes into one tabbed pane for display only, taking the merge with the fewest panes first, then the deepest, then the smallest; the stored tree, its sizes and every tab owner stay as they were, and the columns return when there is room | c3-112 |
| Alternate — reorder | Dropping a tab on another tab places it there (placeTab); Alt+Shift+Left or Right on a focused tab moves it one place (shiftTab); neither ever splits or merges panes | c3-112 |
| Failure — corrupt persisted tree | Repair pass drops unknown nodes, renormalizes sizes, and falls back to the default layout | ref-local-first-data |

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-zustand-store | ref | Layout and per-pane state live in Zustand stores with stable selector refs | must follow | Inline ?? [] fallbacks are a render-loop hazard and are lint-gated |
| ref-strong-typing | ref | Persisted-tree parsing crosses a boundary and must not use unknown or as | must follow | Repair path narrows through JsonValue + isJsonObject from src/shared/json.ts |
| ref-colocated-bun-test | ref | Every pure module carries its test beside it | must follow | The tree algebra is covered before it is rendered |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| Pure tree algebra | OUT | Split, close, move, focus, reorder, navigate and size a layout as pure functions; no DOM, no store | c3-112 | src/client/lib/paneTree |
| Layout repair | OUT | Untrusted persisted state is normalized to a valid tree, deterministically — same input yields the same recovered ids | c3-112 | src/client/lib/paneTree/normalize.ts |
| Tab identity | OUT | A tab id is derived from its target, making open idempotent and chat/changes singletons by construction; a page tab id is its page kind under a page prefix, so each page kind has exactly ONE tab and its target carries the last path visited there | c3-112 | src/client/lib/paneTree/tabTarget.ts |
| SplitContainer | OUT | Renders the tree as nested resizable groups keyed by stable node id, so a split never remounts a sibling | c3-112 | src/client/components/panes/SplitContainer.tsx |
| Content registry | IN | Host supplies one renderer per tab kind; panes hold no view-model of their own | c3-112 | src/client/components/panes/paneContentRegistry.ts |
| Workspace layout store | OUT | Persists ONE tree for the whole app, seeded from the old per-project layout while no tab is open; chats from different projects accumulate as tabs in it, and a terminal tab resolves its owning project from its own id | c3-102 | src/client/stores/paneLayoutStore.ts |
| Tab retention | OUT | Backgrounded tabs stay mounted — active always, terminals uncapped, the rest by recency to a cap — hidden with visibility:hidden plus inert, never display:none. Page and board tabs are unloaded while hidden and take no slot. Tabs not visited since the page loaded are mounted ahead only up to a smaller preload cap, so opening a large workspace does not fetch every session | c3-118 | src/client/components/panes/paneRetention.ts |
| Phone view | OUT | Below BREAKPOINT_MD foldPaneTree folds the tree to one pane carrying every tab in tree order, so no tab is stranded; unmeasured width (0) renders the tree, not the phone view | c3-110 | src/client/components/panes/SplitContainer.tsx |
| Keyboard commands | OUT | Thirteen rebindable actions map to pane intents through one pure resolver; each command's subject is derived in the store, and only modifier-less bindings are suppressed while typing. Resize adds Shift to the focus arrows (modifier matching is exact, so they cannot collide) and moves the DIVIDER the way the arrow points — the sign depends only on the direction pressed, never on where the focused pane sits, so a last child (whose outer edge is the group's own) uses the boundary on its left with that same sign | c3-222 | src/client/components/panes/paneKeyboard.ts |
| Drop geometry | OUT | Pointer over a pane resolves to merge (middle 40% of both axes) or a split toward the proportionally nearest edge; no region of a pane is inert during a drag | c3-112 | src/client/components/panes/paneDropGeometry.ts |
| Phone tab header | OUT | At RAIL\_DRAWER\_MAX\_WIDTH (800 px) and below no strip is drawn: one header names the active tab, and with more than one tab a switcher in it lists every open tab by full name to pick or close. A chat or page tab draws its own header, and the switcher goes into that one | c3-110 | src/client/components/panes/PaneTabStrip.tsx |
| Tab close gestures | OUT | A tab closes by its X button, by a middle-click on the tab body, or by Delete on the focused tab; all are gated on the same closable flag, so no gesture closes what the button will not. The wheel press is defaultPrevented to keep the scrollable strip out of browser autoscroll, and auxclick (not click) is what carries it, so closing never also selects | c3-112 | src/client/components/panes/PaneTabStrip.tsx |
| Tab status indicator | IN | A chat tab draws its status from the SAME table the sidebar row uses (src/client/lib/chatStatusIndicator.ts): the dot takes the icon's slot so an icon-only tab keeps it, the session glyph yields its width first, and the status is named in the tooltip + accessible name so colour never carries it alone | c3-111 | src/client/components/panes/tabPresentation.ts |
| Resize boundary | OUT | Which divider a keyboard nudge moves is resolved purely: walk outward from the focused pane past wrong-axis ancestors to the nearest group on the pressed axis, taking the boundary after the branch or, for a last child, the one before it. The step is half MIN_PANE_FRACTION, so no single press can pin a pane, and a nudge at the floor returns null so held key-repeat causes no re-render | c3-112 | src/client/lib/paneTree/resize.ts |
| Divider affordance | OUT | The grab strip is wider than the hairline it draws and cancels that padding with a negative margin, so a bigger target costs the panes no space; a coarse pointer gets a fingertip-sized strip, which is the whole of the touch resize story since the tree already renders above BREAKPOINT_MD. Lit from the library's data-separator attribute rather than :hover/:active, because a drag holds pointer capture and travels outside the strip | c3-112 | src/client/components/ui/resizable.tsx |
| Tab width preference | IN | How narrow a tab may get before the strip scrolls is a server-backed setting (AppSettingsSnapshot.panes.tabMinWidth), read as a scalar so the selector is reference-stable. Its bounds and default live once in src/shared/pane-tab-width.ts, which app-settings clamps against and the strip floors against — a local copy is how the settings range and the layout floor would drift apart. It has no effect at drawer width, where no strip is drawn | c3-110 | src/shared/pane-tab-width.ts |
| Page tabs | OUT | A top-level page (home, projects, one project, automations, settings, cron, webhooks, inbox, workflows, boards, a plugin page) is a tab of kind page whose path is the last URL visited on it. pageTabs.ts holds the single URL-to-page route table (resolvePageRoute, pageTargetForPath), checking the stack-board route before the single-board route and treating chat and single-board routes as not pages. fallbackPathAfterClose names where to land when the tab owning the URL closes: the focused chat or page, then any chat, then any page, then the root | c3-112 | src/client/lib/paneTree/pageTabs.ts |
| Tab retarget | OUT | openTab on an id that already exists replaces the stored target when the new one differs and keeps the tab where it is, instead of treating open as a no-op, so one tab can follow a changing path | c3-112 | src/client/lib/paneTree/operations.ts |
| Page tab repair | OUT | A persisted page tab whose path no longer resolves to its page kind is dropped during normalization, so a renamed route cannot strand a dead tab in the saved workspace | c3-112 | src/client/lib/paneTree/tabTarget.ts |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| Sibling remount on split | Keying a rendered group on anything but a stable node id | A terminal or transcript loses its scrollback when an unrelated pane is added | bun run test src/client/components/panes/SplitContainer.test.tsx |
| Render loop from an unstable selector | A use*Store selector returning an inline ?? [] / ?? {} | React error #185, caught by the loop-check test | bun run lint:usestate + bun run test src/client/components/panes/SplitContainer.loop.test.tsx |
| Layout lost on a bad persisted tree | Editing the repair pass or the persisted shape | Panes vanish or the app falls back to default on reload | bun run test src/client/lib/paneTree/normalize.test.ts |
| Phone tabs become unreachable | Drawing the desktop strip at drawer width, or dropping the switcher from the header | Only the active tab can be seen on a phone; the others cannot be picked or closed | bun run test src/client/components/panes/PaneTabStrip.mobile.test.tsx |
| Middle-click stops closing tabs | Moving the close off onAuxClick, or letting dnd-kit's sensor claim button 1 | Silent — a wheel press does nothing, or arms an autoscroll instead | bun run test src/client/components/panes/PaneTabStrip.middleClick.test.tsx |
| Tab status drifts from the sidebar | Copying the tone-to-token table into the tab strip instead of importing the shared module | The same chat reads "Running" in the sidebar and shows a plain icon on its tab | bun run test src/client/lib/chatStatusIndicator.test.ts src/client/components/panes/PaneTabStrip.test.tsx |
| Keyboard resize travels against the key | Flipping the nudge's sign for a last child, to make "right" always grow the focused pane | The divider under the focused pane's left edge slides the wrong way; from the other pane the same boundary answers the same key differently | bun run test src/client/lib/paneTree/resize.test.ts src/client/stores/paneLayoutStore.test.ts |
| Two Settings tabs, or Settings forgets its section | Deriving a page tab id from its path instead of its page kind, or making openTab a no-op for an existing id | A second Settings tab appears per section, or the tab reopens on the first section after reload | bun run test src/client/stores/paneLayoutStore.test.ts src/client/lib/paneTree/pageTabs.test.ts |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| src/client/lib/paneTree/**/*.ts | pane-layout Contract | Internal algorithm detail | src/client/lib/paneTree |
| src/client/components/panes/**/*.tsx | pane-layout Contract | Presentation and markup | src/client/components/panes |
| src/client/stores/paneLayoutStore.ts | pane-layout Contract | Persistence key naming | src/client/stores/paneLayoutStore.ts |
