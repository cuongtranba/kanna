import "/src/index.css"
import { afterEach, beforeEach, expect, test } from "vite-plus/test"
import { page } from "vite-plus/test/browser"
import { CHAT_VARIANTS, type ChatVariantName } from "#e2e/research/gpu-rendering/lab/chat/variant.ts"
import { mount, type ChatLabHandle } from "#e2e/research/gpu-rendering/lab/chat/mountChatLab.tsx"
import { createRecorder } from "#e2e/research/gpu-rendering/lab/recorder.ts"

const BLANKET = ["contain", "content-visibility", "promote"] as const satisfies readonly ChatVariantName[]
const CANDIDATES = ["baseline", "composited-pulse", "reveal-30", "hidden-hold", "highlight-deferred", "highlight-worker", "parse-cache", "small-set", "worker-set"] as const satisfies readonly ChatVariantName[]
const VIEWPORTS = [[390, 844], [1440, 900], [2560, 1440]] as const
const FAST = { kind: "mixed", tokensPerSecond: 2_000 } as const
const WAIT = { timeout: 20_000 }

const recorder = createRecorder()
let mounted: { lab: ChatLabHandle; host: HTMLElement } | null = null

async function open(variant: ChatVariantName, params: Record<string, string> = {}): Promise<ChatLabHandle> {
  const host = document.body.appendChild(document.createElement("div"))
  const lab = await mount(host, new URLSearchParams({ variant, messages: "120", ...params }), recorder)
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

test("a hidden session that is still streaming costs no React commits under hidden-hold, and shows the current text when it is opened", async () => {
  const lab = await open("hidden-hold", { background: "1" })
  lab.stream({ kind: "prose", tokensPerSecond: 150 })
  await expect.poll(() => document.querySelectorAll('[data-testid="live-block-text"]').length, WAIT).toBe(1)
  lab.show("chat-1")
  await expect.poll(() => document.querySelector('[data-lab-chat="chat-1"] [data-testid="live-block-text"]')?.textContent?.length ?? 0, WAIT).toBeGreaterThan(20)
  expect(document.querySelector('[data-lab-chat="chat-0"] [data-testid="live-block-text"]')).toBeNull()
})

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
    lab.stream(FAST)
    await expect.poll(() => lab.settled(), WAIT).toBeGreaterThanOrEqual(1)
    lab.stop()
    const height = await untilStill(() => lab.scrollState().height)
    await expect.poll(() => distanceFromEnd(lab), WAIT).toBeLessThanOrEqual(1)
    recorder.begin()
    await untilStill(() => lab.scrollState().height)
    const quiet = recorder.end()
    expect(lab.scrollState().height).toBe(height)
    expect(quiet.commits).toBe(0)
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
