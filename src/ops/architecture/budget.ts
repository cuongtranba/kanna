
export const MODULE_LINE_THRESHOLD = 700

export const MODULE_ALLOWANCES: Readonly<Record<string, number>> = {
  "src/client/app/useKannaState.ts": 790,
  "src/client/components/chat-ui/RightSidebar.tsx": 1975,
  "src/server/agent-coordinator.ts": 842,
  "src/server/app-settings.ts": 1368,
  "src/server/board-store.adapter.ts": 1294,
  "src/server/codex-app-server.ts": 953,
  "src/server/kanna-mcp.ts": 903,
  "src/server/subagent-orchestrator.ts": 992,
}

export const PRODUCTION_EXCLUDES: readonly string[] = [
  ".test.ts",
  ".test.tsx",
  ".live.test.ts",
  "/test-helpers/",
  "/__fixtures__/",
  "/testing/",
]

export interface CountBudget {
  readonly id: string
  readonly max: number
  readonly issue: number
  readonly rationale: string
}

export interface PatternBudget extends CountBudget {
  readonly include: readonly string[]
  readonly pattern: string
}

export const PATTERN_BUDGETS: readonly PatternBudget[] = [
  {
    id: "deps-bundles",
    include: ["src/server/"],
    pattern: "interface [A-Za-z]*Deps\\b|type [A-Za-z]*Deps\\b *=|deps: \\{$",
    max: 78,
    issue: 893,
    rationale:
      "Each deps bundle is a hand-maintained slice of the coordinator's fields. Every field is optional, so a builder that omits one compiles and the consumer's fallback is indistinguishable from the feature being off — this is how getArmedLoop shipped declared-but-never-passed. Respelling a bundle as a type alias or an inline parameter object removes nothing, so all three spellings count. Re-baselined 85 → 83 when the file-based loop tracking (TaskQueueToolDeps and its adapters) was replaced by the event-sourced chat-task store, whose one bundle is ChatTaskToolDeps. Lowered 82 → 81 when that store was retired in favour of Claude's native task list, which Kanna only observes. Lowered 81 → 79 when two single-port interfaces of the subagent tool-response bundle were inlined as its field types. The coordinator now builds one session registry that satisfies every agent bundle structurally, so a bundle is no longer a hand-copied slice: the remaining agent bundles are the narrow ports each module's tests fake. Lowered 79 → 78 when EventStore stopped building a two-field ToolRequestWriteDeps for the two tool-request writes it now commits itself.",
  },
  {
    id: "coordinator-passthroughs",
    include: ["src/server/agent-coordinator.ts"],
    pattern: "^\\s+return [A-Za-z]+Fn\\(",
    max: 31,
    issue: 893,
    rationale:
      "A method whose whole body is `return xFn(this.yDeps(), ...)` adds interface without adding implementation, and costs three hops through two files to reach one line of logic. The first pattern, `Fn\\(this\\.build`, went blind when #928 renamed buildXDeps() to xDeps() and still read 0; this one counts the forwarding method itself in every spelling. Each remaining one is a facade method that only supplies private wiring, which #1379 should collapse; the two that took no deps at all (hasPendingBackgroundTask, subagentPendingKey) and fourteen internal-only forwarders were deleted outright (49 → 36). The nineteen xDeps() builders were replaced by one session registry built once in the constructor; the five forwarders that only served those builders (startTurnForChat, clearChatContext, dequeueAndStartQueuedMessage, deliverPrompt, stopLoop) became registry members (36 → 31). Every one left is called from outside the coordinator.",
  },
  {
    id: "event-store-passthroughs",
    include: ["src/server/event-store.ts"],
    pattern: "this\\.build[A-Za-z]*Deps\\(\\)",
    max: 0,
    issue: 892,
    rationale:
      "Per-call deps bundles on EventStore. buildChatTranscriptWriteDeps alone allocates a 19-field literal with ~10 closures on every appendMessage, the hottest write path in the system.",
  },
  {
    id: "ws-router-dispatch-arms",
    include: ["src/server/ws-router.ts"],
    pattern: '^\\s*case "',
    max: 0,
    issue: 899,
    rationale:
      "Was 106 per-command arms with no exhaustiveness check, which silently dropped six real commands (stack.setInstructions, cron.update, project.setInstructions, board.card.block/unblock, board.sync.unbind) to broadcastSnapshots(). The router now dispatches by chaining the handlers over the Promise<boolean> contract they already implement, so it enumerates no command at all and any arm here means per-command routing is creeping back in. The first fix enumerated every command a second time in per-module lists, which cost 213 net lines to buy compile-time detection; ws-router-coverage.test.ts replaces that for 55 lines by reading each handler's ACTUAL case labels against the ClientCommand union, which also catches the case the lists could not - a command listed for a group whose module has no case for it.",
  },
  {
    id: "mcp-inline-tool-results",
    include: ["src/server/kanna-mcp.ts"],
    pattern: 'type: "text" as const',
    max: 0,
    issue: 897,
    rationale:
      "Hand-built MCP tool results. ok()/fail() helpers in kanna-mcp-tool.ts replace every hand-built content array; the pattern must not regress.",
  },
  {
    id: "escalation-memory-caps",
    include: ["src/server/"],
    pattern: "MEMORY_PER_CHAT\\s*=",
    max: 1,
    issue: 896,
    rationale:
      "The single cap lives in model-escalation.ts (DEFAULT_MEMORY_PER_CHAT). All three consumers (mermaid-guard, cron/repair, cron/confirm) delegate through ModelEscalation. A second declaration here means someone bypassed the abstraction.",
  },
  {
    id: "loop-prompt-tool-literals",
    include: ["src/server/loop-template.ts"],
    pattern: "mcp__kanna__",
    max: 0,
    issue: 902,
    rationale:
      "MCP tool names written as bare strings inside the rendered loop prompt, with no link to their registration. A rename passes requiredSubstrings, ships a prompt instructing a nonexistent tool, and burns a background subagent per iteration.",
  },
  {
    id: "settings-bound-throws",
    include: ["src/server/app-settings.ts"],
    pattern: "throw new Error\\(",
    max: 1,
    issue: 898,
    rationale:
      "The numeric bounds now live once in src/shared/settings/bounds.ts, which owns each bound's message and gives the write path its single throw (assertWithinBound) while the file path keeps its clamp or fall-back policy. Type checks on a patch belong to the command's zod schema, which rejects a bad cloudflare mode or a non-array claudeAuth.tokens before the manager runs. The one throw left here is an identity check (unknown subagent id) that needs the current state.",
  },
  {
    id: "store-event-discriminator-probes",
    include: ["src/server/"],
    pattern: '"kind" in event',
    max: 1,
    issue: 1379,
    rationale:
      "Which StoreEvent variant is discriminated by kind instead of type is a fact about the event union, so events.ts owns it through isChatAutomationEvent and storeEventKind. A site that probes the field itself learns the union's layout and has to be found and edited whenever a second variant joins the exception.",
  },
  {
    id: "settings-snapshot-application",
    include: ["src/client/"],
    pattern: "applyServerDefaults\\(",
    max: 1,
    issue: 1379,
    rationale:
      "Which stores an app-settings snapshot feeds, and in what order, is one decision. Five handlers in useAppGlobalState each restated the set-from-server, apply-chat-defaults, clear-error triple, so adding a store meant finding every copy; applyAppSettingsSnapshot is the single caller of applyServerDefaults.",
  },
  {
    id: "shared-types-star-exports",
    include: ["src/shared/types.ts"],
    pattern: "^export \\* from",
    max: 8,
    issue: 889,
    rationale:
      "types.ts re-exports eight modules wholesale, giving 227 importers a dependency on 306 declarations to use two or three. Extraction moved the code out but preserved the fan-in, so nothing in the import graph says which part of the domain a module touches.",
  },
  {
    id: "react-lint-suppressions",
    include: ["src/client/"],
    pattern: "(?:oxlint|eslint)-disable(?:-next-line|-line)? +react",
    max: 20,
    issue: 2003,
    rationale:
      "A disable directive for a react or react-hooks rule. The no-comments gate lets a tool directive through when it gives a reason, so an agent that trips set-state-in-effect, refs, purity or exhaustive-deps can exempt its own line and every gate stays green. Fix the code the rule points at; an effect that derives state becomes a value computed during render, and a ref read during render becomes state or a store selector. The twenty that exist predate the pin.",
  },
  {
    id: "raw-keydown-listeners",
    include: ["src/client/"],
    pattern: 'add(?:Window|WindowCapture)Listener\\("keydown"',
    max: 5,
    issue: 1891,
    rationale:
      "A shortcut matched in its own window keydown listener is invisible to Settings and Search, cannot be rebound and decides for itself whether it fires while the user types. Six listeners each did that. useKeyCommands is now the one listener that turns a key into a keybinding action; the other four follow something a single key press cannot express: the held modifiers of the sidebar number jump and the recent-tab switcher, the sticky chat focus and the zoomed diagram's Escape. A new shortcut is a KEYBINDING_DEFINITIONS entry handled through useKeyCommands, never a sixth listener.",
  },
]

