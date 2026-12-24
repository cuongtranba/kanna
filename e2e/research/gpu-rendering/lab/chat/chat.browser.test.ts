import "/src/index.css"
import { afterEach, beforeEach, expect, test } from "vite-plus/test"
import { page } from "vite-plus/test/browser"
import { CHAT_VARIANTS, type ChatVariantName } from "#e2e/research/gpu-rendering/lab/chat/variant.ts"
import type { ChatLabHandle } from "#e2e/research/gpu-rendering/lab/chat/mountChatLab.tsx"
import { createRecorder } from "#e2e/research/gpu-rendering/lab/recorder.ts"

const BLANKET = ["contain", "content-visibility", "promote"] as const satisfies readonly ChatVariantName[]
const CANDIDATES = ["baseline", "composited-pulse", "reveal-30", "hidden-hold", "highlight-deferred", "highlight-worker", "parse-cache", "small-set", "worker-set"] as const satisfies readonly ChatVariantName[]
const VIEWPORTS = [[390, 844], [1440, 900], [2560, 1440]] as const
const FAST = { kind: "mixed", tokensPerSecond: 2_000 } as const
const WAIT = { timeout: 20_000 }

const recorder = createRecorder()
const { mount } = await import("#e2e/research/gpu-rendering/lab/chat/mountChatLab.tsx")
let mounted: { lab: ChatLabHandle; host: HTMLElement } | null = null

async function open(variant: ChatVariantName, params: Record<string, string> = {}, startWorker?: () => Worker): Promise<ChatLabHandle> {
  const host = document.body.appendChild(document.createElement("div"))
  const lab = await mount(host, new URLSearchParams({ variant, messages: "120", ...params }), recorder, startWorker)
  mounted = { lab, host }
  await expect.poll(() => distanceFromEnd(lab), WAIT).toBeLessThanOrEqual(1)
  await untilStill(() => `${lab.scrollState().height}:${document.querySelectorAll(".shiki-highlighted").length}`)
  return lab
}

function distanceFromEnd(lab: ChatLabHandle): number {
  if (!document.querySelector("[data-transcript-row-id]")) return Number.POSITIVE_INFINITY
  const { top, height, client } = lab.scrollState()
  return height - client - top
}

async function untilStill<Value>(read: () => Value): Promise<Value> {
  let previous = read()
  let still = 0
  await expect.poll(() => {
    const current = read()
    still = Object.is(current, previous) ? still + 1 : 0
    previous = current
    return still
  }, { ...WAIT, interval: 50 }).toBeGreaterThanOrEqual(8)
  return previous
}

const codeWithoutColour = () => document.querySelectorAll('pre code[class*="language-"]:not(.shiki-highlighted)').length

async function steadyPicture(): Promise<string> {
  let previous = ""
  await expect.poll(async () => {
    const shot = await page.screenshot({ save: false })
    if (typeof shot !== "string") throw new Error("the screenshot is not a base64 string")
    const steady = shot === previous
    previous = shot
    return steady
  }, { ...WAIT, interval: 250 }).toBe(true)
  return previous
}

