import { describe, expect, test } from "vite-plus/test"
import path from "node:path"
import { measureDuplication, measureModules, measurePatterns, measureTestSources, readLintLimits } from "#ops/architecture/budget-scan.adapter.ts"
import {
  checkModuleBudget,
  coveredBy,
  checkLintLimits,
  checkPatternBudget,
  COUNT_BUDGETS,
  LINT_LIMIT_PINS,
  formatBreach,
  MODULE_ALLOWANCES,
  MODULE_LINE_THRESHOLD,
  PATTERN_BUDGETS,
  SELF_EXCLUDED_PATHS,
  TEST_PATTERN_BUDGETS,
  type ModuleMeasurement,
  type PatternMeasurement,
} from "#ops/architecture/budget.ts"
import { CLONE_WINDOW_LINES, countCloneBlocks, findLeakedLiterals } from "#ops/architecture/duplication.ts"

const measuredModules = (entries: Record<string, number>): ModuleMeasurement[] =>
  Object.entries(entries).map(([path, lines]) => ({ path, lines }))

const measuredPatterns = (entries: Record<string, number>): PatternMeasurement[] =>
  Object.entries(entries).map(([id, count]) => ({ id, count, sites: [], filesScanned: 1 }))

describe("checkModuleBudget", () => {
  const allowances = { "src/a.ts": 1000, "src/b.ts": 800 }

  test("accepts a listed module at its allowance", () => {
    expect(checkModuleBudget(measuredModules({ "src/a.ts": 1000, "src/b.ts": 800 }), allowances)).toEqual([])
  })

  test("accepts a listed module below its allowance but still over threshold", () => {
    expect(checkModuleBudget(measuredModules({ "src/a.ts": 750, "src/b.ts": 800 }), allowances)).toEqual([])
  })

  test("rejects a listed module that grew past its allowance", () => {
    const breaches = checkModuleBudget(measuredModules({ "src/a.ts": 1001, "src/b.ts": 800 }), allowances)
    expect(breaches).toEqual([{ kind: "module_grew", path: "src/a.ts", allowance: 1000, actual: 1001 }])
  })

  test("rejects a module that crossed the threshold without an allowance", () => {
    const breaches = checkModuleBudget(
      measuredModules({ "src/a.ts": 1000, "src/b.ts": 800, "src/new.ts": 701 }),
      allowances,
    )
    expect(breaches).toEqual([
      { kind: "module_unlisted", path: "src/new.ts", threshold: MODULE_LINE_THRESHOLD, actual: 701 },
    ])
  })

  test("rejects an allowance whose module dropped under the threshold", () => {
    const breaches = checkModuleBudget(measuredModules({ "src/a.ts": 1000 }), allowances)
    expect(breaches).toEqual([{ kind: "module_delistable", path: "src/b.ts", threshold: MODULE_LINE_THRESHOLD }])
  })

  test("reports every breach rather than stopping at the first", () => {
    const breaches = checkModuleBudget(measuredModules({ "src/a.ts": 1400, "src/new.ts": 900 }), allowances)
    expect(breaches.map((b) => b.kind).sort()).toEqual(["module_delistable", "module_grew", "module_unlisted"])
  })
})

describe("checkPatternBudget", () => {
  const budgets = [
    { id: "alpha", include: ["src/**"], pattern: "a", max: 10, issue: 1, rationale: "r" },
    { id: "beta", include: ["src/**"], pattern: "b", max: 0, issue: 2, rationale: "r" },
  ]

  test("accepts a population sitting exactly at its pin", () => {
    expect(checkPatternBudget(measuredPatterns({ alpha: 10, beta: 0 }), budgets)).toEqual([])
  })

  test("rejects a population that grew", () => {
    const breaches = checkPatternBudget(measuredPatterns({ alpha: 11, beta: 0 }), budgets)
    expect(breaches).toEqual([{ kind: "pattern_grew", id: "alpha", max: 10, actual: 11, issue: 1 }])
  })

  test("rejects a population that shrank without the pin being lowered", () => {
    const breaches = checkPatternBudget(measuredPatterns({ alpha: 4, beta: 0 }), budgets)
    expect(breaches).toEqual([{ kind: "pattern_shrank", id: "alpha", max: 10, actual: 4, issue: 1 }])
  })

  test("rejects a measurement with no matching budget", () => {
    const breaches = checkPatternBudget(measuredPatterns({ alpha: 10, beta: 0, gamma: 3 }), budgets)
    expect(breaches).toEqual([{ kind: "pattern_unknown", id: "gamma" }])
  })

  test("rejects a budget nothing measured", () => {
    const breaches = checkPatternBudget(measuredPatterns({ alpha: 10 }), budgets)
    expect(breaches).toEqual([{ kind: "pattern_unmeasured", id: "beta" }])
  })

  test("a gate that scanned no files reports as inert, never as a population that shrank", () => {
    const stale: PatternMeasurement[] = [
      { id: "alpha", count: 0, sites: [], filesScanned: 0 },
      { id: "beta", count: 0, sites: [], filesScanned: 1 },
    ]
    expect(checkPatternBudget(stale, budgets)).toEqual([{ kind: "pattern_unmeasured", id: "alpha" }])
  })

  test("the inert-gate message refuses the pin-it-at-zero shortcut", () => {
    const message = formatBreach({ kind: "pattern_unmeasured", id: "alpha" })
    expect(message).toContain("inert")
    expect(message).toContain("Do NOT pin it at 0")
  })
})