export const TEST_SOURCE_SUFFIXES: readonly string[] = [".test.ts", ".test.tsx"]

const TEST_SCOPE: readonly string[] = ["src/beacon/", "src/client/", "src/server/", "src/shared/"]

export const TEST_PATTERN_BUDGETS: readonly PatternBudget[] = [
  {
    id: "test-mock-functions",
    include: TEST_SCOPE,
    pattern: "(^|[^.\\w])mock\\(|\\bjest\\.fn\\b|(?<!typeof )\\bvi\\.(fn|spyOn)\\b(?!\\s*[>,)\\]])",
    max: 456,
    issue: 1375,
    rationale:
      "A mock function or spy asserts that a call happened, not that the user-visible result did, so it keeps passing when the real collaborator breaks and fails when an equivalent refactor reorders calls. Hand the code a real, in-memory, or deterministic fake through a parameter and assert the public outcome; a callback recorder is a plain array the fake pushes into. Re-baselined 516 → 519 when the suite moved to Vitest: the pattern now counts generic vi.fn<T>( and vi.spyOn( mocks that the bun spelling never matched.",
  },
  {
    id: "test-global-patches",
    include: TEST_SCOPE,
    pattern:
      "^\\s*(globalThis|window|console|Date|Math)\\.[A-Za-z_$]+\\s*=[^=]|process\\.env(\\.[A-Za-z_$]+|\\[[^\\]]+\\])\\s*=[^=]|delete process\\.env",
    max: 44,
    issue: 1375,
    rationale:
      "Reassigning Date.now, fetch, window.confirm, console, or process.env changes state shared by every test in the one bun process. A failing assertion before the restore line leaks the patch into whichever test runs next, in filesystem order. Inject the clock, the dialog, the logger, the fetch, or the environment as a parameter with the production default instead.",
  },
  {
    id: "test-sleeps",
    include: TEST_SCOPE,
    pattern: "\\bBun\\.sleep\\(|new Promise.*\\bsetTimeout\\b",
    max: 44,
    issue: 1375,
    rationale:
      "A fixed delay is either too short on a slow CI runner, which makes the test flaky, or too long everywhere else, which makes the suite slow. Wait for the public state the test actually expects, by awaiting the promise that produces it or polling for it.",
  },
  {
    id: "test-real-host",
    include: TEST_SCOPE,
    pattern: "\\bnew AgentCoordinator\\(|\\bstartKannaServer\\(|\\bcreatePluginService\\(\\)",
    max: 0,
    issue: 1375,
    rationale:
      "Production defaults reach the developer's machine: a bare AgentCoordinator starts the real claude and codex CLIs to title the first message, a bare startKannaServer also writes ~/.kanna/keybindings.json and posts to the analytics endpoint, and createPluginService() installs into ~/.kanna/plugins. Build them with createOfflineCoordinator or startOfflineServer from src/server/test-helpers/, or pass homeDir.",
  },
  {
    id: "test-focused",
    include: TEST_SCOPE,
    pattern: "\\b(test|it|describe)\\.only\\(",
    max: 0,
    issue: 1375,
    rationale:
      "A committed .only silently turns every other test in the file off, and CI stays green while checking almost nothing.",
  },
  {
    id: "test-skips",
    include: TEST_SCOPE,
    pattern: "\\b(test|it|describe)\\.(skip|skipIf|todo)\\(",
    max: 2,
    issue: 1375,
    rationale:
      "A skipped test is a promise the suite no longer checks. Delete a test that is wrong, fix one that is broken, and mark a documented known bug with test.failing so it reports when the bug is fixed.",
  },
  {
    id: "test-double-casts",
    include: TEST_SCOPE,
    pattern: "\\bas unknown as\\b",
    max: 242,
    issue: 1375,
    rationale:
      "A double cast builds a value the type system says cannot exist, so the test exercises a state production never reaches and keeps compiling when the real type changes underneath it. Build the fixture through the public constructor or a complete literal.",
  },
  {
    id: "test-nested-describes",
    include: TEST_SCOPE,
    pattern: "^\\s+describe(\\.[a-zA-Z]+)?\\(",
    max: 45,
    issue: 1375,
    rationale:
      "Tests stay flat, with at most one describe per file. A nested describe spreads a test's setup across scopes the reader has to assemble by hand, and usually marks a file that tests several public seams at once and should be split.",
  },
]

