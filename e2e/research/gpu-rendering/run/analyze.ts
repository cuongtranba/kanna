import { readdirSync } from "node:fs"
import { join } from "node:path"
import { compareTrials, median, percentile, summarizeFrames } from "#e2e/research/gpu-rendering/core/stats.ts"
import type { TraceSummary } from "#e2e/research/gpu-rendering/core/trace.ts"
import { CHAT_VARIANTS } from "#e2e/research/gpu-rendering/lab/chat/variant.ts"
import type { PressureResult, TaskSample } from "#e2e/research/gpu-rendering/lab/worker/mountWorkerLab.ts"
import type { Recording } from "#e2e/research/gpu-rendering/lab/recorder.ts"

interface Header { block: string; engine: string; version: string; display?: string; refreshMs?: number }
interface Condition { variant?: string; backend?: string; mirror?: string }
interface Row { condition: Condition; failed?: string; recording: Recording; trace: TraceSummary | null; heapMb: number | null; idleShare: number; processorShare: number; gpuDevicePercent: number | null; contended: boolean; errors: string[]; checks: Record<string, number | string | boolean | null> }
interface WorkerRow { condition: Condition; operations: number; contended: boolean; trace: TraceSummary | null; measured: { samples?: TaskSample[]; pressure?: PressureResult } }
type Metric = (row: Row) => number | null

const RESULTS = join(import.meta.dirname, "..", "results")
const LEVELS_MS = [16.7, 8.3, 5.6]
const DISPLAY_REFRESH_MS = 1_000 / 120

const perSecond = (value: number, row: Row) => (value * 1_000) / row.recording.durationMs
const traced = (read: (trace: TraceSummary, row: Row) => number | null): Metric => (row) => (row.trace ? read(row.trace, row) : null)
const over = (level: number) => traced(({ frameCpu }) => (frameCpu.length ? (100 * frameCpu.filter((ms) => ms > level).length) / frameCpu.length : null))

