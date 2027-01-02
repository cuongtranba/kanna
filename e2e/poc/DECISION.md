# React guardrail and render quality gate: decision record

Status: proposed, nothing here is wired into production. Measured on `origin/main` at `d68934d1` (v1.163.3), macOS, 2027-01-02.

## Decision

Build the gate from what Kanna already runs: Oxlint's native React rules, the ast-grep rules in `rules/`, the `check:arch` ratchets, and the existing fiber probe in `e2e/react-render-probe.ts`. Add no dependency.

The reason is in the measurements. The waste that exists today comes from one broad context subscription, which no lint rule on the candidate list can see. The patterns those rules do see are either already at zero or are keyed on `useState`, which Kanna bans. So the static gate closes the cheap holes and stops regressions, and the runtime contract is what actually proves render behaviour.

Two things stay open and are conditional:

- **Token-level streaming is unmeasured.** The fixture agent emits whole assistant messages, never `chat.live` text deltas (`e2e/fixture-agent/claude.ts:95-101`). A token-streaming contract needs the fixture to emit partial stream events first.
- **WebKit is unverified.** The proof-of-concept spec timed out in its first test under WebKit and I did not investigate.

## What is already true

Measured with the proof-of-concept spec on the production bundle, three Chrome runs and one Firefox run. Figures are Chrome run 1 unless a row says otherwise. "Renders" are component renders that React committed inside the region; "DOM" is MutationObserver records inside it.

| Journey | Region | Renders | DOM | Verdict |
| --- | --- | --- | --- | --- |
| Type 20 characters | sidebar, header, earlier rows | 0 | 0 | holds, 4 of 4 runs |
| Type 20 characters | composer | 2,106 | 74 | identical in 4 of 4 runs; about 105 renders per keystroke |
| Another session streams 12 to 15 entries | whole open pane and sidebar | 0 | 0 | holds, 0 commits |
| Click on the transcript, no action | whole app | 0 | 0 | holds, 0 commits |
| Idle for 300 frames | whole app | 0 | 0 | Chrome; see noise below |
| Own session streams 15 entries | sidebar | 0 | 0 | holds |
| Own session streams 15 entries | header | 3,135 | 0 | **waste: 209 renders per entry, no DOM change** |
| Own session streams 15 entries | earlier rows | 75 | 0 | **waste: every mounted row, once per entry** |
| Own session streams 15 entries | composer | 2,265 | 45 | **151 renders per entry; the 3 DOM writes per entry are unexplained** |
| Scroll a 60-turn chat by 20 wheel steps | sidebar | 0 | 0 | holds |
| Scroll a 60-turn chat by 20 wheel steps | header | 219 | 0 | **waste** |
| Scroll a 60-turn chat by 20 wheel steps | composer | 124 | 6 | not yet classified |
| Switch between two open sessions | sidebar | 656 | 4 | identical in 4 of 4 runs |
| Switch between two open sessions | whole app | 3,312 | 34 | identical in 4 of 4 runs |

Raw data: `e2e/poc/baseline/{run1,run2,run3,firefox}.json`.

### Root cause of the waste

- `useKannaState` returns one memoized object of about 30 fields whose dependencies include `chatSnapshot`, `messages`, `runtime`, `latestToolIds` and `queuedMessages` (`src/client/app/useKannaState.ts:726-758`). Every chat op replaces it.
- `ChatTabContent` reads that whole object (`src/client/app/ChatPage/ChatTabContent.tsx:187`), so it renders on every entry.
- `ChatNavbar` is a plain function component rendered by it (`ChatTabContent.tsx:576`, `src/client/components/chat-ui/ChatNavbar.tsx:268`), so the header follows.
- `handleChatSubmit` lists the whole `state` as a dependency (`ChatTabContent.tsx:287-294`), so the memoized `ChatInput` gets a new `onSubmit` each time and the composer follows.
- `KannaTranscriptRow` is memoized on `row` but reads the whole `TranscriptActionsContext` (`src/client/app/KannaTranscript.tsx:548-566`), whose value depends on `latestToolIds`, `runtimeStatus` and `queuedMessages` (`ChatTabContent.tsx:370-456`), so every mounted row renders once per entry.
- The sidebar keeps a 30-second `nowMs` tick in its store (`src/client/app/KannaSidebar.tsx:149,359-365`). The Firefox run caught one: 328 sidebar renders, 0 DOM writes.