describe("checkLintLimits", () => {
  const pins = [
    { rule: "complexity", max: 141, issue: 893, rationale: "r" },
    { rule: "max-params", max: 12, issue: 892, rationale: "r" },
  ]
  const configured = (entries: Record<string, number>) => new Map(Object.entries(entries))

  test("accepts ceilings sitting exactly on their pins", () => {
    expect(checkLintLimits(configured({ complexity: 141, "max-params": 12 }), pins)).toEqual([])
  })

  test("rejects a raised ceiling", () => {
    expect(checkLintLimits(configured({ complexity: 150, "max-params": 12 }), pins))
      .toEqual([{ kind: "limit_raised", rule: "complexity", max: 141, actual: 150, issue: 893 }])
  })

  test("rejects a lowered ceiling whose pin was not lowered with it", () => {
    expect(checkLintLimits(configured({ complexity: 100, "max-params": 12 }), pins))
      .toEqual([{ kind: "limit_slack", rule: "complexity", max: 141, actual: 100, issue: 893 }])
  })

  test("rejects a configured limit rule that nothing pins", () => {
    expect(checkLintLimits(configured({ complexity: 141, "max-params": 12, "max-lines": 500 }), pins))
      .toEqual([{ kind: "limit_unpinned", rule: "max-lines", actual: 500 }])
  })

  test("rejects a pin whose rule the lint config no longer sets, rather than passing vacuously", () => {
    expect(checkLintLimits(configured({ complexity: 141 }), pins))
      .toEqual([{ kind: "limit_unconfigured", rule: "max-params" }])
  })

  test("the unconfigured message refuses a pin with no enforcement behind it", () => {
    const message = formatBreach({ kind: "limit_unconfigured", rule: "max-params" })
    expect(message).toContain("inert")
    expect(message).toContain("Do NOT leave a pin with no enforcement")
  })
})

describe("formatBreach", () => {
  test("a grown pattern names the issue it regresses", () => {
    const message = formatBreach({ kind: "pattern_grew", id: "alpha", max: 10, actual: 11, issue: 42 })
    expect(message).toContain("alpha")
    expect(message).toContain("#42")
    expect(message).toContain("11")
  })

  test("a shrunk pattern states the exact manifest edit", () => {
    const message = formatBreach({ kind: "pattern_shrank", id: "alpha", max: 10, actual: 4, issue: 42 })
    expect(message).toContain("max: 4")
  })

  test("a grown module states the path and both counts", () => {
    const message = formatBreach({ kind: "module_grew", path: "src/a.ts", allowance: 1000, actual: 1400 })
    expect(message).toContain("src/a.ts")
    expect(message).toContain("1400")
  })
})

describe("the repository satisfies its architecture budget", () => {
  const root = path.resolve(import.meta.dirname, "../../..")
  const modules = measureModules(root)
  const patterns = measurePatterns(root, modules)

  test("no module grew past its allowance, crossed the threshold unlisted, or is now delistable", () => {
    const breaches = checkModuleBudget(modules)
    expect(breaches.map(formatBreach).join("\n\n")).toBe("")
  })

  test("no defect population grew, and none shrank without its pin being lowered", () => {
    const breaches = checkPatternBudget(patterns)
    expect(breaches.map(formatBreach).join("\n\n")).toBe("")
  })

  test("every lint ceiling equals its pin, so a raised limit is a build failure", () => {
    const configured = readLintLimits(LINT_LIMIT_PINS.map((p) => p.rule))
    const breaches = checkLintLimits(configured)
    expect(breaches.map(formatBreach).join("\n\n")).toBe("")
  })

  test("no test-style defect population grew, and none shrank without its pin being lowered", () => {
    const breaches = checkPatternBudget(measurePatterns(root, measureTestSources(root), TEST_PATTERN_BUDGETS), TEST_PATTERN_BUDGETS)
    expect(breaches.map(formatBreach).join("\n\n")).toBe("")
  })

  test("no protocol literal leaked into a second module and no copied block appeared, and neither population shrank unpinned", () => {
    const breaches = checkPatternBudget(measureDuplication(root, modules), COUNT_BUDGETS)
    expect(breaches.map(formatBreach).join("\n\n")).toBe("")
  })

  test("the scan reaches real source, so a silently-empty gate cannot pass", () => {
    expect(modules.length).toBeGreaterThan(400)
    expect(modules.some((m) => m.path === "src/server/agent-coordinator.ts")).toBe(true)
    expect(modules.every((m) => !m.path.includes(".test."))).toBe(true)
  })
})

