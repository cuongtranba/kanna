import { appendFileSync, mkdirSync } from "node:fs"
import { join } from "node:path"
import { parseArgs } from "node:util"
import type { Page } from "@playwright/test"
import { createRandom } from "#e2e/research/gpu-rendering/core/random.ts"
import type { StreamKind } from "#e2e/research/gpu-rendering/core/workload.ts"
import type { ChatVariantName } from "#e2e/research/gpu-rendering/lab/chat/variant.ts"
import { HASTY, PATIENT } from "#e2e/research/gpu-rendering/run/host.ts"
import { openLab, resumeRows, runUncontended, type EngineName, type Trial } from "#e2e/research/gpu-rendering/run/lab.ts"

type Scenario = "idle" | "stream" | "key" | "wheel" | "sweep" | "anchored" | "prepend" | "append" | "switch" | "resize"

interface Condition {
  scenario: Scenario
  variant: ChatVariantName
  kind?: StreamKind
  tokensPerSecond?: number
  messages?: number
  active?: number
  background?: number
  cpuSlowdown?: number
}

interface Block {
  engine: EngineName
  display: keyof typeof DISPLAYS
  conditions: Condition[]
  repeats: number
}

const RESULTS = join(import.meta.dirname, "..", "results")
const VIEWPORT = { width: 1440, height: 900 }
const WARM_MS = 2_500
const ACT_MS = 5_000
const DISPLAYS = {
  built_in_120hz: { refreshMs: 1_000 / 120, position: "2600,100", dpr: 2 },
  dell_60hz: { refreshMs: 1_000 / 60, position: "100,100", dpr: 1 },
} as const

const FACTORS: ChatVariantName[] = ["baseline", "contain", "content-visibility", "promote", "composited-pulse", "no-animation", "reveal-30", "highlight-deferred", "highlight-worker", "parse-cache", "small-set", "worker-set"]
const SETS: ChatVariantName[] = ["baseline", "small-set", "worker-set"]
const IDLE: Condition = { scenario: "idle", variant: "baseline" }

function cross<A, B>(left: readonly A[], right: readonly B[], join: (a: A, b: B) => Condition): Condition[] {
  return left.flatMap((a) => right.map((b) => join(a, b)))
}

const BLOCKS: Record<string, Block> = {
  factors: {
    engine: "chromium", display: "built_in_120hz", repeats: 5,
    conditions: [IDLE, ...cross(FACTORS, ["code", "mixed"] as const, (variant, kind) => ({ scenario: "stream", variant, kind }))],
  },
  scroll: {
    engine: "chromium", display: "built_in_120hz", repeats: 5,
    conditions: [IDLE, ...cross(["baseline", "contain", "content-visibility", "promote", "parse-cache"] as const, ["wheel", "sweep"] as const, (variant, scenario) => ({ scenario, variant, messages: 1_000 }))],
  },
  streams: {
    engine: "chromium", display: "built_in_120hz", repeats: 5,
    conditions: [
      IDLE,
      ...cross(SETS, [1, 5, 10, 20], (variant, active) => ({ scenario: "key", variant, kind: "mixed", active })),
      ...cross([...SETS, "hidden-hold"] as const, [4, 9, 19], (variant, background) => ({ scenario: "key", variant, kind: "mixed", background })),
    ],
  },
  rates: {
    engine: "chromium", display: "built_in_120hz", repeats: 5,
    conditions: [IDLE, ...cross(SETS, [50, 200], (variant, tokensPerSecond) => ({ scenario: "stream", variant, kind: "code", tokensPerSecond }))],
  },
  sizes: {
    engine: "chromium", display: "built_in_120hz", repeats: 4,
    conditions: [IDLE, ...cross(["baseline", "worker-set"] as const, [10_000, 100_000], (variant, messages) => ({ scenario: "idle", variant, messages })).flatMap((condition) =>
      (["wheel", "anchored", "prepend", "append", "switch", "resize"] as const).map((scenario) => ({ ...condition, scenario, kind: "mixed" as const, background: scenario === "switch" ? 1 : 0 })))],
  },
  slow: {
    engine: "chromium", display: "built_in_120hz", repeats: 5,
    conditions: [{ ...IDLE, cpuSlowdown: 4 }, ...cross(SETS, ["code", "mixed"] as const, (variant, kind) => ({ scenario: "key", variant, kind, cpuSlowdown: 4 }))],
  },
  sixty: {
    engine: "chromium", display: "dell_60hz", repeats: 5,
    conditions: [IDLE, ...cross(SETS, ["code", "mixed"] as const, (variant, kind) => ({ scenario: "stream", variant, kind }))],
  },
  firefox: {
    engine: "firefox", display: "dell_60hz", repeats: 4,
    conditions: [IDLE, ...cross(SETS, ["code", "mixed"] as const, (variant, kind) => ({ scenario: "stream", variant, kind })), { scenario: "sweep", variant: "baseline", messages: 1_000 }],
  },
  webkit: {
    engine: "webkit", display: "dell_60hz", repeats: 4,
    conditions: [IDLE, ...cross(SETS, ["code", "mixed"] as const, (variant, kind) => ({ scenario: "stream", variant, kind })), { scenario: "sweep", variant: "baseline", messages: 1_000 }],
  },
}

async function every(page: Page, times: number, step: (index: number) => Promise<void>): Promise<void> {
  for (let index = 0; index < times; index += 1) {
    await step(index)
    await page.waitForTimeout(ACT_MS / times)
  }
}

const stream = (page: Page, { kind = "mixed", tokensPerSecond = 100 }: Condition) =>
  page.evaluate((options) => window.kannaLab.stream(options), { kind, tokensPerSecond })