export const COUNT_BUDGETS: readonly CountBudget[] = [
  {
    id: "store-writing-effects",
    max: 65,
    issue: 2003,
    rationale:
      "Effect bodies under src/client that write a store or call a setter synchronously, counted by the ast-grep rule in src/ops/architecture/store-writing-effects.yml. useState is banned, so derived state and chained updates are written as an effect that calls a store action, which no React lint rule recognises: each one costs a second render after every change of its dependencies and can show a stale value first. Compute the value during render or in a selector, or move the write into the event or store action that caused the change. A write inside a subscription callback is not counted.",
  },
  {
    id: "leaked-protocol-literals",
    max: 12,
    issue: 1379,
    rationale:
      "Distinct env-var names, HTTP routes, bus subjects and storage keys hard-coded in two or more production modules. Each is one protocol decision known by several modules, so a rename has to find every copy and a missed one fails only at runtime. Export it from the module that owns the protocol and import it everywhere else.",
  },
  {
    id: "code-clones",
    max: 44,
    issue: 1379,
    rationale:
      "Maximal runs of duplicated 8-line windows (whitespace-normalized, structural lines skipped) across production modules. A copied block is a rule with several owners: a fix lands in one copy and the others drift. Give the rule one home and call it. Lowered 47 → 44 when the transcript row's action list got one owner in transcriptActionsContext.tsx and the chat header's wiring moved out of ChatTabContent.",
  },
]

