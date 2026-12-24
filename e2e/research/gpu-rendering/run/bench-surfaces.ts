import { appendFileSync, mkdirSync } from "node:fs"
import { join } from "node:path"
import { parseArgs } from "node:util"
import { createRandom } from "#e2e/research/gpu-rendering/core/random.ts"
import type { LogLabBackend, Scenario } from "#e2e/research/gpu-rendering/lab/log/mountLogLab.ts"
import type { Place, Policy, PressureResult, Task, TaskSample } from "#e2e/research/gpu-rendering/lab/worker/mountWorkerLab.ts"
import { HASTY, PATIENT } from "#e2e/research/gpu-rendering/run/host.ts"
import { openLab, resumeRows, type EngineName, type Lab } from "#e2e/research/gpu-rendering/run/lab.ts"

const RESULTS = join(import.meta.dirname, "..", "results")
const VIEWPORT = { width: 1440, height: 900 }
const BACKENDS: LogLabBackend[] = ["dom", "canvas2d", "offscreen", "webgl", "webgpu", "xterm-dom", "xterm-webgl"]
const SCENARIOS: Scenario[] = ["append", "scroll", "resize"]
const TASKS: Exclude<Task, "none">[] = ["highlight", "markdown", "log"]
const PLACES: Place[] = ["main", "worker", "worker-transfer"]
const DURATION_MS = 4_000
const OPERATIONS = 20
const PRESSURE_MS = 6_000

type Save = (row: object) => void
type IsDone = Awaited<ReturnType<typeof resumeRows>>

function shuffled<Item>(items: readonly Item[], random: () => number): Item[] {
  return items.map((item) => ({ item, rank: random() })).sort((a, b) => a.rank - b.rank).map(({ item }) => item)
}

const rounded = (values: readonly number[]) => values.map((value) => Math.round(value * 100) / 100)

async function logs(lab: Lab, isDone: IsDone, save: Save, repeats: number): Promise<void> {
  const conditions = [
    ...BACKENDS.flatMap((backend) => SCENARIOS.map((scenario) => ({ backend, scenario, mirror: "on" }))),
    ...BACKENDS.flatMap((backend) => (["append", "scroll"] as const).map((scenario) => ({ backend, scenario, mirror: "off" }))),
    { backend: "dom" as const, scenario: "idle" as const, mirror: "on" },
  ]
  const random = createRandom(5)
  for (let repeat = 0; repeat < repeats; repeat += 1) {
    for (const condition of shuffled(conditions, random)) {
      if (isDone(repeat, condition)) continue
      const { backend, scenario, mirror } = condition
      const { recording, trace, ...rest } = await lab.run({
        query: { surface: "log", backend, mirror, lines: 10_000 },
        recordsItself: true,
        warm: (page) => page.waitForTimeout(500),
        act: (page) => page.evaluate(([name, durationMs]) => window.kannaLab.run(name, { durationMs }), [scenario, DURATION_MS] as const),
        check: (page) => page.evaluate(() => ({ backend: window.kannaLab.backend(), bytes: window.kannaLab.bytes(), elements: document.querySelectorAll("*").length })),
      })
      save({ repeat, condition, ...rest, recording: { ...recording, frameIntervals: rounded(recording.frameIntervals) }, trace: trace && { ...trace, frameIntervals: rounded(trace.frameIntervals), frameCpu: rounded(trace.frameCpu) } })
    }
    console.log(new Date().toISOString(), "logs repeat", repeat + 1, "of", repeats)
  }
}

async function worker(lab: Lab, isDone: IsDone, save: Save, repeats: number): Promise<void> {
  const conditions = [
    { task: "none" as const, place: "main" as const, chars: 0 },
    ...TASKS.flatMap((task) => PLACES.flatMap((place) => [1_000, 6_000, 32_000].map((chars) => ({ task, place, chars })))).filter(({ task, place }) => place !== "worker-transfer" || task === "log"),
    ...(["every", "latest"] as const satisfies readonly Policy[]).flatMap((policy) => [1, 5, 20].map((streams) => ({ policy, streams }))),
  ]
  const random = createRandom(6)
  for (let repeat = 0; repeat < repeats; repeat += 1) {
    for (const condition of shuffled(conditions, random)) {
      if (isDone(repeat, condition)) continue
      const measured: { samples?: TaskSample[]; pressure?: PressureResult } = {}
      const { recording, trace, ...rest } = await lab.run({
        query: { surface: "worker" },
        warm: async (page) => { if ("task" in condition) await page.evaluate(({ task, place, chars }) => window.kannaLab.sample(task, place, chars, 3), condition) },
        act: async (page) => {
          if ("task" in condition) measured.samples = await page.evaluate(({ task, place, chars, times }) => window.kannaLab.sample(task, place, chars, times), { ...condition, times: OPERATIONS })
          else measured.pressure = await page.evaluate(({ policy, streams, durationMs }) => window.kannaLab.pressure(policy, streams, 200, durationMs), { ...condition, durationMs: PRESSURE_MS })
        },
      })
      save({ repeat, condition, operations: OPERATIONS, ...rest, measured, recording: { ...recording, frameIntervals: rounded(recording.frameIntervals) }, trace: trace && { ...trace, frameIntervals: [], frameCpu: [] } })
    }
    console.log(new Date().toISOString(), "worker repeat", repeat + 1, "of", repeats)
  }
}

const BLOCKS = { logs, worker }
const { values, positionals } = parseArgs({
  args: Bun.argv.slice(2),
  options: { engine: { type: "string", default: "chromium" }, repeats: { type: "string", default: "5" }, fill: { type: "boolean", default: false }, quick: { type: "boolean", default: false } },
  allowPositionals: true,
})
const engine = (["chromium", "firefox", "webkit"] as const satisfies readonly EngineName[]).find((name) => name === values.engine)
if (!engine) throw new Error(`no engine ${values.engine}`)
mkdirSync(RESULTS, { recursive: true })
for (const name of positionals.length ? positionals : Object.keys(BLOCKS)) {
  if (name !== "logs" && name !== "worker") throw new Error(`no block ${name}`)
  const path = join(RESULTS, `${values.quick ? "quick" : "bench"}-${name}-${engine}.jsonl`)
  const lab = await openLab({ engine, headed: true, viewport: VIEWPORT, dpr: 2, windowPosition: "2600,100", patienceMs: values.quick ? 0 : values.fill ? PATIENT : HASTY })
  const isDone = await resumeRows(path, { block: name, engine, version: lab.version, gpu: lab.gpu, viewport: VIEWPORT, dpr: 2, durationMs: DURATION_MS }, values.fill)
  await BLOCKS[name](lab, isDone, (row) => appendFileSync(path, `${JSON.stringify(row)}\n`), values.quick ? 1 : Number(values.repeats))
  await lab.close()
}