None of these is a hook misuse. They are broad subscriptions, which is why the runtime contract, not lint, has to own them.

### Static audit

Production files only (765 files under `src/client`, 358 of them `.tsx`).

| Pattern | Population | Evidence |
| --- | --- | --- |
| `useEffect` / `useLayoutEffect` | 238 / 19 | 106 and 15 files |
| `useState` | 8 calls, 7 files | banned elsewhere by `rules/no-react-usestate.yml` |
| Effect body that writes a store or calls a setter | 65 sites, 26 files | proposed rule `e2e/poc/guard-rules/effect-writes-store.yml`; for example `useKannaState.ts:403,405,445,481`, `RightSidebar.tsx:305-340,608-621,1452`, `ChatTabContent.tsx:538-540` |
| React lint suppressions | 20 | `react-hooks/exhaustive-deps` 7, `refs` 6, `purity` 4, `set-state-in-effect` 3 |
| Whole-store subscription | 1 | `src/client/components/genui/useElementUiState.ts:21` |
| Fresh array or object built inside a selector | 0 | proposed rule `fresh-selector.yml` |
| `setState` in render, derived state in an effect, constructed context value, nested component | 0 each | Oxlint native rules |
| Listener or timer with no cleanup | 4 one-shot timers | `KannaSidebar.tsx:427`, `TerminalPane.tsx:437`, `NewProjectModal.tsx:70,77`, `app-dialog.tsx:76`; no leaked subscription found |
| `useSyncExternalStore` | 1 | `src/client/stores/heldRead.ts:22`, snapshot is the store's own reference |
## Candidate tools

| Candidate | Result on Kanna | Decision |
| --- | --- | --- |
| Oxlint native React rules (already installed, v1.99) | `set-state-in-render`, `no-deriving-state-in-effects`, `jsx-no-constructed-context-values`, `no-unstable-nested-components` report 0 today and catch their fixtures | **Adopt as errors now** |
| `eslint-plugin-react-hooks` compiler diagnostics | Already on through Oxlint (`lint.config.ts`, "react-hooks/*"), blocking because `bun run lint` denies warnings | **Keep**; ratchet its 20 suppressions |
| `@eslint-react/eslint-plugin` 5.30 | 256 findings with the strict preset, mostly naming and React 19 migration style. Unique value: 7 leaked timer or listener reports. Needs ESLint and typescript-eslint, which refuses TypeScript 7 | **Reject** for now; overlap with native rules, second linter to maintain |
| `eslint-plugin-react-you-might-not-need-an-effect` 1.4 | 2 derived-state, 1 prop-adjust, 76 `no-event-handler`, 10 `no-pass-data-to-parent`. It tracks `useState` setters, so it sees 3 of the 65 store-writing effects | **Reject as a gate**; usable as an occasional audit |
| `eslint-plugin-react-perf` (native in Oxlint as `react-perf`) | 836 findings in 146 files; flags an inline handler on a plain `<button>`; none of the measured waste is at a flagged site | **Reject** |
| `@tanstack/eslint-plugin-query` | 3 query or mutation calls in 3 files | **Reject**, not relevant |
| `react-scan` | Overlay for a person to watch; the existing probe already gives per-region counts deterministically | **Reject** as a dependency |
| React Compiler | Oxlint reports 22 compiler bail-outs in 13 files; it would not narrow a context subscription | **Defer** |
| Existing ast-grep rules | `no-unstable-selector-fallback` and `no-unstable-hook-fn-arg` catch their targets; three bypasses found (below) | **Extend** |

Cost today: `bun run lint` 4.1 s, `bun run lint:usestate` 1.8 s. The ESLint trial added 2.3 s plus 155 packages. I did not test loading the ESLint plugins through Oxlint's JS-plugin bridge.

### Guard fixtures and bypass resistance

27 fixtures in `e2e/poc/guard-fixtures`, run by `e2e/poc/guard-matrix.sh`.