export interface LintLimitPin {
  readonly rule: string
  readonly max: number
  readonly issue: number
  readonly rationale: string
}

export const LINT_LIMIT_PINS: readonly LintLimitPin[] = [
  {
    rule: "eslint-js/complexity",
    max: 92,
    issue: 893,
    rationale:
      "Cyclomatic complexity per function. The peak is runClaudeSession in claude-session-runner.ts (95), down from 122 when turn-failure settlement moved into claude-turn-failure.ts (#1379) to 95 when the thrown-error settlement and the fresh-session retry moved into helpers, to 94 when every Bash result became a background-launch candidate (#1601), and to 92 when the thrown-error path's turn-ownership check moved into activeTurnOwnedBy (#1625). The previous peak, the SettingsPage component (127), fell when the page became a table of per-page components; normalizeClaudeStreamMessage (82) is next.",
  },
  {
    rule: "eslint-js/max-params",
    max: 9,
    issue: 892,
    rationale:
      "The peak is useAppGlobalState's 9 injected ports (migrateLegacyTranscripts is also 9). deriveChatSnapshot, the old peak at 11 positional parameters, now takes (state, chatId, sources, runtime) (#1379). Every parameter past a handful is one a caller must spell out even when it does not care, and adjacent same-typed ones can be swapped with no type error.",
  },
  {
    rule: "eslint-js/max-depth",
    max: 7,
    issue: 893,
    rationale:
      "Nested block depth. The peak is again runClaudeSession, where the event loop's branches nest seven deep and no single concern can be read in isolation.",
  },
  {
    rule: "eslint-js/max-nested-callbacks",
    max: 4,
    issue: 897,
    rationale:
      "Nested callback depth in production code. The peak is in the MCP tool registration closures, where guard plus handler plus result mapping stack inside one factory.",
  },
]

export const SELF_EXCLUDED_PATHS: readonly string[] = [
  "src/ops/architecture/budget.ts",
  "src/ops/architecture/budget-scan.adapter.ts",
]

export const coveredBy = (relativePath: string, include: readonly string[]): boolean =>
  include.some((prefix) => (prefix.endsWith("/") ? relativePath.startsWith(prefix) : relativePath === prefix))

export interface ModuleMeasurement {
  readonly path: string
  readonly lines: number
}

export interface PatternMeasurement {
  readonly id: string
  readonly count: number
  readonly sites: readonly string[]
  readonly filesScanned: number
}

export type BudgetBreach =
  | { readonly kind: "module_grew"; readonly path: string; readonly allowance: number; readonly actual: number }
  | { readonly kind: "module_unlisted"; readonly path: string; readonly threshold: number; readonly actual: number }
  | { readonly kind: "module_delistable"; readonly path: string; readonly threshold: number }
  | { readonly kind: "pattern_grew"; readonly id: string; readonly max: number; readonly actual: number; readonly issue: number }
  | { readonly kind: "pattern_shrank"; readonly id: string; readonly max: number; readonly actual: number; readonly issue: number }
  | { readonly kind: "pattern_unknown"; readonly id: string }
  | { readonly kind: "pattern_unmeasured"; readonly id: string }

