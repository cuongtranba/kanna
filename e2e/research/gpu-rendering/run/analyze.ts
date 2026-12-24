import { readdirSync } from "node:fs"
import { join } from "node:path"
import { compareTrials, median, percentile, summarizeFrames } from "#e2e/research/gpu-rendering/core/stats.ts"
import type { TraceSummary } from "#e2e/research/gpu-rendering/core/trace.ts"
import type { Recording } from "#e2e/research/gpu-rendering/lab/recorder.ts"

interface Header { block: string; engine: string; version: string; display?: string; refreshMs?: number }
interface Condition { variant?: string; backend?: string; mirror?: string }
interface Row { condition: Condition; failed?: string; recording: Recording; trace: TraceSummary | null; heapMb: number | null; loadAverage: number; idleShare: number; contended: boolean; errors: string[]; checks: Record<string, number | string | boolean | null> }
type Metric = (row: Row) => number | null

const RESULTS = join(import.meta.dirname, "..", "results")
const BUDGETS = [1_000 / 60, 1_000 / 120, 1_000 / 180]
const DISPLAY_REFRESH_MS = 1_000 / 120

const perSecond = (value: number, row: Row) => (value * 1_000) / row.recording.durationMs
const traced = (read: (trace: TraceSummary, row: Row) => number | null): Metric => (row) => (row.trace ? read(row.trace, row) : null)
const overBudget = (budget: number) => traced(({ frameCpu }) => (frameCpu.length ? (100 * frameCpu.filter((ms) => ms > budget).length) / frameCpu.length : null))

const COMPARED: Record<string, Metric> = {
  "CPU/frame p95 ms": traced(({ frameCpu }) => percentile(frameCpu, 95)),
  "main ms/s": traced(({ mainTotal }, row) => perSecond(mainTotal, row)),
  "GPU main ms/s": traced(({ threads }, row) => perSecond(threads.gpu, row)),
}
const SHOWN: Record<string, Metric> = {
  "CPU/frame p50": traced(({ frameCpu }) => percentile(frameCpu, 50)),
  "p95": COMPARED["CPU/frame p95 ms"] ?? (() => null),
  "p99": traced(({ frameCpu }) => percentile(frameCpu, 99)),
  ">16.7 %": overBudget(BUDGETS[0] ?? 0),
  ">8.3 %": overBudget(BUDGETS[1] ?? 0),
  ">5.6 %": overBudget(BUDGETS[2] ?? 0),
  "main ms/s": COMPARED["main ms/s"] ?? (() => null),
  "script": traced(({ main }, row) => perSecond(main.script, row)),
  "style+layout": traced(({ main }, row) => perSecond(main.style + main.layout, row)),
  "paint": traced(({ main }, row) => perSecond(main.paint, row)),
  "forced ms/s": traced(({ forced }, row) => perSecond(forced.ms, row)),
  "worker": traced(({ threads }, row) => perSecond(threads.worker, row)),
  "raster": traced(({ threads }, row) => perSecond(threads.pool, row)),
  "GPU main": COMPARED["GPU main ms/s"] ?? (() => null),
  "commits/s": (row) => perSecond(row.recording.commits, row),
  "interval p50": (row) => percentile(row.recording.frameIntervals, 50),
  "i p95": (row) => percentile(row.recording.frameIntervals, 95),
  "i p99": (row) => percentile(row.recording.frameIntervals, 99),
  "key→paint p95": (row) => percentile(row.recording.inputToPaint ?? [], 95),
  "heap MB": (row) => row.heapMb,
}

function middle(rows: readonly Row[], metric: Metric): number | null {
  const values = rows.map(metric).filter((value) => value !== null)
  return values.length ? median(values) : null
}

const shown = (value: number | null) => (value === null ? "–" : value >= 100 ? value.toFixed(0) : value >= 10 ? value.toFixed(1) : value.toFixed(2))
const line = (cells: readonly string[]) => `| ${cells.join(" | ")} |`
const nameOf = ({ condition }: { condition: Condition }) => Object.entries(condition).map(([key, value]) => (typeof value === "number" ? `${key} ${value}` : value)).join(" · ")
const baselineOf = (condition: Condition) => nameOf({ condition: condition.backend ? { ...condition, backend: "dom" } : { ...condition, variant: "baseline" } })

async function analyze(name: string): Promise<string> {
  const [head = "", ...lines] = (await Bun.file(join(RESULTS, name)).text()).trim().split("\n")
  const header: Header = JSON.parse(head)
  const all: Row[] = lines.map((text) => JSON.parse(text))
  const measured = all.filter((row) => !row.failed)
  const good = measured.filter((row) => !row.contended)
  const groups = Map.groupBy(good, nameOf)
  const refreshMs = header.refreshMs ?? DISPLAY_REFRESH_MS
  const idle = good.map((row) => row.idleShare * 100)
  const out = [
    `## ${name.replace(".jsonl", "")}`, "",
    `${header.engine} ${header.version}, ${header.display ?? "built_in_120hz"}, ${good.length} trials, ${all.length - good.length} failed, page errors ${good.reduce((sum, row) => sum + row.errors.length, 0)}, ${measured.length - good.length} contended trials set aside, host idle ${shown(percentile(idle, 0))}–${shown(percentile(idle, 100))} %.`, "",
    line(["condition", "n", ...Object.keys(SHOWN), "dropped %", "drift px"]), line(Array.from({ length: Object.keys(SHOWN).length + 4 }, () => "---")),
  ]
  for (const [group, rows] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
    const drift = Math.max(...rows.map((row) => Math.abs(Number(row.checks.anchorDrift ?? Number.NaN))))
    const dropped = middle(rows, (row) => (summarizeFrames(row.recording.frameIntervals, refreshMs).droppedShare ?? 0) * 100)
    out.push(line([group, String(rows.length), ...Object.values(SHOWN).map((metric) => shown(middle(rows, metric))), shown(dropped), Number.isNaN(drift) ? "–" : shown(drift)]))
  }
  out.push("", line(["against the shipped DOM", ...Object.keys(COMPARED).map((key) => `${key}, ratio [95% CI]`)]), line(["---", ...Object.keys(COMPARED).map(() => "---")]))
  for (const [group, rows] of groups) {
    const [first] = rows
    const baseline = first && groups.get(baselineOf(first.condition))
    if (!baseline || baseline === rows) continue
    out.push(line([group, ...Object.values(COMPARED).map((metric) => {
      const [before, after] = [baseline, rows].map((trials) => trials.map(metric).filter((value) => value !== null))
      if (!before?.length || !after?.length) return "–"
      const { ratio, low, high, resolved } = compareTrials(before, after)
      return `${ratio.toFixed(2)} [${low.toFixed(2)}, ${high.toFixed(2)}]${resolved ? "" : " unresolved"}`
    })]))
  }
  const failures = all.flatMap((row) => (row.failed ? [`- ${nameOf(row)}: ${row.failed.split("\n")[0]}`] : []))
  return [...out, ...(failures.length ? ["", "Failed trials:", ...failures] : [])].join("\n")
}

const prefix = Bun.argv[2] ?? "bench-"
const names = readdirSync(RESULTS).filter((name) => name.startsWith(prefix) && name.endsWith(".jsonl") && !name.includes("worker")).sort()
const sections = await Promise.all(names.map(analyze))
await Bun.write(join(RESULTS, `${prefix}tables.md`), `# Benchmark tables\n\nMedians over trials. CPU is thread time from the Chrome trace.\n\n${sections.join("\n\n")}\n`)
console.log(sections.join("\n\n"))