| Fixture | Shipped gates | With the proposed rules |
| --- | --- | --- |
| Selector `?? []` | caught | caught |
| Same, store hook aliased to another name | caught by `no-unstable-hook-fn-arg` | caught |
| Selector hoisted to module scope, `?? []` inside | **missed** | missed statically; zustand fails on first mount, so the mount tests and the browser contract catch it |
| Selector returns `.filter()`, `Object.values()` or an object literal | **missed** | caught by `fresh-selector.yml` |
| Same wrapped in `useShallow`, or returning a primitive | clean | clean |
| `useState` derived in an effect | caught | caught |
| Same through `import { useEffect as ue, useState as us }` | caught | caught |
| Same through `import * as R from "react"` | **missed by Oxlint and by the `useState` ban** | caught by `react-import-forms.yml` |
| Same through a local re-export of React's hooks | **missed** (only the inline-function rule fires, by accident) | caught at the re-export |
| Same with an `oxlint-disable-next-line` and a reason | **passes lint and `lint:comments`** | population goes 20 to 21, so the ratchet fails |
| Store written in an effect (`getState().setX` or a selected action) | **missed by every tool tried** | counted by `effect-writes-store.yml` |
| Store written during render | missed | missed; left to the runtime contract |
| Context value built inline, both `<Ctx.Provider>` and React 19 `<Ctx>` | not enforced | caught |
| Component defined during render | caught (`static-components`) | caught |
| Inline handler on a DOM element | clean | clean; `react-perf` would flag it |
| Listener with cleanup | clean | clean |

## The gate

```mermaid
flowchart TD
  A["Agent edits src/client"] --> B["Post-edit: bun run lint + lint:usestate, about 6 s"]
  B -->|fail| A
  B --> C["Commit: gitleaks + commit-msg hooks"]
  C --> D["Pull request"]
  D --> E["Test workflow: Oxlint, ast-grep, check:arch ratchets, typecheck, unit tests"]
  D --> F["New job: render contracts, Playwright on the production bundle"]
  E -->|"new violation or pin grew"| A
  F -->|"unaffected region rendered or budget exceeded"| A
  E --> G{"Touches a gate file?"}
  F --> G
  G -->|"yes: lint.config.ts, rules/, src/ops/, render contract spec"| H["Owner approval required"]
  G -->|no| I["Squash-merge"]
  H --> I
  I --> J["Post-merge: full E2E suite, non-blocking"]
  subgraph Runtime["What the render contract job observes"]
    S["Server event over WebSocket"] --> T["zustand store write"]
    T --> U["Subscribed components render"]
    U --> V["React commit: probe counts renders per region"]
    V --> W["DOM mutation: MutationObserver per region"]
  end
  F -.-> S
```

### Static, blocking on every pull request

1. **Errors now, zero migration.** Add `react/set-state-in-render`, `react/no-deriving-state-in-effects`, `react/jsx-no-constructed-context-values` and `react/no-unstable-nested-components` to `lint.config.ts`.
2. **Errors now, zero migration.** Extend `rules/no-unstable-selector-fallback.yml` to fresh arrays and objects built in a selector, exempting `useShallow`.
3. **Errors now, one scoped exception.** A new ast-grep rule bans aliased hook imports from `react`, a namespace import under any name but `React`, and re-exports from `react`. `src/client/plugins/hostModuleRegistry.ts:2` keeps its namespace import because it hands the module to plugins. The 14 files that write `import * as React` stay legal, because the existing rules already match `React.useState`.
4. **Ratchet.** A `PATTERN_BUDGETS` entry pins React lint suppressions in `src/client` at 20. The existing mechanism fails when the count grows and when it shrinks without the pin being lowered.
5. **Ratchet, second phase.** Pin store-writing effects at 65. This needs `check:arch` to count ast-grep matches, which it cannot do today, and a review of precision first: the sample mixes real derived state with legitimate resets on chat change.

Not banned: `useEffect`, inline callbacks, and missing `useMemo`, `useCallback` or `memo`. `useState` stays as the existing ADR has it.

### Runtime, blocking on every pull request

One spec on the production bundle, so StrictMode's double invocation does not apply. Generalise `e2e/react-render-probe.ts` from one watched pane to named regions rather than adding a second probe.

- **Absolute contracts, asserted with equality to zero.** Every row marked "holds" in the table above, plus the existing split-pane bystander test.
- **Known defects, written as `test.fail`.** Header and earlier rows render 0 times while the own session streams; header renders 0 times while scrolling. The marker comes off in the pull request that fixes each one, which is the repository's existing convention.
- **Budgets for legitimate work, asserted as "at most the pinned number".** Composer renders per 20 keystrokes (2,106) and the session switch (656 sidebar, 3,312 app). Both were identical in all four runs, so the pin is a measured value, not a threshold I chose.
- **Not contracts.** Commit counts during turn start (24 to 27) and scrolling (21 to 27), and scroller renders while scrolling (968 to 1,075). They follow the browser's scheduling.

