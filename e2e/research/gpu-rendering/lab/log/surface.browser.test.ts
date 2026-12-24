import { afterEach, expect, test } from "vite-plus/test"
import { server, userEvent } from "vite-plus/test/browser"
import { logLines, type LogLine } from "#e2e/research/gpu-rendering/core/workload.ts"
import { createHost, largestDifference, mountSurface, pictureOf, unmountAll } from "#e2e/research/gpu-rendering/lab/log/fixtures.ts"
import { plainText } from "#e2e/research/gpu-rendering/lab/log/layout.ts"
import { DARK_THEME } from "#e2e/research/gpu-rendering/lab/log/theme.ts"
import type { Backend, LogSurface } from "#e2e/research/gpu-rendering/lab/log/surface.ts"

const BACKENDS: readonly Backend[] = ["dom", "canvas2d", "offscreen", "webgl", "webgpu"]
const SEED = 7
const UNICODE: LogLine = [{ text: "\u6f22\u5b57 \u2713 \u{1f389} ti\u1ebfng Vi\u1ec7t e\u0301 \u2502 ok ", color: 3 }, { text: "https://example.test/\u00fc", color: 4, href: "https://example.test/x" }]
const LINES = logLines(2_000, SEED).map((line, index) => index === 1_003 ? UNICODE : line)
const SAME_PICTURE = 6
const SELECTION = [{ line: 1_002, offset: 30 }, { line: 1_004, offset: 12 }] as const

function runsAs(backend: Backend): Backend {
  return server.browser === "firefox" && backend === "webgpu" ? "webgl" : backend
}

function survivorRunsAs(backend: Backend): Backend {
  return server.browser === "webkit" && backend === "webgl" ? "canvas2d" : runsAs(backend)
}

function afterLoss(backend: Backend): Backend {
  return ({ webgpu: "webgl", webgl: "canvas2d", offscreen: "canvas2d", canvas2d: "dom", dom: "dom" } as const)[runsAs(backend)]
}

function visibleText(host: HTMLElement): string {
  return [...host.querySelectorAll("[role=log] > div")].map((row) => row.textContent).join("")
}

function place(surface: LogSurface) {
  return { range: surface.visibleRange(), top: surface.scrollTop, copied: surface.copyText() }
}

async function reading(backend: Backend, extra = {}) {
  const { surface, host } = await mountSurface({ backend, ...extra })
  surface.append(LINES)
  surface.scrollTo(surface.contentHeight / 2 + 5.5)
  surface.selectRange(...SELECTION)
  await surface.settled()
  return { surface, host }
}

afterEach(unmountAll)

test.each(BACKENDS)("%s shows, selects and paints the same lines as the DOM", async (backend) => {
  const reference = await reading("dom")
  const expected = { place: place(reference.surface), text: visibleText(reference.host), picture: await pictureOf(reference.host) }
  unmountAll()
  const { surface, host } = await reading(backend)
  expect(surface.backend).toBe(runsAs(backend))
  expect(place(surface)).toEqual(expected.place)
  expect(visibleText(host)).toBe(expected.text)
  expect(expected.picture.ink).toBeGreaterThan(0.02)
  expect(largestDifference(await pictureOf(host), expected.picture)).toBeLessThan(SAME_PICTURE)
})

test.each(BACKENDS)("%s paints a scrolled and reselected frame like a fresh one", async (backend) => {
  const { surface, host } = await reading(backend)
  const scrollBy = async (deltas: number[]) => {
    for (const delta of deltas) {
      surface.scrollTo(surface.scrollTop + delta)
      await surface.settled()
    }
  }
  await scrollBy([3, 40, -90, 16, 700])
  const { firstLine } = surface.visibleRange()
  const range = [{ line: firstLine + 3, offset: 4 }, { line: firstLine + 6, offset: 40 }] as const
  surface.selectRange({ line: firstLine, offset: 0 }, { line: firstLine + 5, offset: 9 })
  await surface.settled()
  surface.selectRange(...range)
  await scrollBy(Array.from({ length: 12 }, () => -5))
  const top = surface.scrollTop
  const scrolled = await pictureOf(host)
  unmountAll()
  const fresh = await mountSurface({ backend: "dom" })
  fresh.surface.append(LINES)
  fresh.surface.scrollTo(top)
  fresh.surface.selectRange(...range)
  await fresh.surface.settled()
  expect(largestDifference(scrolled, await pictureOf(fresh.host))).toBeLessThan(SAME_PICTURE)
})

test.each(BACKENDS)("%s holds the reader's line when lines arrive below it", async (backend) => {
  const { surface, host } = await reading(backend)
  const before = { place: place(surface), text: visibleText(host) }
  surface.append(logLines(50, SEED, 2_000))
  await surface.settled()
  expect({ place: place(surface), text: visibleText(host) }).toEqual(before)
})

