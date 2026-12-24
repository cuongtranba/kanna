import { appendFileSync, mkdirSync } from "node:fs"
import { join } from "node:path"
import { parseArgs } from "node:util"
import { createRandom } from "#e2e/research/gpu-rendering/core/random.ts"
import type { LogLabBackend, Scenario } from "#e2e/research/gpu-rendering/lab/log/mountLogLab.ts"
import type { Place, Policy, Task } from "#e2e/research/gpu-rendering/lab/worker/mountWorkerLab.ts"
import { waitForQuietHost } from "#e2e/research/gpu-rendering/run/host.ts"
import { openLab, resumeRows, runUncontended, type EngineName, type Lab } from "#e2e/research/gpu-rendering/run/lab.ts"

const RESULTS = join(import.meta.dirname, "..", "results")
const VIEWPORT = { width: 1440, height: 900 }
const BACKENDS: LogLabBackend[] = ["dom", "canvas2d", "offscreen", "webgl", "webgpu", "xterm-dom", "xterm-webgl"]
const SCENARIOS: Scenario[] = ["append", "scroll", "resize"]
const TASKS: Task[] = ["highlight", "markdown", "log"]
const PLACES: Place[] = ["main", "worker", "worker-transfer"]
const DURATION_MS = 4_000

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
      await runUncontended(lab, {
        query: { surface: "log", backend, mirror, lines: 10_000 },
        recordsItself: true,
        warm: (page) => page.waitForTimeout(500),
        act: (page) => page.evaluate(([name, durationMs]) => window.kannaLab.run(name, { durationMs }), [scenario, DURATION_MS] as const),
        check: (page) => page.evaluate(() => ({ backend: window.kannaLab.backend(), bytes: window.kannaLab.bytes(), elements: document.querySelectorAll("*").length })),
      }, ({ recording, trace, ...rest }) => {
        save({ repeat, condition, ...rest, recording: { ...recording, frameIntervals: rounded(recording.frameIntervals) }, trace: trace && { ...trace, frameIntervals: rounded(trace.frameIntervals), frameCpu: rounded(trace.frameCpu) } })
      })
    }
    console.log(new Date().toISOString(), "logs repeat", repeat + 1, "of", repeats)
  }
}

async function worker(lab: Lab, isDone: IsDone, save: Save, repeats: number): Promise<void> {
  await lab.open({ surface: "worker" })
  const random = createRandom(6)
  const samples = TASKS.flatMap((task) => PLACES.flatMap((place) => [1_000, 6_000, 32_000].map((chars) => ({ task, place, chars }))))
    .filter(({ task, place }) => place !== "worker-transfer" || task === "log")
  for (let repeat = 0; repeat < repeats; repeat += 1) {
    for (const condition of shuffled(samples, random)) {
      if (isDone(repeat, condition)) continue
      await waitForQuietHost()
      const result = await lab.page.evaluate(({ task, place, chars }) => window.kannaLab.sample(task, place, chars, 10), condition)
      save({ repeat, condition, samples: result.map(({ mainMs, roundTripMs, workMs }) => rounded([mainMs, roundTripMs, workMs])) })
    }
    for (const policy of ["every", "latest"] as const satisfies readonly Policy[]) {
      for (const streams of [1, 5, 20]) {
        if (isDone(repeat, { policy, streams })) continue
        await waitForQuietHost()
        const { staleness, ...rest } = await lab.page.evaluate(([how, count]) => window.kannaLab.pressure(how, count, 200, 6_000), [policy, streams] as const)
        save({ repeat, condition: { policy, streams }, ...rest, staleness: rounded(staleness) })
      }
    }
    console.log(new Date().toISOString(), "worker repeat", repeat + 1, "of", repeats)
  }
}

const BLOCKS = { logs, worker }
const { values, positionals } = parseArgs({
  args: Bun.argv.slice(2),
  options: { engine: { type: "string", default: "chromium" }, repeats: { type: "string", default: "5" } },
  allowPositionals: true,
})
const engine = (["chromium", "firefox", "webkit"] as const satisfies readonly EngineName[]).find((name) => name === values.engine)
if (!engine) throw new Error(`no engine ${values.engine}`)
mkdirSync(RESULTS, { recursive: true })
for (const name of positionals.length ? positionals : Object.keys(BLOCKS)) {
  if (name !== "logs" && name !== "worker") throw new Error(`no block ${name}`)
  const path = join(RESULTS, `bench-${name}-${engine}.jsonl`)
  const lab = await openLab({ engine, headed: true, viewport: VIEWPORT, dpr: 2, windowPosition: "2600,100" })
  const isDone = await resumeRows(path, { block: name, engine, version: lab.version, gpu: lab.gpu, viewport: VIEWPORT, dpr: 2, durationMs: DURATION_MS })
  await BLOCKS[name](lab, isDone, (row) => appendFileSync(path, `${JSON.stringify(row)}\n`), Number(values.repeats))
  await lab.close()
}