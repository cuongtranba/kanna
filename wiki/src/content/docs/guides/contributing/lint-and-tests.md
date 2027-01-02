---
title: Lint & Tests
description: Every gate CI runs, and why each one exists.
---

## Run the tests

```bash
bun run test src/server/agent.test.ts # one suite, while you work
bun run test                          # everything; CI runs this on every push
```

:::caution[Vitest, run under Bun]
`bun run test` is `bun --bun vp test run`: Vitest 5 through Vite+, executed inside
the Bun runtime. The `--bun` matters — server code uses `bun:sqlite`, `Bun.serve`
and `Bun.Terminal`, which do not exist under Node. Test files import from
`"vite-plus/test"`, never `bun:test`, so a bare `bun test` is not the runner.

`vite.config.ts` carries the runner settings: the `production` export condition in
test mode only (Lexical's dev ESM build has a circular-dependency TDZ), and a 30 s `testTimeout` because 5 s is too tight for CI
runners. Use `import.meta.dirname`, never `import.meta.dir`, which is undefined
under Vitest.
:::

## The gate list

The `test` job in `.github/workflows/test.yml` runs these in order, and each covers
something the others do not:

| Command | Catches |
| --- | --- |
| `bun run lint` | Oxlint through `vp lint --deny-warnings`: the side-effect seal and the design gate, plus TypeScript diagnostics |
| `bun run lint:usestate` | ast-grep: the React #185 rules, inline tint pairings, and any relative `./` or `../` import (imports use the `#shared/x.ts`-style aliases in `package.json` `imports`) |
| `bun run lint:comments` | The no-code-comments rule across `src/`, `scripts/`, `e2e/` |
| `bun run lint:flex-overflow` | A non-wrapping flex row in `src/client` whose data text neither truncates, breaks nor holds beside a `shrink-0` sibling, so it overlaps when narrow, or text that breaks anywhere beside a `whitespace-nowrap` phrase, which squeezes it to one letter per line |
| `bun run check:arch` | The architecture budget ratchet, and a CommonJS import that would break in the client bundle |
| `bun run lint:limits` | Proves the complexity ceilings are still *tight* |
| `bun run typecheck` | tsgolint through `vp check --no-lint`, over the whole `tsconfig.json` program |
| `bun run build:client` | The client build |
| `bun run check:bundle` | First-load JavaScript over 700,000 bytes gzipped |
| `bun run test` | The suite |

`bun run check` chains `vp check` (lint and type diagnostics) → lint:comments →
lint:flex-overflow → build:client → check:bundle, which is the fastest single command that catches most of it.
`bunx ast-grep test` runs the fixtures for the rules in `rules/`, and
`bun run scan:secrets` runs gitleaks over the working tree — wire the pre-commit
hook once with `bun run setup:hooks`.

Beside the `test` job, a PR gets its screens compared with the [visual baselines](#visual-regression-tests), the server compiled, packed, installed and driven on every
platform it ships on (`server`, see [Releasing](/guides/contributing/releasing/#the-server-executables)), its commit
messages checked (`commit-messages`), its command-line beacon built and verified on
five platforms, the Windows 7 beacon tested, and the **gitleaks** and **semgrep**
workflows. The branch ruleset requires two checks: `test`, and `ksep-guard`, which
passes at once for a PR that is not from [KSEP](/reference/ksep/).

## Why `lint:comments` exists

First-party TypeScript under `src/`, `scripts/` and `e2e/` carries no comments —
not a `//`, not a `/* */`, not a `/** */`, not a `{/* */}` JSX container. A
comment is verified by nothing, so it rots in place and outlives the code it
describes; anything that cannot live in a name, a type or a small named function
belongs in `CLAUDE.md`, a `.c3/` fact, an ADR, or this wiki, where a reader can
search it and a build can hold it to account.

The exceptions are comments a **tool executes** — `eslint-disable`, `oxlint-disable`,
`/// <reference />`, `@ts-expect-error`, `@vite-ignore`, `prettier-ignore`,
`@license`, and a `#!` shebang. Deleting one of those is a behavior change, not
a cleanup, so the checker leaves them alone. Give an `eslint-disable` or
`oxlint-disable` its rationale after the directive's own `--` separator rather than
in a second comment.

The gate parses each file with the TypeScript scanner rather than a regex, which
cannot tell a comment from `"https://…"` inside a string literal. Re-strip an
offending tree with `bun run strip:comments`; `wiki/`, `rules/`, `rule-tests/`,
`.c3/` and the root config files are deliberately out of scope.

## Why `lint:limits` exists

`LINT_LIMIT_PINS` in `src/ops/architecture/budget.ts` pins four complexity ceilings at
today's maxima, and `lint.config.ts` derives its rules from them. A ceiling
nothing reaches gates nothing — pinned at 141 while the worst function is 90
leaves 50 points of free regression. `lint:limits` runs Oxlint on a generated
config with every ceiling lowered by one and requires each rule to report at least one violation,
which proves the ceiling is still binding.

## Why `check:arch` exists

The previous complexity program closed all seven of its workstreams as
COMPLETED while its own metrics moved the wrong way — modules over 700 lines
went 18 → 21 → 23 and production LOC rose by ~4,000. Nothing in CI could
observe that, so nothing objected.

`src/ops/architecture/budget.ts` now pins each defect population. A breach names
the filed issue your change just made worse. When one fires, check whether the
cheapest way to satisfy it is a **rename** — if it is, the pattern is measuring a
spelling rather than the defect, and the pattern is what needs fixing.

## The design gate

`bun run lint` also enforces the visual system (`DESIGN.md`) across
`src/client/**` and `src/shared/**`. Banned outright:

- Arbitrary hex Tailwind utilities (`bg-[#…]`) — use a token class
- Raw hex colour literals, including the `#000` / `#fff` family — use CSS vars
- `backdrop-blur` / `backdrop-filter` — the No-Glassmorphism rule
- Native `title` on intrinsic elements — use the project Tooltip

There is no escape valve; do not add `eslint-disable` or `oxlint-disable` comments.
`lint.config.ts` exempts one file from the hex rule, `TerminalPane.tsx`, because
xterm takes hex strings.

Contrast is gated twice: `lint:usestate` bans inline tinted-pill pairings, and
`bun run test src/server/design/tone-pairings.test.ts` asserts WCAG AA for every
pairing in both themes. A raw semantic token (`--warning`, `--info`,
`--success`) is a **background, never ink** — `bg-warning` on a dot is right,
`text-warning` on a label is a bug, and a separate guard fails the build on it.

## Render-loop regression checks

A `use*Store` selector must return a stable reference. Inline `?? []` or `?? {}`
produces a fresh ref on every call and triggers React error #185:

```ts
const EMPTY: Subagent[] = []
useStore((state) => state.list ?? EMPTY)
// or
useStore(useShallow((state) => state.list ?? []))
```

A selector that builds its result is the same defect: `.filter()`, `.map()`,
`Object.values()` or an object or array literal returns a new reference on every
read. `lint:usestate` rejects it unless the selector is wrapped in `useShallow`.

Components with effects that write stores should be covered by
`renderForLoopCheck` in `src/client/lib/testing/`.

## React render gates

These stop a change from adding a render loop or a needless re-render. None of
them bans `useEffect`, an inline callback, or a missing `useMemo`.

| Gate | Where | What it rejects |
| --- | --- | --- |
| Four Oxlint rules | `bun run lint` | `setState` during render, state derived in an effect, a context value built inline, a component defined during render |
| `no-fresh-selector-result` | `bun run lint:usestate` | A store selector that builds a new array or object |
| `no-react-hook-alias` | `bun run lint:usestate` | A React hook imported under another name, a namespace import not called `React`, a re-export from `react` |
| `react-lint-suppressions` | `bun run check:arch` | A new `oxlint-disable` or `eslint-disable` for a React rule under `src/client` |
| `store-writing-effects` | `bun run check:arch` | A new effect whose body writes a store or calls a setter |
| Render contracts | `e2e/render-contracts.pw.ts`, on every pull request | A region that renders when it should not |

The two `check:arch` gates are ratchets: the count may fall, and the pin is
lowered in the same pull request, but it never rises.

### Reading one slice of the chat tab state

`useChatTabStateStore(selector)` gives a component inside a chat tab the part of
the tab's state it needs, and the component renders only when that part changes:

```ts
const status = useChatTabStateStore((state) => state.runtime?.status)
const header = useChatTabStateStore(useShallow(selectHeaderState))
```

Select the narrowest value. A component that selects `messages` renders on every
entry, which is right for the transcript and wrong for the header.

### Render contracts

The spec drives the production bundle and counts, per region, the component
renders React committed and the DOM writes a `MutationObserver` saw
(`e2e/react-render-probe.ts`). It asserts:

- Typing in the composer, a streamed entry, a reply typing out live and scrolling
  leave the sidebar, the chat header and earlier messages at 0 renders and 0 DOM
  writes.
- A streamed entry writes no DOM in the composer, and a reply typing out live does not
  render it at all.
- Another session's stream renders nothing in the open session.
- An idle session and a click that does nothing write no DOM.
- The composer per 20 keystrokes and a switch between two sessions stay at or
  under a pinned render count. Lower the pin when a change reduces it.

Each sidebar and header assertion takes the quieter of two consecutive windows, because
the sidebar's 30-second clock or a session status update from the server can land in one
of them. CI runs the spec in Chrome; it also
passes in WebKit. Run it before pushing a change
to `src/client`:

```bash
bun run build:client
bunx playwright test -c e2e/playwright.config.ts --reporter=line render-contracts
```

## Every React root a test mounts must be unmounted

This one is enforced, and the failure it prevents is genuinely baffling.

Each test file runs in its own worker with **one** happy-dom document, and the test
setup file (`scripts/test-setup.ts`) wipes `document.body` after each test. That wipe cannot reach a React root the
test left alive — and any portal that root opened (Radix Dialog, Popover,
Select, `createPortal`) had `document.body` itself as its container. The next
time that root commits, React tries to remove a node the wipe already took, and
happy-dom throws `removeChild: The node to be removed is not a child of this
node` — blaming **whichever test in the file happens to be running at that moment**.

The `afterEach` sweep fails the test that actually leaked, naming the nodes.
Call `root.unmount()` — `container.remove()` is not enough.

## Test subprocess discipline

When a test spawns `git` or another subprocess:

- Set `stdin: "ignore"`
- Set `GIT_TERMINAL_PROMPT=0`
- Give it an explicit timeout: `test(name, fn, 30_000)`

A hung credential prompt otherwise eats the whole test timeout.

## Browser specs

The `E2E` workflow runs every Playwright spec in `e2e/` against real Chrome after each merge to
`main`, in six shards with one retry. It does not run on pull requests and blocks neither a merge
nor a release; the one exception is `e2e/render-contracts.pw.ts`, which the `Render contracts`
workflow runs on every pull request with no retry. For the rest, a red run means `main` needs a fix. So before you push a UI change, build the client and name the specs your change can break:

```bash
bun run build:client
bunx playwright test -c e2e/playwright.config.ts --reporter=line chat-header smoke
```

Each boot takes a free port from the operating system, so several worktrees can run specs at
the same time. Screenshot baselines are macOS-only and CI skips those comparisons. A spec that
documents a known bug starts with `test.fail(condition, reason)`; it turns red once the bug is
fixed, and the marker goes in the same PR.

`bootKanna` in `e2e/boot.ts` never runs a real agent. Each boot gets a fresh home
under the system temp directory that only the harness may delete, and an environment
built from an allowlist (`PATH`, locale, `TMPDIR`, `TERM`, `SHELL`), so inherited API
keys, `CLAUDE_*` and `CODEX_*` settings never reach the server. `agent: "fixture"`
points Claude at the fake CLI in `e2e/fixture-agent/`. Without it, Claude and the
`claude`, `codex`, `agy` and `gh` commands on `PATH` resolve to a stub that logs the attempt
and exits. The server never reaches the network: `e2e/fixture-network/egress-guard.ts` is
preloaded into it, answers the GitHub release feed from `release-feed.json` and refuses
every other non-loopback `fetch` (analytics, the npm update check, the OpenRouter model
list), recording each in `boot.egressLog`. Proxy variables point child processes, and
the Playwright browser, at a closed local port. Use `boot.restart({ seed })` to boot again on the same home. Unknown options,
server flags other than `--password`, and missing fixture executables stop the boot before
anything starts.

## Visual regression tests

`e2e/visual/` holds a pixel-exact suite on Vitest Browser Mode with the Playwright provider
and headless Chromium. Its files end in `.vrt.test.ts`, which the unit run in
`vite.config.ts` excludes, so `bun run test` never starts a browser. The
`Visual` workflow runs `test:visual` on every pull request.

The suite runs on any operating system that has Docker: the test runner and the fixture server
run on the host, and every page is rendered by the Chromium of one pinned container, so the
host's fonts, text rasteriser and scrollbars never reach a screenshot. The first run pulls the
image (about 1 GB).

```bash
bun run test:visual                  # build, run the layout probe tests, then compare against the reviewed baselines
bun run test:visual:update           # build, then rewrite every baseline; review each PNG before committing
KANNA_REFERENCE_HTML=/path/to/reference.html bun run test:visual:parity
```

- **What it renders.** `global-setup.ts` boots the production build (`dist/client`) on a real
  server on a free port, with the same isolation as `bootKanna`: an owned temp home, the env
  allowlist, the egress guard and the fixture agent. It then seeds four projects, a worktree,
  cron jobs and live fixture turns through the app's own commands and UI. Each test mounts the
  app in an iframe sized exactly to the case's viewport.
- **What is pinned.** Device pixel ratio 1, light theme, `en-US`, UTC, and a fixed browser
  clock. The server clock is frozen at fixed instants while the fixture is seeded
  (`server-clock.mjs`, preloaded), so relative times and the header timer are the same on
  every run. Before each capture the suite waits for `document.fonts.ready`, for every finite
  animation to finish and for the drawer spring to settle.
- **What it checks.** The matrix in `matrix.ts` covers 390×844, both sides of the 580, 650,
  768, 800 and 1000 px breakpoints, 1024×768, 1440×900 and 1920×1080, for Home, session detail, the
  drawer (≤ 800 px) and the Inspector (> 800 px). The project pages, the other detail tabs,
  the dialogs and the project checkouts run at 390×844 and 1440×900 only. Each case asserts the viewport size and DPR,
  that there is no horizontal overflow, that no control is off-screen, clipped or covered, and
  that no text or icon overlaps another.
  It then compares pixels with `threshold: 0`, `includeAA: true` and zero allowed mismatched
  pixels, with no masks.
- **The layout probe is tested on its own DOM.** `layout-probe.ts` decides "covered" by hit
  testing five points of each control; a label only excuses the control it labels, so two
  unlabelled controls never excuse each other. "Clipped" walks every ancestor per axis and
  accepts content that is only scrolled out of a scroll container's range. The `layout`
  project (`e2e/visual/layout/`) mounts real DOM for each of these rules, so a probe that
  stops seeing a defect fails there before it lets a screenshot through.
- **One browser renders for every host.** `run.ts` starts
  `mcr.microsoft.com/playwright:v<version>-noble` as `linux/amd64`, where the version is the
  installed `playwright-core`, runs that package's `run-server` in it on a free loopback port,
  runs the suite against it and removes the container. `pinned-browser.ts` owns the image, the
  platform and the connection; the seeding browser and the test browser both connect through
  it, and the browser reaches the host's servers through Playwright's loopback tunnel, so the
  host needs no browser of its own. The platform is pinned because an `arm64` Chromium rasterises
  differently from an `amd64` one; an ARM host runs the image under emulation (Rosetta or QEMU).
  Upgrading Playwright changes the image and the Chromium, so it needs new baselines.
- **Scrollbars are the container's.** Headless Chromium on Linux hides classic scrollbars but
  `scrollbar-gutter: stable` still reserves their width, so the baselines show that gutter
  beside the Inspector. macOS overlay scrollbars reserve nothing there.
- **Baselines are reviewed, never implied.** `test:visual` passes `--update=none`, so a
  missing baseline fails and nothing is written. Only `test:visual:update` writes baselines.
  There is one set of baselines, named by case (`home-390x844.png`), for every host.
- **Parity is separate from regression.** The `parity` project captures the reference
  prototype (its SHA-256 is checked against `REFERENCE_SHA256`) in the same iframe, then
  compares the app against that capture. It measures how far the app is from the design. A
  passing regression run only says nothing changed since the baselines were reviewed.
- **Debugging.** Actual and diff PNGs go to `e2e/.output/visual/<test file>/`; the failure
  message names both. In CI they are the `visual-diffs` artifact of the failed run. To run one case, add `-t "detail at 800x800"` to the
  `run.ts` command that the script runs.