What the numbers mean:

- A render is counted when React committed a tree in which that component did work. A render React discarded is not counted.
- A commit is one call of React's commit hook for the root.
- A DOM change is a MutationObserver record inside the region.
- Row anchors are checked for identity: the probe reports `UNSTABLE` when a watched row element was removed or re-keyed by the virtual list, which happened in 2 of 4 streaming runs. A row contract must watch rows that stay mounted.
- Idle is bounded by animation frames, not by time. Timers still land in the window, so the idle contract is "0 DOM changes", not "0 commits".

The full browser suite runs only after a merge and blocks nothing (`.github/workflows/e2e.yml`), so the existing bystander contract does not gate pull requests today. The new job would run this one spec: about 1.1 minutes in Chrome locally, plus install and build.

### No self-exemption

`lint.config.ts`, `rules/`, `rule-tests/` and `src/ops/` are already in `.github/CODEOWNERS`, but that file only requests review, and the project instructions let an agent squash-merge once CI is green. To make the ratchets hold, add the render contract spec and probe to CODEOWNERS and extend the "wait for my approval" list in the project instructions to any pull request that touches a gate file. That is an owner decision.

## Acceptance criteria

1. `bun run lint` fails on each violating fixture in `e2e/poc/guard-fixtures` that the table marks "caught", and passes on each marked "clean".
2. Each new or extended ast-grep rule has a `rule-tests/` file with its violating, valid and bypass cases.
3. `bun run check:arch` fails when a React lint suppression is added under `src/client`.
4. The render contract spec passes three times in a row with no retry, and fails when `ChatNavbar` is made to read the sidebar store (a control that proves the zero contracts can fail).
5. The render contract job is required on pull requests.
6. No existing suppression, pin or test is weakened.
7. The spec drives the app only through the page and the WebSocket command other specs already use, with no mock, spy or sleep. Each contract is first shown failing by its control, then passing. Row anchors are compared by element identity. Helpers stay at 20 lines or fewer, which means splitting the probe's page script; the shipped probe and this proof of concept both exceed that today.

## Rollout

| Phase | Content | Behaviour change |
| --- | --- | --- |
| 0 | Items 1 to 4, rule tests, generalised probe, contract spec with known defects as `test.fail`, the pull-request job, CODEOWNERS | none |
| 1 | Narrow the chat tab context, stabilise `handleChatSubmit`, split the transcript actions context, move the sidebar clock out of the row dependencies; remove each `test.fail`; lower the budgets | fewer renders, no visible change |
| 2 | Store-writing-effect ratchet, token deltas in the fixture agent with a streaming contract, WebKit | none |

Owner: the repository owner for the gate definitions and pins; whoever opens a pull request for staying inside them.

## Alternatives rejected

- **Adopt the ESLint plugins through a second linter.** Most of what they detect is keyed on `useState`; the cost is a second toolchain and a TypeScript-version constraint.
- **Ban or warn on inline props and require memoization.** 836 findings, false positives on DOM elements, and it would not have flagged the measured waste.
- **Lint only.** The measured waste is invisible to every static rule tried.
- **Render-count thresholds chosen by hand.** Every contract here is either zero or a number that reproduced exactly.
- **A file allowlist for existing violations.** The repository's count ratchets already do this without exempting a file forever.

## Reproduce

```bash
bun install --frozen-lockfile && bun run build:client
RENDER_BASELINE_LABEL=run1 bunx playwright test -c e2e/playwright.config.ts --reporter=line e2e/poc/render-contracts.poc.pw.ts
RENDER_BROWSER=firefox RENDER_BASELINE_LABEL=firefox bunx playwright test -c e2e/poc/playwright.cross.config.ts
sh e2e/poc/guard-matrix.sh
node_modules/.bin/oxlint -c e2e/poc/guard-rules/native-oxlint-audit.json -f json src/client > audit.json
node_modules/.bin/ast-grep scan --rule e2e/poc/guard-rules/effect-writes-store.yml --json=compact src/client
```

Results land in `e2e/.output/render-baseline/<label>.json`. The ESLint comparison needs a scratch directory with `@eslint-react/eslint-plugin`, `eslint-plugin-react-you-might-not-need-an-effect`, `eslint`, `typescript-eslint` and `typescript@6.0.3`, then `eslint --no-config-lookup -c e2e/poc/guard-rules/eslint.compare.config.js src/client` with module resolution pointed at that directory.