describe("the manifest itself", () => {
  test("every module allowance is at or above the threshold", () => {
    for (const [path, allowance] of Object.entries(MODULE_ALLOWANCES)) {
      expect({ path, allowance }).toMatchObject({ allowance: expect.any(Number) })
      expect(allowance).toBeGreaterThanOrEqual(MODULE_LINE_THRESHOLD)
    }
  })

  test("every budget cites a rationale and a driving issue", () => {
    for (const budget of [...PATTERN_BUDGETS, ...TEST_PATTERN_BUDGETS, ...COUNT_BUDGETS]) {
      expect(budget.rationale.length).toBeGreaterThan(20)
      expect(budget.issue).toBeGreaterThan(0)
    }
  })

  test("every pattern budget names the paths it scans", () => {
    for (const budget of [...PATTERN_BUDGETS, ...TEST_PATTERN_BUDGETS]) {
      expect(budget.include.length).toBeGreaterThan(0)
    }
  })

  test("a block copied into a second module counts as a clone, and the same block once does not", () => {
    const block = Array.from({ length: CLONE_WINDOW_LINES }, (_, i) => `const value${i} = compute(${i})`).join("\n")
    const once = countCloneBlocks([{ path: "a.ts", text: block }, { path: "b.ts", text: "const other = 1" }])
    const twice = countCloneBlocks([{ path: "a.ts", text: block }, { path: "b.ts", text: `  ${block.replaceAll("\n", "\n   ")}` }])
    expect(once.count).toBe(0)
    expect(twice.count).toBe(2)
  })

  test("a protocol literal is leaked only once a second module hard-codes it", () => {
    const owner = { path: "routes.ts", text: 'export const SHARE_ROUTE = "/api/share"' }
    const importer = { path: "page.ts", text: "fetch(SHARE_ROUTE)" }
    const copier = { path: "other.ts", text: 'fetch("/api/share")' }
    expect(findLeakedLiterals([owner, importer]).count).toBe(0)
    expect(findLeakedLiterals([owner, importer, copier]).count).toBe(1)
  })

  test("pattern ids are unique across both manifests", () => {
    const ids = [...PATTERN_BUDGETS, ...TEST_PATTERN_BUDGETS, ...COUNT_BUDGETS].map((b) => b.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  test("every pattern regex compiles", () => {
    for (const budget of [...PATTERN_BUDGETS, ...TEST_PATTERN_BUDGETS]) {
      expect(() => new RegExp(budget.pattern)).not.toThrow()
    }
  })

  test("deps-bundles counts every spelling of a bundle, so respelling one is not a fix", () => {
    const budget = PATTERN_BUDGETS.find((b) => b.id === "deps-bundles")
    expect(budget).toBeDefined()
    const expression = new RegExp(budget?.pattern ?? "")
    expect(expression.test("export interface SendCommandDeps {")).toBe(true)
    expect(expression.test("export type StartClaudeSessionDeps = {")).toBe(true)
    expect(expression.test("  deps: {")).toBe(true)
    expect(expression.test("  const x: SendCommandDeps = build()")).toBe(false)
  })

  test("coordinator-passthroughs counts the forwarding method itself, whatever its deps accessor is called", () => {
    const budget = PATTERN_BUDGETS.find((b) => b.id === "coordinator-passthroughs")
    expect(budget).toBeDefined()
    const expression = new RegExp(budget?.pattern ?? "")
    expect(expression.test("    return closeChatFn(this.chatManagementDeps(), chatId)")).toBe(true)
    expect(expression.test("    return closeChatFn(this.buildChatManagementDeps(), chatId)")).toBe(true)
    expect(expression.test("    const x = closeChatFn(deps)")).toBe(false)
  })

  test("test-mock-functions counts mock functions and spies, and leaves module mocks to their own guard", () => {
    const budget = TEST_PATTERN_BUDGETS.find((b) => b.id === "test-mock-functions")
    expect(budget).toBeDefined()
    const expression = new RegExp(budget?.pattern ?? "")
    expect(expression.test("  const onSave = vi.fn(async () => {})")).toBe(true)
    expect(expression.test("  const spy = vi.spyOn(console, \"error\")")).toBe(true)
    expect(expression.test("  const closeFn = vi.fn<(chatId: string) => void>(() => undefined)")).toBe(true)
    expect(expression.test(`${"vi"}.mock("./x", () => ({}))`)).toBe(false)
    expect(expression.test("  expect(onSave.mock.calls).toHaveLength(1)")).toBe(false)
    expect(expression.test("  let recorder: ReturnType<typeof vi.fn>")).toBe(false)
  })

  test("no test-style budget scans src/ops, whose gates quote every pattern as a literal", () => {
    for (const budget of TEST_PATTERN_BUDGETS) {
      expect({ id: budget.id, covered: coveredBy("src/ops/architecture/budget.test.ts", budget.include) })
        .toMatchObject({ covered: false })
    }
  })

  test("no budget scans the manifest or the scanner, which quote every regex as a literal", () => {
    for (const budget of PATTERN_BUDGETS) {
      for (const selfPath of SELF_EXCLUDED_PATHS) {
        expect({ id: budget.id, selfPath, covered: coveredBy(selfPath, budget.include) })
          .toMatchObject({ covered: false })
      }
    }
  })
})