test.each(BACKENDS)("%s follows the tail from one pixel above it, not from two", async (backend) => {
  const { surface } = await mountSurface({ backend })
  surface.append(LINES)
  const tail = () => surface.contentHeight - 400
  surface.scrollTo(tail() - 1)
  surface.append(logLines(5, SEED, 2_000))
  await surface.settled()
  expect(surface.visibleRange().lastLine).toBe(2_004)
  expect(surface.scrollTop).toBe(tail())
  surface.scrollTo(tail() - 2)
  const held = surface.scrollTop
  surface.append(logLines(5, SEED, 2_005))
  await surface.settled()
  expect(surface.scrollTop).toBe(held)
})

test.each(BACKENDS)("%s falls back on loss and keeps the place, the selection and the picture", async (backend) => {
  const { surface, host } = await reading(backend)
  const before = { place: place(surface), text: visibleText(host), picture: await pictureOf(host) }
  surface.lose()
  await expect.poll(() => surface.backend).toBe(afterLoss(backend))
  await surface.settled()
  expect({ place: place(surface), text: visibleText(host) }).toEqual({ place: before.place, text: before.text })
  expect(largestDifference(await pictureOf(host), before.picture)).toBeLessThan(SAME_PICTURE)
})

test("a surface that keeps losing its back end ends on the DOM", async () => {
  const { surface } = await reading("webgpu")
  const before = place(surface)
  const seen = [surface.backend]
  while (surface.backend !== "dom") {
    const current = surface.backend
    surface.lose()
    await expect.poll(() => surface.backend).not.toBe(current)
    await surface.settled()
    seen.push(surface.backend)
  }
  expect(seen).toEqual(server.browser === "firefox" ? ["webgl", "canvas2d", "dom"] : ["webgpu", "webgl", "canvas2d", "dom"])
  expect(place(surface)).toEqual(before)
})

test.each(BACKENDS)("%s leaves nothing behind 20 times over, and only WebKit evicts a live WebGL surface", async (backend) => {
  const survivor = await reading(backend)
  const host = createHost(300, 200)
  for (let round = 0; round < 20; round += 1) {
    const { surface } = await mountSurface({ backend }, host)
    surface.append(LINES.slice(0, 20))
    await surface.settled()
    expect(surface.backend).toBe(runsAs(backend))
    surface.dispose()
    expect(host.childElementCount).toBe(0)
  }
  survivor.surface.scrollTo(0)
  await survivor.surface.settled()
  expect(survivor.surface.backend).toBe(survivorRunsAs(backend))
  host.remove()
  expect((await pictureOf(survivor.host)).ink).toBeGreaterThan(0.02)
})

test.each(BACKENDS)("%s offers every visible line and link to the keyboard and to assistive technology", async (backend) => {
  const opened: string[] = []
  const { surface, host } = await mountSurface({ backend, onLink: (href) => opened.push(href) })
  surface.append(LINES)
  surface.scrollTo(0)
  await surface.settled()
  const { firstLine, lastLine } = surface.visibleRange()
  const text = visibleText(host)
  const lines = LINES.slice(firstLine, lastLine).map(plainText).join("")
  expect(text.slice(0, lines.length)).toBe(lines)
  const link = host.querySelector("a")
  expect(link?.href).toBe("https://example.test/run/0")
  await userEvent.click(host, { position: { x: 700, y: 100 } })
  await userEvent.keyboard(server.browser === "webkit" ? "{Alt>}{Tab}{/Alt}" : "{Tab}")
  expect(document.activeElement).toBe(link)
  await userEvent.keyboard("{Enter}")
  expect(opened).toEqual(["https://example.test/run/0"])
  surface.scrollTo(4_000)
  await surface.settled()
  await userEvent.keyboard("{Home}")
  await surface.settled()
  expect(surface.scrollTop).toBe(0)
})

test.each(BACKENDS)("%s keeps the first visible line on a 390x844 screen at twice the density", async (backend) => {
  let density = 1
  const { surface, host } = await reading(backend, { pixelRatio: () => density })
  const { firstLine } = surface.visibleRange()
  density = 2
  host.style.width = "390px"
  host.style.height = "844px"
  surface.resize()
  await surface.settled()
  expect(surface.visibleRange().firstLine).toBe(firstLine)
  const { copied } = place(surface)
  const canvas = host.querySelector("canvas")
  if (runsAs(backend) !== "dom") expect(canvas?.getBoundingClientRect()).toMatchObject({ width: 390, height: 844 })
  const picture = await pictureOf(host)
  unmountAll()
  const reference = await reading("dom", { pixelRatio: () => density })
  reference.host.style.width = "390px"
  reference.host.style.height = "844px"
  reference.surface.resize()
  await reference.surface.settled()
  expect(copied).toBe(place(reference.surface).copied)
  reference.surface.scrollTo(0)
  expect(picture.ink).toBeGreaterThan(0.02)
})

