import { spawnSync } from "node:child_process"
import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import {
  coveredBy,
  PATTERN_BUDGETS,
  PRODUCTION_EXCLUDES,
  TEST_SOURCE_SUFFIXES,
  type ModuleMeasurement,
  type PatternBudget,
  type PatternMeasurement,
} from "#ops/architecture/budget.ts"
import { countCloneBlocks, findLeakedLiterals, type SourceText } from "#ops/architecture/duplication.ts"
import { isJsonArray, isJsonObject, safeJsonParse, type JsonValue } from "#shared/json.ts"

const SOURCE_EXTENSIONS = [".ts", ".tsx"]

const isProductionSource = (relativePath: string): boolean =>
  SOURCE_EXTENSIONS.some((ext) => relativePath.endsWith(ext))
  && !PRODUCTION_EXCLUDES.some((excluded) => relativePath.includes(excluded))

const isTestSource = (relativePath: string): boolean =>
  TEST_SOURCE_SUFFIXES.some((suffix) => relativePath.endsWith(suffix))

const countLines = (contents: string): number => {
  let lines = 0
  for (let i = 0; i < contents.length; i += 1) if (contents[i] === "\n") lines += 1
  return lines
}

function listSources(root: string, directory: string, accepts: (relativePath: string) => boolean): string[] {
  const absolute = path.join(root, directory)
  const found: string[] = []
  for (const entry of readdirSync(absolute, { withFileTypes: true })) {
    const relativePath = path.posix.join(directory, entry.name)
    if (entry.isDirectory()) found.push(...listSources(root, relativePath, accepts))
    else if (accepts(relativePath)) found.push(relativePath)
  }
  return found
}

export const listProductionSources = (root: string, directory: string): string[] =>
  listSources(root, directory, isProductionSource)

const measureSources = (root: string, directory: string, accepts: (relativePath: string) => boolean): ModuleMeasurement[] =>
  listSources(root, directory, accepts)
    .map((relativePath) => ({
      path: relativePath,
      lines: countLines(readFileSync(path.join(root, relativePath), "utf8")),
    }))
    .sort((a, b) => a.path.localeCompare(b.path))

export const measureModules = (root: string, directory = "src"): ModuleMeasurement[] =>
  measureSources(root, directory, isProductionSource)

export const measureTestSources = (root: string, directory = "src"): ModuleMeasurement[] =>
  measureSources(root, directory, isTestSource)

function measurePattern(root: string, sources: readonly ModuleMeasurement[], budget: PatternBudget): PatternMeasurement {
  const expression = new RegExp(budget.pattern)
  const sites: string[] = []
  let count = 0
  let filesScanned = 0

  for (const { path: relativePath } of sources) {
    if (!coveredBy(relativePath, budget.include)) continue
    filesScanned += 1
    const lines = readFileSync(path.join(root, relativePath), "utf8").split("\n")
    lines.forEach((line, index) => {
      if (!expression.test(line)) return
      count += 1
      if (sites.length < 5) sites.push(`${relativePath}:${index + 1}`)
    })
  }

  return { id: budget.id, count, sites, filesScanned }
}

export function measurePatterns(
  root: string,
  sources: readonly ModuleMeasurement[],
  budgets: readonly PatternBudget[] = PATTERN_BUDGETS,
): PatternMeasurement[] {
  return budgets.map((budget) => measurePattern(root, sources, budget))
}

const SELF_QUOTING_PREFIX = "src/ops/architecture/"

export function measureDuplication(root: string, sources: readonly ModuleMeasurement[]): PatternMeasurement[] {
  const texts: SourceText[] = sources.map(({ path: relativePath }) => ({
    path: relativePath,
    text: readFileSync(path.join(root, relativePath), "utf8"),
  }))
  const clones = countCloneBlocks(texts)
  const leaked = findLeakedLiterals(texts.filter((source) => !source.path.startsWith(SELF_QUOTING_PREFIX)))
  return [
    { id: "leaked-protocol-literals", count: leaked.count, sites: leaked.sites, filesScanned: texts.length },
    { id: "code-clones", count: clones.count, sites: clones.sites, filesScanned: texts.length },
  ]
}

const STORE_WRITING_EFFECT_RULE = "src/ops/architecture/store-writing-effects.yml"

function matchSite(match: JsonValue): string | null {
  if (!isJsonObject(match) || typeof match.file !== "string" || !isProductionSource(match.file)) return null
  const start = isJsonObject(match.range) && isJsonObject(match.range.start) ? match.range.start.line : 0
  return `${match.file}:${typeof start === "number" ? start + 1 : 0}`
}

export function measureStoreWritingEffects(root: string, directory = "src/client"): PatternMeasurement[] {
  const scan = spawnSync(
    path.join(root, "node_modules/.bin/ast-grep"),
    ["scan", "--rule", STORE_WRITING_EFFECT_RULE, "--json=compact", directory],
    { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 * 1024 * 1024 },
  )
  const parsed = scan.status === 0 ? safeJsonParse(scan.stdout) : null
  const matches = parsed && isJsonArray(parsed) ? parsed : null
  const sites = (matches ?? []).flatMap((match) => matchSite(match) ?? [])
  return [{
    id: "store-writing-effects",
    count: sites.length,
    sites: sites.slice(0, 5),
    filesScanned: matches === null ? 0 : listProductionSources(root, directory).length,
  }]
}