export function checkModuleBudget(
  measured: readonly ModuleMeasurement[],
  allowances: Readonly<Record<string, number>> = MODULE_ALLOWANCES,
): BudgetBreach[] {
  const breaches: BudgetBreach[] = []
  const oversized = new Map(measured.filter((m) => m.lines > MODULE_LINE_THRESHOLD).map((m) => [m.path, m.lines]))

  for (const [path, actual] of oversized) {
    const allowance = allowances[path]
    if (allowance === undefined) {
      breaches.push({ kind: "module_unlisted", path, threshold: MODULE_LINE_THRESHOLD, actual })
      continue
    }
    if (actual > allowance) breaches.push({ kind: "module_grew", path, allowance, actual })
  }

  for (const path of Object.keys(allowances)) {
    if (!oversized.has(path)) breaches.push({ kind: "module_delistable", path, threshold: MODULE_LINE_THRESHOLD })
  }

  return breaches
}

export function checkPatternBudget(
  measured: readonly PatternMeasurement[],
  budgets: readonly CountBudget[] = PATTERN_BUDGETS,
): BudgetBreach[] {
  const breaches: BudgetBreach[] = []
  const byId = new Map(budgets.map((b) => [b.id, b]))
  const seen = new Set<string>()

  for (const { id, count, filesScanned } of measured) {
    const budget = byId.get(id)
    if (!budget) {
      breaches.push({ kind: "pattern_unknown", id })
      continue
    }
    seen.add(id)
    if (filesScanned === 0) breaches.push({ kind: "pattern_unmeasured", id })
    else if (count > budget.max) breaches.push({ kind: "pattern_grew", id, max: budget.max, actual: count, issue: budget.issue })
    else if (count < budget.max) breaches.push({ kind: "pattern_shrank", id, max: budget.max, actual: count, issue: budget.issue })
  }

  for (const budget of budgets) {
    if (!seen.has(budget.id)) breaches.push({ kind: "pattern_unmeasured", id: budget.id })
  }

  return breaches
}

export function formatBreach(breach: BudgetBreach): string {
  switch (breach.kind) {
    case "module_grew":
      return `${breach.path} grew to ${breach.actual} lines, past its ${breach.allowance}-line allowance.\n`
        + `  A module on this list is already too large to read. Put the new code in a module that owns it,\n`
        + `  or shrink this one. Raising the allowance in budget.ts makes a filed issue worse.`
    case "module_unlisted":
      return `${breach.path} is ${breach.actual} lines, over the ${breach.threshold}-line threshold, and is not in MODULE_ALLOWANCES.\n`
        + `  Split it before it lands. Adding an allowance grows the oversized-module set that #889 exists to shrink.`
    case "module_delistable":
      return `${breach.path} is now under ${breach.threshold} lines — delete its MODULE_ALLOWANCES entry in this PR.\n`
        + `  Leaving the allowance behind lets the module grow straight back to it unchallenged.`
    case "pattern_grew":
      return `"${breach.id}" grew to ${breach.actual} (pinned at ${breach.max}) — this PR regresses #${breach.issue}.\n`
        + `  ${rationaleOf(breach.id)}`
    case "pattern_shrank":
      return `"${breach.id}" dropped to ${breach.actual} (pinned at ${breach.max}) — lower the pin in this PR.\n`
        + `  Set max: ${breach.actual} in ${manifestOf(breach.id)} so the population cannot creep back up.`
    case "pattern_unknown":
      return `Measured "${breach.id}" has no PATTERN_BUDGETS, TEST_PATTERN_BUDGETS or COUNT_BUDGETS entry.`
    case "pattern_unmeasured":
      return `"${breach.id}" scanned no files — its include paths are stale, so this gate is currently inert.\n`
        + `  Repoint include in ${manifestOf(breach.id)}. Do NOT pin it at 0: a renamed target reads as a population\n`
        + `  that vanished, and pinning that in would retire the check instead of the defect.`
  }
}

function rationaleOf(id: string): string {
  return [...PATTERN_BUDGETS, ...TEST_PATTERN_BUDGETS, ...COUNT_BUDGETS].find((b) => b.id === id)?.rationale ?? ""
}

function manifestOf(id: string): string {
  if (COUNT_BUDGETS.some((b) => b.id === id)) return "COUNT_BUDGETS"
  return TEST_PATTERN_BUDGETS.some((b) => b.id === id) ? "TEST_PATTERN_BUDGETS" : "PATTERN_BUDGETS"
}