const scrollBack = async (page: Page) => {
  await page.mouse.move(VIEWPORT.width / 2, VIEWPORT.height / 2)
  await page.mouse.wheel(0, -2_500)
  await page.waitForTimeout(1_000)
}

const rest = (page: Page) => page.waitForTimeout(ACT_MS)

const SCENARIOS: Record<Scenario, { warm?: (page: Page, condition: Condition) => Promise<void>; act: (page: Page) => Promise<void> }> = {
  idle: { act: rest },
  stream: { warm: stream, act: rest },
  key: { warm: stream, act: (page) => every(page, 40, () => page.keyboard.press("a")) },
  wheel: { warm: scrollBack, act: (page) => every(page, 60, (index) => page.mouse.wheel(0, index < 45 ? -400 : 400)) },
  sweep: { warm: scrollBack, act: (page) => page.evaluate(() => window.kannaLab.sweep(-2_880, 4_000)) },
  anchored: { warm: async (page, condition) => { await scrollBack(page); await stream(page, condition) }, act: rest },
  prepend: { warm: scrollBack, act: (page) => every(page, 5, () => page.evaluate(() => window.kannaLab.prepend(200))) },
  append: { act: (page) => every(page, 20, () => page.evaluate(() => window.kannaLab.append(1))) },
  switch: { act: (page) => every(page, 10, (index) => page.evaluate((next) => window.kannaLab.show(next), `chat-${(index + 1) % 2}`)) },
  resize: { act: (page) => every(page, 10, (index) => page.setViewportSize({ ...VIEWPORT, width: index % 2 ? VIEWPORT.width : 900 })) },
}

function trialOf(condition: Condition, keepTrace?: string): Trial {
  const { scenario, variant, messages = 200, active = 1, background = 0, cpuSlowdown } = condition
  const { warm, act } = SCENARIOS[scenario]
  const isAnchored = scenario === "anchored" || scenario === "prepend"
  let anchor: { rowId: string; offsetPx: number } | null = null
  return {
    query: { surface: "chat", variant, messages, active, background },
    cpuSlowdown,
    keepTrace,
    warm: async (page) => {
      await page.setViewportSize(VIEWPORT)
      await warm?.(page, condition)
      await page.waitForTimeout(WARM_MS)
      if (isAnchored) anchor = await page.evaluate(() => window.kannaLab.anchor())
    },
    act,
    check: async (page) => {
      const state = await page.evaluate(() => window.kannaLab.scrollState())
      const offset = anchor && await page.evaluate((rowId) => window.kannaLab.offsetOf(rowId), anchor.rowId)
      return {
        fromEnd: state.height - state.client - state.top,
        anchorDrift: anchor && offset !== null ? offset - anchor.offsetPx : null,
        anchorLost: anchor !== null && offset === null,
        rows: await page.evaluate(() => document.querySelectorAll("[data-transcript-row-id]").length),
        elements: await page.evaluate(() => document.querySelectorAll("*").length),
      }
    },
  }
}

const rounded = (values: readonly number[]) => values.map((value) => Math.round(value * 100) / 100)

async function runBlock(name: string, { engine, display, conditions, repeats }: Block, { quick, fill }: { quick: boolean; fill: boolean }): Promise<void> {
  const { refreshMs, position, dpr } = DISPLAYS[display]
  const path = join(RESULTS, quick ? `quick-${name}.jsonl` : `bench-${name}.jsonl`)
  const lab = await openLab({ engine, headed: true, viewport: VIEWPORT, dpr, windowPosition: position, patienceMs: fill ? PATIENT : HASTY })
  const isDone = await resumeRows(path, { block: name, engine, version: lab.version, gpu: lab.gpu, display, refreshMs, dpr, viewport: VIEWPORT, repeats, actMs: ACT_MS }, fill)
  const random = createRandom(name.length)
  for (let repeat = 0; repeat < (quick ? 1 : repeats); repeat += 1) {
    const order = conditions.map((condition) => ({ condition, rank: random() })).sort((a, b) => a.rank - b.rank)
    for (const { condition } of order) {
      if (isDone(repeat, condition)) continue
      const label = Object.values(condition).join("-")
      const keepTrace = !quick && repeat === 0 && SETS.includes(condition.variant) && name === "factors" ? join(RESULTS, "traces", `${name}-${label}.json.gz`) : undefined
      try {
        await runUncontended(lab, trialOf(condition, keepTrace), ({ recording, trace, ...rest }) => {
          const row = {
            repeat, condition, ...rest,
            recording: { ...recording, frameIntervals: rounded(recording.frameIntervals), inputDelays: rounded(recording.inputDelays), inputToPaint: rounded(recording.inputToPaint) },
            trace: trace && { ...trace, frameIntervals: rounded(trace.frameIntervals), frameCpu: rounded(trace.frameCpu) },
          }
          appendFileSync(path, `${JSON.stringify(row)}\n`)
        })
      } catch (error) {
        if (lab.page.isClosed()) throw error
        appendFileSync(path, `${JSON.stringify({ repeat, condition, failed: String(error) })}\n`)
      }
    }
    console.log(new Date().toISOString(), name, "repeat", repeat + 1, "of", repeats)
  }
  await lab.close()
}

const { values, positionals } = parseArgs({ args: Bun.argv.slice(2), options: { quick: { type: "boolean", default: false }, fill: { type: "boolean", default: false } }, allowPositionals: true })
mkdirSync(join(RESULTS, "traces"), { recursive: true })
for (const name of positionals.length ? positionals : Object.keys(BLOCKS)) {
  const block = BLOCKS[name]
  if (!block) throw new Error(`no block ${name}; there are ${Object.keys(BLOCKS).join(", ")}`)
  await runBlock(name, block, values)
}