function visibleHtml(): string {
  const rows = [...document.querySelectorAll("[data-transcript-row-id]")]
  const topOf = (row: Element) => row.getBoundingClientRect().top
  return rows
    .filter((row) => row.getBoundingClientRect().bottom > 0 && topOf(row) < window.innerHeight)
    .sort((a, b) => topOf(a) - topOf(b))
    .map((row) => row.innerHTML.replace(/ (id|aria-controls|aria-labelledby)="[^"]*"/g, ""))
    .join("\n")
}

beforeEach(() => page.viewport(1440, 900))

afterEach(() => {
  mounted?.lab.dispose()
  mounted?.host.remove()
  mounted = null
})

const liveText = (chatId: string) => document.querySelector(`[data-lab-chat="${chatId}"] [data-testid="live-block-text"]`)?.textContent ?? ""

async function hideWhileStreaming(variant: ChatVariantName): Promise<{ lab: ChatLabHandle; commitsWhileHidden: () => Promise<number>; seen: string }> {
  const lab = await open(variant, { background: "1" })
  lab.stream({ kind: "prose", tokensPerSecond: 40, lanes: 1 })
  await expect.poll(() => liveText("chat-0").length, WAIT).toBeGreaterThan(80)
  const seen = liveText("chat-0")
  lab.show("chat-1")
  await (variant === "baseline" ? expect.poll(() => lab.shown(), WAIT).toEqual(["chat-1"]) : untilStill(() => liveText("chat-0")))
  const commitsWhileHidden = async () => {
    const streamed = lab.streamed("chat-0")
    recorder.begin()
    await expect.poll(() => lab.streamed("chat-0") - streamed, WAIT).toBeGreaterThan(200)
    return recorder.end().commits
  }
  return { lab, commitsWhileHidden, seen }
}

test("the shipped client keeps committing for a hidden session that is still streaming", async () => {
  const { commitsWhileHidden } = await hideWhileStreaming("baseline")
  expect(await commitsWhileHidden()).toBeGreaterThan(5)
})

test("under hidden-hold a hidden session costs no commits, and reopening it carries on from what was on screen", async () => {
  const { lab, commitsWhileHidden, seen } = await hideWhileStreaming("hidden-hold")
  await expect.poll(commitsWhileHidden, WAIT).toBe(0)
  lab.show("chat-0")
  const shown: string[] = []
  await expect.poll(() => {
    shown.push(liveText("chat-0"))
    return (shown.at(-1) ?? "").length
  }, { ...WAIT, interval: 16 }).toBeGreaterThan(seen.length + 200)
  for (const text of shown) expect(text.startsWith(seen.slice(0, 60))).toBe(true)
  expect(Math.min(...shown.map((text) => text.length))).toBeGreaterThanOrEqual(seen.length)
})

test("while code streams, the worker keeps it highlighted and the deferred variant shows it plain", async () => {
  const highlighted: Record<string, number> = {}
  for (const variant of ["highlight-worker", "highlight-deferred"] as const) {
    const lab = await open(variant)
    lab.stream({ kind: "code", tokensPerSecond: 100 })
    const firstBlocks = () => document.querySelectorAll('[data-testid="live-block-text"] pre code.shiki-highlighted').length
    if (variant === "highlight-worker") await expect.poll(firstBlocks, WAIT).toBeGreaterThan(0)
    let samples = 0
    let coloured = 0
    await expect.poll(() => {
      const live = document.querySelector('[data-testid="live-block-text"] pre code')
      if (live && (live.textContent?.length ?? 0) > 300) {
        samples += 1
        if (live.classList.contains("shiki-highlighted")) coloured += 1
      }
      return samples
    }, { ...WAIT, interval: 50 }).toBeGreaterThan(40)
    highlighted[variant] = coloured / samples
    lab.dispose()
    mounted?.host.remove()
    mounted = null
  }
  expect(highlighted["highlight-worker"]).toBeGreaterThan(0.9)
  expect(highlighted["highlight-deferred"]).toBeLessThan(0.1)
})

const FAILING_WORKERS = {
  "fails to start": "throw new Error('no start')",
  "fails on its first job": "onmessage = () => { throw new Error('no work') }",
}

for (const [failure, script] of Object.entries(FAILING_WORKERS)) {
  test(`when the highlight worker ${failure}, settled and streaming code are still highlighted as in the shipped client`, async () => {
    await page.viewport(1440, 4000)
    await open("baseline")
    await expect.poll(visibleHtml, WAIT).toContain("shiki-highlighted")
    const shipped = visibleHtml()
    mounted?.lab.dispose()
    mounted?.host.remove()
    const url = URL.createObjectURL(new Blob([script], { type: "text/javascript" }))
    const lab = await open("highlight-worker", {}, () => new Worker(url))
    await expect.poll(visibleHtml, WAIT).toBe(shipped)
    lab.stream({ kind: "code", tokensPerSecond: 100 })
    await expect.poll(() => document.querySelectorAll('[data-testid="live-block-text"] pre code.shiki-highlighted').length, WAIT).toBeGreaterThan(0)
    URL.revokeObjectURL(url)
  })
}

test("content-visibility on every row misreports the length of the transcript, so it cannot sit under the virtualised list", async () => {
  const heights: number[] = []
  for (const name of ["baseline", "content-visibility"] as const) {
    const lab = await open(name)
    heights.push(lab.scrollState().height)
    lab.dispose()
  }
  const [shipped = 0, skipped = 0] = heights
  expect(Math.abs(skipped - shipped) / shipped).toBeGreaterThan(0.1)
})

for (const variant of [...CANDIDATES, ...BLANKET]) {
  test(`${variant}: a reader who scrolled up keeps the row and its place while replies stream and settle below`, async () => {
    const lab = await open(variant)
    lab.scrollTo(lab.scrollState().top - 2_500)
    await untilStill(() => lab.scrollState().height)
    const anchor = lab.anchor()
    lab.stream(FAST)
    let drift = 0
    await expect.poll(() => {
      const offset = lab.offsetOf(anchor.rowId)
      drift = Math.max(drift, offset === null ? Number.POSITIVE_INFINITY : Math.abs(offset - anchor.offsetPx))
      return lab.settled()
    }, { ...WAIT, interval: 16 }).toBeGreaterThanOrEqual(2)
    expect(drift).toBeLessThanOrEqual(1)
  })

  test(`${variant}: older history that loads above the reader does not move the row being read`, async () => {
    const lab = await open(variant)
    lab.scrollTo(lab.scrollState().top - 1_500)
    await untilStill(() => lab.scrollState().height)
    const anchor = lab.anchor()
    const height = lab.scrollState().height
    lab.prepend(60)
    await expect.poll(() => lab.scrollState().height, WAIT).toBeGreaterThan(height)
    await untilStill(() => lab.offsetOf(anchor.rowId))
    expect(Math.abs((lab.offsetOf(anchor.rowId) ?? Number.POSITIVE_INFINITY) - anchor.offsetPx)).toBeLessThanOrEqual(1)
  })

  test(`${variant}: a reader at the exact end follows the reply, and the page goes quiet when it stops`, async () => {
    const lab = await open(variant)
    recorder.begin()
    lab.stream(FAST)
    await expect.poll(() => lab.settled(), WAIT).toBeGreaterThanOrEqual(1)
    lab.stop()
    expect(recorder.end().commits).toBeGreaterThan(0)
    const height = await untilStill(() => lab.scrollState().height)
    await expect.poll(() => distanceFromEnd(lab), WAIT).toBeLessThanOrEqual(1)
    await expect.poll(async () => {
      recorder.begin()
      await untilStill(() => lab.scrollState().height)
      return recorder.end().commits
    }, WAIT).toBe(0)
    expect(lab.scrollState().height).toBe(height)
  })

}

for (const variant of CANDIDATES) {
  test(`${variant}: settled messages have the markup and the pixels of the shipped client at every size`, async () => {
    const shots: Record<string, string>[] = []
    const markup: string[] = []
    for (const name of ["baseline", variant] as const) {
      const byViewport: Record<string, string> = {}
      await page.viewport(1440, 900)
      const lab = await open(name)
      for (const [width, height] of VIEWPORTS) {
        await page.viewport(width, height)
        await untilStill(() => lab.scrollState().height)
        await untilStill(() => document.querySelectorAll(".shiki-highlighted").length)
        lab.scrollTo(lab.scrollState().height)
        await untilStill(() => lab.scrollState().top)
        await expect.poll(codeWithoutColour, WAIT).toBe(0)
        byViewport[`${width}x${height}`] = await steadyPicture()
      }
      shots.push(byViewport)
      markup.push(visibleHtml())
      lab.dispose()
      mounted?.host.remove()
      mounted = null
    }
    expect(markup[0]).toContain("shiki-highlighted")
    expect(markup[1] === markup[0], "markup").toBe(true)
    for (const size of Object.keys(shots[0] ?? {})) expect(shots[1]?.[size] === shots[0]?.[size], size).toBe(true)
  })
}

test("every variant the benchmark can run is a named variant", () => {
  expect(Object.keys(CHAT_VARIANTS)).toEqual(expect.arrayContaining([...CANDIDATES]))
})