const COMPARED: Record<string, Metric> = {
  "CPU per frame interval p95": traced(({ frameCpu }) => percentile(frameCpu, 95)),
  "main ms/s": traced(({ mainTotal }, row) => perSecond(mainTotal, row)),
  "GPU-process CPU ms/s": traced(({ threads }, row) => perSecond(threads.gpu, row)),
}
const SHOWN: Record<string, Metric> = {
  "CPU per frame interval p50 ms": traced(({ frameCpu }) => percentile(frameCpu, 50)),
  "p95": COMPARED["CPU per frame interval p95"] ?? (() => null),
  "p99": traced(({ frameCpu }) => percentile(frameCpu, 99)),
  ">16.7 %": over(LEVELS_MS[0] ?? 0),
  ">8.3 %": over(LEVELS_MS[1] ?? 0),
  ">5.6 %": over(LEVELS_MS[2] ?? 0),
  "main ms/s": COMPARED["main ms/s"] ?? (() => null),
  "script": traced(({ main }, row) => perSecond(main.script, row)),
  "style+layout": traced(({ main }, row) => perSecond(main.style + main.layout, row)),
  "paint": traced(({ main }, row) => perSecond(main.paint, row)),
  "forced ms/s": traced(({ forced }, row) => perSecond(forced.ms, row)),
  "worker CPU": traced(({ threads }, row) => perSecond(threads.worker, row)),
  "thread-pool CPU": traced(({ threads }, row) => perSecond(threads.pool, row)),
  "GPU-process CPU": COMPARED["GPU-process CPU ms/s"] ?? (() => null),
  "GPU device % (whole Mac)": (row) => row.gpuDevicePercent,
  "main blocked ms/s": traced(({ mainWaited }, row) => perSecond(mainWaited, row)),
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
const baselineOf = (condition: Condition) => nameOf({ condition: condition.backend ? { ...condition, backend: condition.backend === "xterm-webgl" ? "xterm-dom" : "dom" } : { ...condition, variant: "baseline" } })

async function analyze(name: string, contended: boolean): Promise<string> {
  const [head = "", ...lines] = (await Bun.file(join(RESULTS, name)).text()).trim().split("\n")
  const header: Header = JSON.parse(head)
  const all: Row[] = lines.map((text) => JSON.parse(text))
  const measured = all.filter((row) => !row.failed)
  const isFallback = ({ condition, checks }: Row) => condition.backend !== undefined && checks.backend !== condition.backend
  const native = measured.filter((row) => !isFallback(row))
  const good = native.filter((row) => row.contended === contended)
  const groups = Map.groupBy(good, nameOf)
  const refreshMs = header.refreshMs ?? DISPLAY_REFRESH_MS
  const idle = good.map((row) => row.idleShare * 100)
  const out = [
    `## ${name.replace(".jsonl", "")}${contended ? ", contended trials (CPU ratios only; no frame claims)" : ""}`, "",
    `${header.engine} ${header.version}, ${header.display ?? "built_in_120hz"}. ${good.length} trials here of ${measured.length} measured; ${native.filter((row) => row.contended).length} contended, ${measured.length - native.length} on a fallback back end, ${all.length - measured.length} execution failures, ${good.reduce((sum, row) => sum + row.errors.length, 0)} page errors. Host idle ${shown(percentile(idle, 0))}–${shown(percentile(idle, 100))} %.`, "",
    line(["condition", "n (contended)", ...Object.keys(SHOWN), "dropped %", "drift px"]), line(Array.from({ length: Object.keys(SHOWN).length + 4 }, () => "---")),
  ]
  for (const [group, rows] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
    const drifts = rows.map((row) => row.checks.anchorDrift).filter((value) => typeof value === "number")
    const lost = rows.filter((row) => row.checks.anchorLost).length
    const dropped = middle(rows, (row) => (summarizeFrames(row.recording.frameIntervals, refreshMs).droppedShare ?? 0) * 100)
    const excluded = native.filter((row) => row.contended && nameOf(row) === group).length
    out.push(line([group, `${rows.length} (${excluded})`, ...Object.values(SHOWN).map((metric) => shown(middle(rows, metric))), shown(dropped), lost ? `LOST in ${lost}` : drifts.length ? shown(Math.max(...drifts.map(Math.abs))) : "–"]))
  }
  out.push("", line(["against the baseline (the shipped chat, the DOM log, or xterm's DOM renderer)", ...Object.keys(COMPARED).map((key) => `${key}, ratio of medians [lowest, highest trial]`)]), line(["---", ...Object.keys(COMPARED).map(() => "---")]))
  for (const [group, rows] of groups) {
    const [first] = rows
    const baseline = first && groups.get(baselineOf(first.condition))
    if (!baseline || baseline === rows) continue
    out.push(line([group, ...Object.values(COMPARED).map((metric) => {
      const [before, after] = [baseline, rows].map((trials) => trials.map(metric).filter((value) => value !== null))
      if (!before?.length || !after?.length) return "–"
      const { ratio, low, high, separated } = compareTrials(before, after)
      return `${ratio.toFixed(2)} [${low.toFixed(2)}, ${high.toFixed(2)}]${separated ? " **separated**" : ""}`
    })]))
  }
  const failures = all.flatMap((row) => (row.failed ? [`- ${nameOf(row)}: ${row.failed.split("\n")[0]}`] : []))
  return [...out, ...(failures.length ? ["", "Failed trials:", ...failures] : [])].join("\n")
}

const prefix = Bun.argv[2] ?? "bench-"
const names = readdirSync(RESULTS).filter((name) => name.startsWith(prefix) && name.endsWith(".jsonl")).sort()

async function analyzeWorker(name: string): Promise<string> {
  const all: WorkerRow[] = (await Bun.file(join(RESULTS, name)).text()).trim().split("\n").slice(1).map((text) => JSON.parse(text))
  const good = all.filter((row) => !row.contended)
  const groups = Map.groupBy(good, nameOf)
  const perOperation = (row: WorkerRow, value: number) => value / row.operations
  const idle = median((groups.get("none · main · chars 0") ?? []).map((row) => perOperation(row, row.trace?.mainTotal ?? 0)))
  const taskLines: string[] = []
  const pressureLines: string[] = []
  for (const [group, rows] of [...groups].sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true }))) {
    const samples = rows.flatMap(({ measured }) => measured.samples ?? [])
    const pressures = rows.flatMap(({ measured }) => (measured.pressure ? [measured.pressure] : []))
    if (samples.length) taskLines.push(line([group, String(rows.length), shown(median(rows.map((row) => perOperation(row, row.trace?.mainTotal ?? 0))) - idle), shown(median(rows.map((row) => perOperation(row, row.trace?.threads.worker ?? 0)))), shown(percentile(samples.map(({ roundTripMs }) => roundTripMs), 50)), shown(percentile(samples.map(({ roundTripMs }) => roundTripMs), 95))]))
    if (pressures.length) {
      const staleness = pressures.flatMap((result) => result.staleness)
      pressureLines.push(line([group, String(rows.length), ...[median(pressures.map(({ submitted }) => submitted)), median(pressures.map(({ delivered }) => delivered)), Math.max(...pressures.map(({ maxPending }) => maxPending)), percentile(staleness, 50), percentile(staleness, 95)].map(shown)]))
    }
  }
  return [
    `## ${name.replace(".jsonl", "")}`, "", `${good.length} trials, ${all.length - good.length} contended ones set aside. Main CPU per operation is trace thread time less the empty-operation control (${shown(idle)} ms), so it includes encoding, posting, deserialising and rebuilding.`, "",
    line(["task · place · characters", "n", "main CPU ms/op", "worker CPU ms/op", "round trip p50 ms", "p95 ms"]), line(Array.from({ length: 6 }, () => "---")), ...taskLines, "",
    line(["policy · streams at 200 tokens/s", "n", "submitted", "delivered", "most pending", "staleness p50 ms", "p95 ms"]), line(Array.from({ length: 7 }, () => "---")), ...pressureLines,
  ].join("\n")
}

const sections = (await Promise.all(names.map((name) => (name.includes("worker") ? [analyzeWorker(name)] : [analyze(name, false), analyze(name, true)])).flat())).filter((section) => !section.includes(" 0 trials here"))
const variantLines = Object.entries(CHAT_VARIANTS).map(([name, { givesUp }]) => line([name, givesUp]))
const legend = ["## What each chat variant gives up", "", line(["variant", "gives up"]), line(["---", "---"]), ...variantLines].join("\n")
await Bun.write(join(RESULTS, `${prefix}tables.md`), `# Benchmark tables\n\nMedians over trials. CPU is thread time from the Chrome trace; "GPU-process CPU" is a CPU thread, not the GPU. "Separated" means that at least four trials a side exist and their ranges do not touch; it is a description of these trials, not a significance test.\n\n${legend}\n\n${sections.join("\n\n")}\n`)
console.log(sections.join("\n\n"))