test.each(BACKENDS)("%s selects across lines with a drag, copies them and clears on a click", async (backend) => {
  const { surface, host } = await mountSurface({ backend })
  surface.append(LINES)
  surface.scrollTo(0)
  await surface.settled()
  await userEvent.dragAndDrop(host, host, { sourcePosition: { x: 200, y: 8 }, targetPosition: { x: 80, y: 60 } })
  const selected = surface.copyText()
  expect(selected).toContain("\n")
  expect(LINES.map(plainText).join("\n")).toContain(selected)
  const copied = new Promise<string | undefined>((resolve) => {
    document.addEventListener("copy", (event) => resolve(event.clipboardData?.getData("text/plain")), { once: true })
  })
  await userEvent.keyboard("{ControlOrMeta>}c{/ControlOrMeta}")
  expect(await copied).toBe(selected)
  await userEvent.click(host, { position: { x: 300, y: 100 } })
  expect(surface.copyText()).toBe("")
})

test("keys and the wheel scroll the log", async () => {
  const { surface, host } = await mountSurface({ backend: "dom" })
  surface.append(LINES)
  await userEvent.click(host, { position: { x: 300, y: 100 } })
  const tail = surface.scrollTop
  await userEvent.keyboard("{ArrowUp}{ArrowUp}{ArrowDown}")
  const line = tail - surface.scrollTop
  expect(line).toBeGreaterThan(10)
  await userEvent.keyboard("{PageUp}")
  expect(surface.scrollTop).toBeCloseTo(tail - 400, 3)
  await userEvent.keyboard("{End}")
  expect(surface.scrollTop).toBe(tail)
  host.firstElementChild?.dispatchEvent(new WheelEvent("wheel", { deltaY: -120, bubbles: true, cancelable: true }))
  expect(surface.scrollTop).toBe(tail - 120)
})

test("a click on a link opens it", async () => {
  const opened: string[] = []
  const line: LogLine = [{ text: "see ", color: 7 }, { text: "https://example.test/a", color: 4, href: "https://example.test/a" }]
  const { surface, host } = await mountSurface({ backend: "canvas2d", mirror: false, onLink: (href) => opened.push(href) })
  surface.append([line])
  await userEvent.click(host, { position: { x: 60, y: 8 } })
  await userEvent.click(host, { position: { x: 10, y: 8 } })
  expect(opened).toEqual(["https://example.test/a"])
})

test("typed and composed text reaches the input once, with the field at the cursor", async () => {
  const typed: string[] = []
  const { surface, host } = await mountSurface({ backend: "canvas2d", onInput: (text) => typed.push(text) })
  surface.append([[{ text: "$ echo", color: 7 }]])
  await surface.settled()
  const field = host.querySelector("textarea")
  if (!field) throw new Error("no input field")
  expect(field.getBoundingClientRect()).toMatchObject({ x: 48, y: 0 })
  await userEvent.click(host)
  await userEvent.keyboard("ls")
  field.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }))
  field.value = "ti\u1ebfng"
  field.dispatchEvent(new InputEvent("input", { bubbles: true, isComposing: true }))
  expect(typed).toEqual(["l", "s"])
  field.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "ti\u1ebfng" }))
  expect(typed).toEqual(["l", "s", "ti\u1ebfng"])
})

test("composing after a line that fills the row happens at the start of the next one, with room to see it", async () => {
  const { surface, host } = await mountSurface({ backend: "canvas2d", onInput: () => {} })
  const field = host.querySelector("textarea")
  if (!field) throw new Error("no input field")
  surface.append([[{ text: "$", color: 7 }]])
  await surface.settled()
  const cell = field.getBoundingClientRect().x
  surface.append([[{ text: "x".repeat(Math.floor(host.clientWidth / cell)), color: 7 }]])
  await surface.settled()
  const box = field.getBoundingClientRect()
  expect(box.x).toBe(0)
  expect(box.width).toBeGreaterThanOrEqual(cell)
  expect(box.y).toBeGreaterThan(cell)
})

test("a back end that throws while painting is replaced, and the lines are still shown", async () => {
  let fails = false
  const theme = { ...DARK_THEME, get background() {
    if (!fails) return DARK_THEME.background
    fails = false
    throw new Error("the canvas gave up")
  } }
  const { surface, host } = await mountSurface({ backend: "canvas2d", mirror: false, theme })
  fails = true
  surface.append(logLines(5, SEED))
  await surface.settled()
  expect(surface.backend).toBe("dom")
  expect(visibleText(host)).toContain(plainText(logLines(5, SEED)[4] ?? []))
})

test("the surface follows its host's size by itself", async () => {
  const { surface, host } = await mountSurface({ backend: "dom" })
  surface.append(LINES)
  await surface.settled()
  const before = surface.contentHeight
  host.style.width = "390px"
  await expect.poll(() => surface.contentHeight).toBeGreaterThan(before)
  expect(surface.visibleRange().lastLine).toBe(1_999)
})
