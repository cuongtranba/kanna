---
id: c3-102
c3-version: 4
c3-seal: 6e2e55f92de1796f61cc9191b7eea370677c13d45f5dcb7bb664388f05db573d
title: state-stores
type: component
category: foundation
parent: c3-1
goal: Hold UI-local state (chat input, terminal layout, sidebar, preferences) in small Zustand stores, persisting only what must survive reload.
uses:
    - ref-colocated-bun-test
    - ref-strong-typing
    - ref-zustand-store
    - rule-colocated-bun-test
    - rule-strong-typing
    - rule-zustand-store
---

# state-stores

## Goal

Hold UI-local state (chat input, terminal layout, sidebar, preferences) in small Zustand stores, persisting only what must survive reload.

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-1 (client) |
| Parent Goal Slice | "Own the browser-side state surface (Zustand stores, React context, URL routing)" |
| Category | foundation |
| Lifecycle | Module-singleton stores instantiated at app boot |
| Replaceability | Stores can be swapped per-concern as long as typed selector contract holds |

## Purpose

Owns the browser-side state surface as Zustand stores in three forms: singleton per-concern stores (chat input, sidebar view state, terminal layout, preferences) with selective `persist` middleware, the WS-fed stores holding server snapshots (app-wide ones in `kannaStateStore`, fed by `useAppGlobalState`; per-chat ones in `chatStateStore`, fed by `useKannaState`), and the `createScopedStore` factory (`src/client/lib/createScopedStore.tsx`) backing per-instance stores colocated as `<Component>.store.ts` beside their components. Additionally owns the `queryClient` server-cache surface (`src/client/query/queryClient.ts`, React Query) provided to the tree by `App.tsx` for the share page and generated UI. Raw `useState` is banned outside the frozen allowlist by the `no-react-usestate` ast-grep gate. Non-goals: route state and derived render caches — those live elsewhere.

## Foundational Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Precondition | Browser has localStorage available for persisted slices | c3-102 |
| Input — types | Domain types and ports for selector typing | c3-301 |
| Internal state | Per-store slices kept in memory; subset persisted via zustand persist | c3-102 |
| Initialization | Singleton stores are created when their module is imported; scoped stores when their Provider mounts | c3-110 |

## Business Flow

| Aspect | Detail | Reference |
| --- | --- | --- |
| Outcome | Features read/write UI state without prop-drilling or context refactors | c3-110 |
| Primary path | Component calls hook → selector returns slice → setter mutates store | ref-zustand-store |
| Alternate — persistence | Persisted slices rehydrate on next load via zustand persist | ref-zustand-store |
| Failure — corruption | Persisted JSON parse failure resets to initial state | c3-102 |

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-zustand-store | ref | Per-concern store pattern, persist usage | must follow | Each store is one concern |
| ref-strong-typing | ref | Typed selectors and setters | must follow | No any in slice types |
| ref-colocated-bun-test | ref | *.test.ts next to source | must follow | Store tests live alongside |
| rule-strong-typing | rule | All boundary state must be named-type, never any | rule wins on conflict | Enforces ref-strong-typing for store slices |
| rule-colocated-bun-test | rule | Each store file must have a colocated <name>.test.ts | rule wins on conflict | Enforces ref-colocated-bun-test for store tests |
| rule-zustand-store | rule | All stores must use create() + zustand/middleware persist, never custom localStorage | rule wins on conflict | Enforces ref-zustand-store at store-file shape |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| useChatInputStore | OUT | Pending text + send actions | c3-115 | src/client/stores |
| useKannaSidebarStore | OUT | Rail view, sidebar width, collapsed and expanded groups, dialog state; only width and rail view are stored | c3-111 | src/client/stores/kannaSidebarStore.ts |
| useTerminalLayoutStore | OUT | Layout sizes, visibility, persistence | c3-118 | src/client/stores/terminalLayoutStore.ts |
| usePreferencesStore | OUT | Auto-resume on rate limit and this device's text-size override | c3-116 | src/client/stores/preferences.ts |
| useViewportStore | OUT | Measured window size behind one shell-mounted resize subscription; 0 until first measurement | c3-110, c3-111 | src/client/stores/viewportStore.ts |
| usePaneLayoutStore | OUT | ONE persisted pane tree for the whole app — not keyed by project — seeded from the old per-project layout while no tab is open; per-pane UI slices are scoped off it by the pane-scoped store factory | c3-104 | src/client/stores/paneLayoutStore.ts |
| usePaneDragStore | OUT | Transient tab-drag state (dragged tab, hovered pane, drop intent); every write is value-guarded so a drag does not publish a snapshot per pointer move | c3-104 | src/client/stores/paneDragStore.ts |

## Change Safety

| Risk | Trigger | Detection | Required Verification |
| --- | --- | --- | --- |
| Persisted-shape break on schema change | Slice field renamed without migration | Users see reset to defaults after upgrade | Add version/migrate to persist in src/client/stores/; bun run check |
| Store coupling drift | Component imports from another store directly | grep cross-imports | bun run check + audit src/client/stores/ |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| src/client/stores/**/*.ts | c3-102 Contract | One store per concern; setters/selectors typed | src/client/stores |
