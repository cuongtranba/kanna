import { test, expect, type Page } from "@playwright/test"
import { appendFile, mkdir } from "node:fs/promises"
import { join } from "node:path"
import { PNG } from "pngjs"
import { bootKanna, type KannaBoot } from "../boot"
import { fixtureAgentProgressTicks, STREAM_MARK, writeFixtureScenarios } from "../fixture-agent"
import { seedWorkspace } from "../workspace-fixture"
import { wsCommand } from "../ws-command"
import { seedVariableSession } from "./seed"
import { chromeAbove, firstFullyVisible, geometry, grow, holdHistory, openReadingPosition, scrollToY, settle, SETTLE_FRAME_LIMIT, shrink, topOf, transcript, VIEWPORTS, watchWrites, writes, type Geometry, type RowBox } from "./transcript-probe"

const VARIANT = process.env.R14ZL_VARIANT ?? "unknown"
const OUT = process.env.R14ZL_OUT ?? "/tmp/r14zl/anchor"
const READ = "5e5510aa-0000-4000-8000-00000000c001"
const STREAM = "5e5510aa-0000-4000-8000-00000000c002"
const SHORT = "5e5510aa-0000-4000-8000-00000000c003"
const READ_TITLE = "Question 1 about the reading rail"
const STREAM_TITLE = "Question 1 about the streaming rail"
const TURNS = 700
const SHORT_TURNS = 24
const LATE = 37.25

let boot: KannaBoot | undefined
const chatIds = new Map<string, string>()

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({
    seed: async (home) => {
      await seedWorkspace(home, 0)
      await seedVariableSession(home, READ, TURNS, READ_TITLE)
      await seedVariableSession(home, STREAM, TURNS, STREAM_TITLE)
      await seedVariableSession(home, SHORT, SHORT_TURNS, "Question 1 about the short rail")
    },
    agent: "fixture",
  })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: [READ, STREAM, SHORT] }))
  const results: Array<{ chatId?: string }> = imported.result?.results ?? []
  for (const [index, key] of ["read", "stream", "short"].entries()) {
    const chatId = results[index]?.chatId
    if (chatId) chatIds.set(key, chatId)
  }
  await page.close()
  if (chatIds.size < 3) throw new Error(`import failed: ${JSON.stringify(imported)}`)
  await mkdir(OUT, { recursive: true })
})

test.afterAll(async () => {
  await boot?.stop()
})

async function record(name: string, data: object) {
  await appendFile(join(OUT, `${VARIANT}.jsonl`), JSON.stringify({ variant: VARIANT, name, ...data }) + "\n")
}

async function open(page: Page, key: string, viewport: { width: number, height: number }) {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize(viewport)
  await page.goto(`${boot.baseUrl}/chat/${chatIds.get(key)}`)
  const scroller = transcript(page)
  await expect(scroller.locator("[data-transcript-row-id]").first()).toBeVisible()
  await settle(scroller)
  return scroller
}

async function openSessionFromSidebar(page: Page, title: string) {
  const opener = page.getByRole("button", { name: "Open sidebar" }).filter({ visible: true })
  const drawer = page.locator("aside[data-sidebar='open']")
  const inDrawer = (await opener.count()) > 0
  if (inDrawer) {
    await opener.first().click()
    await expect.poll(async () => (await drawer.count()) === 1 && (await drawer.evaluate((el) => el.getBoundingClientRect().x)) === 0).toBe(true)
  }
  await page.getByRole("button", { name: new RegExp(`^${title}`) }).filter({ visible: true }).first().click()
  if (inDrawer && !(await opener.first().isVisible())) {
    await page.getByRole("button", { name: /^(Close|Collapse) sidebar$/ }).filter({ visible: true }).first().click()
    await expect(opener.first()).toBeVisible()
  }
}

function cutByTop(g: Geometry): RowBox {
  const row = g.rows.find((candidate) => candidate.top < g.viewTop && candidate.bottom > g.viewTop) ?? g.rows.filter((candidate) => candidate.bottom <= g.viewTop).at(-1)
  if (!row) throw new Error("no row at or above the top edge")
  return row
}

async function selectionBox(page: Page) {
  return await page.evaluate(() => {
    const selection = window.getSelection()
    if (!selection || selection.rangeCount === 0) return { text: "", top: null }
    return { text: selection.toString(), top: selection.getRangeAt(0).getBoundingClientRect().top }
  })
}

async function align(scroller: ReturnType<typeof transcript>, id: string, offset: number) {
  const g = await geometry(scroller)
  const row = g.rows.find((candidate) => candidate.id === id)
  if (!row) throw new Error("row to align is not mounted")
  await scrollToY(scroller, g.scrollTop + row.top - g.viewTop - offset)
  await settle(scroller)
}

async function metrics(page: Page, browserName: string) {
  if (browserName !== "chromium") return null
  const session = await page.context().newCDPSession(page)
  await session.send("Performance.enable")
  const read = async () => Object.fromEntries((await session.send("Performance.getMetrics")).metrics.filter((metric) => ["LayoutCount", "RecalcStyleCount", "ScriptDuration", "TaskDuration", "JSHeapUsedSize"].includes(metric.name)).map((metric) => [metric.name, metric.value]))
  return { read }
}

function delta(before: Record<string, number> | null, after: Record<string, number> | null) {
  if (!before || !after) return null
  return Object.fromEntries(Object.keys(after).map((key) => [key, after[key] - (before[key] ?? 0)]))
}

async function remountReadingRow(page: Page, scroller: ReturnType<typeof transcript>, hold: { held: string[] }) {
  const g = await geometry(scroller)
  const reading = firstFullyVisible(g)
  const row = scroller.locator(`[data-transcript-row-id="${reading.id}"]`)
  const text = await row.innerText()
  await row.evaluate((el) => { Reflect.set(el, "__r14zlOriginal", true) })
  const original = await row.elementHandle()
  if (!original) throw new Error("reading row has no handle")
  const fromEnd = g.max - g.scrollTop
  const contentHeight = () => scroller.evaluate((el) => el.firstElementChild?.getBoundingClientRect().height ?? null)
  const heightBefore = await contentHeight()
  await expect.poll(async () => {
    await scrollToY(scroller, 0)
    return hold.held.length
  }).toBeGreaterThan(0)
  await settle(scroller)
  const unmounted = {
    mounted: await row.count(),
    oldNode: await original.evaluate((el, id) => !el.isConnected ? "detached" : el.getAttribute("data-transcript-row-id") === id ? "still-hosts-row" : "recycled", reading.id),
  }
  await scroller.evaluate((el, distance) => { el.scrollTop = el.scrollHeight - el.clientHeight - distance }, fromEnd)
  await settle(scroller)
  const back = await geometry(scroller)
  const mounted = await row.count()
  const remounted = {
    mounted,
    freshNode: mounted === 1 ? await row.evaluate((el) => Reflect.get(el, "__r14zlOriginal") !== true) : null,
    text: mounted === 1 ? await row.innerText() : null,
    top: topOf(back, reading.id),
    fromEnd: back.max - back.scrollTop,
    scrollTop: back.scrollTop,
    rawScrollTopShift: back.scrollTop - g.scrollTop,
    contentHeightBefore: heightBefore,
    contentHeightAfter: await contentHeight(),
    scrollHeightBefore: g.max,
    scrollHeightAfter: back.max,
  }
  return { reading, text, savedScrollTop: g.scrollTop, fromEnd, unmounted, remounted }
}

for (const viewport of VIEWPORTS) {

  test(`identity ${viewport.width}: the row being read keeps its logical id, text and exact place through a real unmount and remount, and anchors a late growth above after it`, async ({ page }) => {
    const hold = await holdHistory(page)
    const scroller = await open(page, "read", viewport)
    await openReadingPosition(page, scroller, 1600)
    const trip = await remountReadingRow(page, scroller, hold)
    const g = await geometry(scroller)
    await grow(scroller, cutByTop(g).id, LATE)
    const frames = await settle(scroller)
    const after = await geometry(scroller)
    await record(`identity-remount-${viewport.width}`, { ...trip, lateFrames: frames, lateAfter: topOf(after, trip.reading.id) })
    expect(trip.unmounted.mounted).toBe(0)
    expect(trip.unmounted.oldNode).not.toBe("still-hosts-row")
    expect(trip.remounted.mounted).toBe(1)
    expect(trip.remounted.freshNode).toBe(true)
    expect(trip.remounted.text).toBe(trip.text)
    expect(firstFullyVisible(g).id).toBe(trip.reading.id)
    expect(frames).toBeLessThanOrEqual(SETTLE_FRAME_LIMIT)
    expect(topOf(after, trip.reading.id)).toBe(trip.remounted.top)
  })

  test(`identity ${viewport.width}: when the remounted row being read is deleted, the anchor falls back to the row after it, which stays exactly in place`, async ({ page }) => {
    if (!boot) throw new Error("boot failed")
    const hold = await holdHistory(page)
    const scroller = await open(page, "read", viewport)
    await openReadingPosition(page, scroller, 1600)
    const positioned = await geometry(scroller)
    const answer = positioned.rows.find((row) => /-a\d+-text-0$/.test(row.id) && row.top > positioned.viewTop + 40)
    if (!answer) throw new Error("no answer row in view")
    await align(scroller, answer.id, 10)
    const trip = await remountReadingRow(page, scroller, hold)
    expect(trip.reading.id).toBe(answer.id)
    expect(trip.remounted.freshNode).toBe(true)
    expect(trip.remounted.text).toBe(trip.text)
    const g = await geometry(scroller)
    expect(firstFullyVisible(g).id).toBe(trip.reading.id)
    const next = g.rows[g.rows.findIndex((row) => row.id === trip.reading.id) + 1]
    const prompt = `retract the remounted row at ${viewport.width}`
    await writeFixtureScenarios(boot.kannaHome, { [prompt]: { retract: [trip.reading.id.replace(/-a(\d+)-text-\d+$/, "-m$1")], reply: `Fixture retracted remounted at ${viewport.width}` } })
    await wsCommand(page, "send", { type: "chat.send", chatId: chatIds.get("read"), content: prompt, provider: "claude" })
    await expect(scroller.locator(`[data-transcript-row-id="${trip.reading.id}"]`)).toHaveCount(0)
    const frames = await settle(scroller)
    const after = await geometry(scroller)
    await record(`identity-delete-${viewport.width}`, { ...trip, next: next?.id ?? null, nextBefore: next?.top ?? null, nextAfter: next ? topOf(after, next.id) : null, frames })
    expect(next).toBeDefined()
    expect(frames).toBeLessThanOrEqual(SETTLE_FRAME_LIMIT)
    expect(topOf(after, next.id)).toBe(next.top)
  })
  test(`residual ${viewport.width}: shrinking the row cut by the top edge past the start leaves the transcript flush with its start, no gap and nothing out of reach`, async ({ page }) => {
    const scroller = await open(page, "short", viewport)
    await scrollToY(scroller, 0)
    await settle(scroller)
    const start = await geometry(scroller)
    const first = start.rows[0]
    expect(start.offset).toBe(0)
    await grow(scroller, first.id, 600.25)
    await settle(scroller)
    await align(scroller, first.id, -20)
    const cut = await geometry(scroller)
    expect(topOf(cut, first.id)).toBeLessThan(cut.viewTop)
    const shrunk = await shrink(scroller, first.id)
    const frames = await settle(scroller)
    const after = await geometry(scroller)
    await record(`residual-top-${viewport.width}`, { cutScrollTop: cut.scrollTop, shrunk, frames, scrollTop: after.scrollTop, offset: after.offset, firstTopStart: first.top, firstTopAfter: topOf(after, first.id) })
    expect(shrunk).toBeGreaterThan(cut.scrollTop)
    expect(frames).toBeLessThanOrEqual(SETTLE_FRAME_LIMIT)
    expect(after.scrollTop).toBe(0)
    expect(after.offset).toBe(0)
    expect(topOf(after, first.id)).toBe(first.top)
  })

  test(`residual ${viewport.width}: after a sub-pixel correction, following the end and then leaving it leaves no offset on the content`, async ({ page }) => {
    const scroller = await open(page, "read", viewport)
    await openReadingPosition(page, scroller, 1600)
    const before = await geometry(scroller)
    await grow(scroller, cutByTop(before).id, LATE)
    await settle(scroller)
    const corrected = await geometry(scroller)
    expect(Math.abs(corrected.offset)).toBeLessThan(1)
    await scrollToY(scroller, "end")
    await settle(scroller)
    const end = await geometry(scroller)
    const box = await scroller.boundingBox()
    if (!box) throw new Error("no scroller box")
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.wheel(0, -300)
    await settle(scroller)
    const left = await geometry(scroller)
    await record(`residual-follow-${viewport.width}`, { correctedOffset: corrected.offset, endOffset: end.offset, endDistance: end.max - end.scrollTop, leftOffset: left.offset, leftDistance: left.max - left.scrollTop })
    expect(end.offset).toBe(0)
    expect(end.max - end.scrollTop).toBeLessThanOrEqual(1)
    expect(left.offset).toBe(0)
  })

  test(`residual ${viewport.width}: a wheel scroll after a sub-pixel correction drops the offset instead of carrying it`, async ({ page }) => {
    const scroller = await open(page, "read", viewport)
    await openReadingPosition(page, scroller, 1600)
    await grow(scroller, cutByTop(await geometry(scroller)).id, LATE)
    await settle(scroller)
    const corrected = await geometry(scroller)
    const box = await scroller.boundingBox()
    if (!box) throw new Error("no scroller box")
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.wheel(0, 120)
    await settle(scroller)
    const wheeled = await geometry(scroller)
    await record(`residual-wheel-${viewport.width}`, { correctedOffset: corrected.offset, wheeledOffset: wheeled.offset, scrolled: wheeled.scrollTop - corrected.scrollTop })
    expect(wheeled.scrollTop).toBeGreaterThan(corrected.scrollTop)
    expect(wheeled.offset).toBe(0)
  })

  test(`user ${viewport.width}: small wheel steps scroll only forward, the list never pulls back against the reader`, async ({ page }) => {
    const scroller = await open(page, "read", viewport)
    await openReadingPosition(page, scroller, 1600)
    await scroller.evaluate((el) => {
      const seen: number[] = [el.scrollTop]
      Reflect.set(window, "__r14zlTops", seen)
      el.addEventListener("scroll", () => seen.push(el.scrollTop), { passive: true })
    })
    const box = await scroller.boundingBox()
    if (!box) throw new Error("no scroller box")
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    for (let step = 0; step < 10; step += 1) await page.mouse.wheel(0, 3)
    await settle(scroller)
    const tops = await page.evaluate(() => {
      const seen = Reflect.get(window, "__r14zlTops")
      return Array.isArray(seen) ? seen.map(Number) : []
    })
    const backward = tops.slice(1).filter((top, index) => top < tops[index])
    const after = await geometry(scroller)
    await record(`user-wheel-${viewport.width}`, { tops, offset: after.offset })
    expect(tops.at(-1) ?? 0).toBeGreaterThan(tops[0] ?? 0)
    expect(backward).toEqual([])
    expect(after.offset).toBe(0)
  })

  test(`anchor ${viewport.width}: with text selected below the first visible row, that row growing late leaves the selected text exactly in place`, async ({ page }) => {
    const scroller = await open(page, "read", viewport)
    await openReadingPosition(page, scroller, 1600)
    await align(scroller, firstFullyVisible(await geometry(scroller)).id, 10)
    const g = await geometry(scroller)
    const reference = firstFullyVisible(g)
    const selected = g.rows.find((row) => row.top >= reference.bottom && row.bottom <= g.viewBottom)
    if (!selected) throw new Error("no row fully visible below the first row")
    await page.evaluate(() => {
      Reflect.set(window, "__r14zlSelections", 0)
      document.addEventListener("selectionchange", () => Reflect.set(window, "__r14zlSelections", Number(Reflect.get(window, "__r14zlSelections")) + 1))
    })
    await scroller.locator(`[data-transcript-row-id="${selected.id}"]`).getByText(/Question|Answer/).first().click({ clickCount: 3 })
    await expect.poll(() => page.evaluate(() => Number(Reflect.get(window, "__r14zlSelections")))).toBeGreaterThan(0)
    await settle(scroller)
    const before = await selectionBox(page)
    expect(before.text.length).toBeGreaterThan(0)
    await grow(scroller, reference.id, LATE)
    const frames = await settle(scroller)
    const after = await selectionBox(page)
    await record(`anchor-selection-${viewport.width}`, { reference: reference.id, selected: selected.id, before: before.top, after: after.top, frames, drift: before.top === null || after.top === null ? null : after.top - before.top })
    expect(after.text).toBe(before.text)
    expect(after.top).toBe(before.top)
  })

  test(`anchor ${viewport.width}: when the row being read is retracted, the row after it stays exactly where it was`, async ({ page }) => {
    if (!boot) throw new Error("boot failed")
    const scroller = await open(page, "read", viewport)
    await openReadingPosition(page, scroller, 1600)
    const positioned = await geometry(scroller)
    const answer = positioned.rows.find((row) => /-a\d+-text-0$/.test(row.id) && row.top > positioned.viewTop + 40)
    if (!answer) throw new Error("no answer row in view")
    await align(scroller, answer.id, 10)
    const g = await geometry(scroller)
    const reading = firstFullyVisible(g)
    expect(reading.id).toBe(answer.id)
    const next = g.rows[g.rows.findIndex((row) => row.id === reading.id) + 1]
    const prompt = `retract the row being read at ${viewport.width}`
    await writeFixtureScenarios(boot.kannaHome, { [prompt]: { retract: [reading.id.replace(/-a(\d+)-text-\d+$/, "-m$1")], reply: `Fixture retracted at ${viewport.width}` } })
    await wsCommand(page, "send", { type: "chat.send", chatId: chatIds.get("read"), content: prompt, provider: "claude" })
    await expect(scroller.locator(`[data-transcript-row-id="${reading.id}"]`)).toHaveCount(0)
    const frames = await settle(scroller)
    const after = await geometry(scroller)
    await record(`anchor-retract-reading-${viewport.width}`, { reading: reading.id, next: next.id, before: next.top, after: topOf(after, next.id), frames, distance: after.max - after.scrollTop })
    expect(frames).toBeLessThanOrEqual(SETTLE_FRAME_LIMIT)
    expect(topOf(after, next.id)).toBe(next.top)
  })

  test(`anchor ${viewport.width}: a row retracted above the viewport leaves the row being read exactly in place`, async ({ page }) => {
    if (!boot) throw new Error("boot failed")
    const scroller = await open(page, "read", viewport)
    await openReadingPosition(page, scroller, 1600)
    const g = await geometry(scroller)
    const reading = firstFullyVisible(g)
    const above = g.rows.filter((row) => row.bottom <= g.viewTop && /-a\d+-text-0$/.test(row.id)).at(-1)
    test.skip(above === undefined, "no answer row is mounted wholly above the viewport")
    const gone = above?.id ?? ""
    const prompt = `retract a row above at ${viewport.width}`
    await writeFixtureScenarios(boot.kannaHome, { [prompt]: { retract: [gone.replace(/-a(\d+)-text-\d+$/, "-m$1")], reply: `Fixture retracted above at ${viewport.width}` } })
    await wsCommand(page, "send", { type: "chat.send", chatId: chatIds.get("read"), content: prompt, provider: "claude" })
    await expect(scroller.locator(`[data-transcript-row-id="${gone}"]`)).toHaveCount(0)
    const frames = await settle(scroller)
    const after = await geometry(scroller)
    await record(`anchor-retract-above-${viewport.width}`, { reading: reading.id, gone, before: reading.top, after: topOf(after, reading.id), frames })
    expect(frames).toBeLessThanOrEqual(SETTLE_FRAME_LIMIT)
    expect(topOf(after, reading.id)).toBe(reading.top)
  })

  test(`anchor ${viewport.width}: after the rows being read are unmounted and mounted again, a late growth above still leaves the row being read in place`, async ({ page }) => {
    const scroller = await open(page, "read", viewport)
    await openReadingPosition(page, scroller, 1600)
    const start = firstFullyVisible(await geometry(scroller))
    await scroller.evaluate((el, id) => { const row = el.querySelector(`[data-transcript-row-id="${CSS.escape(id)}"]`); if (row) Reflect.set(row, "__r14zlSeen", true) }, start.id)
    const box = await scroller.boundingBox()
    if (!box) throw new Error("no scroller box")
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    const saved = (await geometry(scroller)).scrollTop
    await page.mouse.wheel(0, -6000)
    await settle(scroller)
    await page.mouse.wheel(0, 6000)
    await settle(scroller)
    await scrollToY(scroller, saved)
    await settle(scroller)
    const remounted = await scroller.evaluate((el, id) => { const row = el.querySelector(`[data-transcript-row-id="${CSS.escape(id)}"]`); return row ? Reflect.get(row, "__r14zlSeen") !== true : null }, start.id)
    const g = await geometry(scroller)
    const reading = firstFullyVisible(g)
    await grow(scroller, cutByTop(g).id, LATE)
    const frames = await settle(scroller)
    const after = await geometry(scroller)
    await record(`anchor-remount-${viewport.width}`, { remounted, reading: reading.id, before: reading.top, after: topOf(after, reading.id), frames })
    expect(topOf(after, reading.id)).toBe(reading.top)
  })

  test(`settle ${viewport.width}: a late growth settles within the frame bound with at most one write to the content offset`, async ({ page, browserName }) => {
    const scroller = await open(page, "read", viewport)
    await openReadingPosition(page, scroller, 1600)
    const g = await geometry(scroller)
    const reading = firstFullyVisible(g)
    await watchWrites(scroller)
    const cdp = await metrics(page, browserName)
    const metricsBefore = cdp ? await cdp.read() : null
    await grow(scroller, cutByTop(g).id, LATE)
    const frames = await settle(scroller)
    const metricsAfter = cdp ? await cdp.read() : null
    const counts = await writes(page)
    const after = await geometry(scroller)
    await record(`settle-late-${viewport.width}`, { frames, counts, cdp: delta(metricsBefore, metricsAfter), drift: (topOf(after, reading.id) ?? Number.NaN) - reading.top })
    expect(frames).toBeLessThanOrEqual(SETTLE_FRAME_LIMIT)
    expect(counts.contentStyle).toBeLessThanOrEqual(1)
    expect(topOf(after, reading.id)).toBe(reading.top)
  })

  test(`raster ${viewport.width}: an idle prepend keeps the layout exact; raster shift is measured separately`, async ({ page }) => {
    const hold = await holdHistory(page)
    const scroller = await open(page, "read", viewport)
    await expect.poll(async () => {
      await scrollToY(scroller, 0)
      return hold.held.length
    }).toBeGreaterThan(0)
    await settle(scroller)
    const g = await geometry(scroller)
    const reading = g.rows.find((row) => row.top >= g.viewTop + 80 && row.bottom <= g.viewBottom && /-a\d+-text-\d+$/.test(row.id))
    if (!reading) throw new Error("no answer row in view")
    const box = await scroller.boundingBox()
    if (!box) throw new Error("no scroller box")
    const clip = { x: box.x, y: Math.max(box.y, reading.top - 8), width: box.width, height: 96 }
    const shotBefore = await page.screenshot({ clip })
    hold.release()
    await expect.poll(async () => (await geometry(scroller)).max).toBeGreaterThan(g.max)
    const frames = await settle(scroller)
    const after = await geometry(scroller)
    const shotAfter = await page.screenshot({ clip })
    const raster = rasterShift(shotBefore, shotAfter)
    await record(`raster-prepend-${viewport.width}`, { layoutDrift: (topOf(after, reading.id) ?? Number.NaN) - reading.top, frames, dpr: await page.evaluate(() => window.devicePixelRatio), ...raster })
    expect(topOf(after, reading.id)).toBe(reading.top)
  })
}

function rasterShift(before: Buffer, after: Buffer) {
  const a = PNG.sync.read(before)
  const b = PNG.sync.read(after)
  const width = Math.min(a.width, b.width)
  const height = Math.min(a.height, b.height)
  const differing = (shift: number) => {
    let count = 0
    for (let y = 8; y < height - 8; y += 1) for (let x = 0; x < width; x += 1) {
      const i = (y * a.width + x) * 4
      const j = ((y + shift) * b.width + x) * 4
      if (a.data[i] !== b.data[j] || a.data[i + 1] !== b.data[j + 1] || a.data[i + 2] !== b.data[j + 2]) count += 1
    }
    return count
  }
  const scores = [-3, -2, -1, 0, 1, 2, 3].map((shift) => ({ shift, differing: differing(shift) }))
  const best = scores.reduce((low, score) => (score.differing < low.differing ? score : low))
  return { rasterIdentical: scores.find((score) => score.shift === 0)?.differing === 0, rasterDifferingAtZero: scores.find((score) => score.shift === 0)?.differing ?? null, rasterBestShiftDevicePx: best.shift, rasterDifferingAtBest: best.differing }
}

test("split 1440: older history landing in the left pane keeps its row exactly while the right pane keeps following its stream", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  const hold = await holdHistory(page)
  await open(page, "read", { width: 1440, height: 900 })
  await page.getByRole("region", { name: "Recent sessions" }).getByRole("button", { name: new RegExp(`^${STREAM_TITLE}`) }).click()
  await page.getByRole("button", { name: "Split right" }).click()
  const panes = page.locator("[data-pane-id]")
  await expect(panes).toHaveCount(2)
  const paneOf = (title: string) => panes.filter({ has: page.locator('[role="tab"][aria-selected="true"]').filter({ hasText: title }) })
  const left = paneOf(READ_TITLE).locator("[data-transcript-scroller]")
  const right = paneOf(STREAM_TITLE).locator("[data-transcript-scroller]")
  await paneOf(STREAM_TITLE).getByRole("textbox", { name: "Chat input" }).click()
  await page.keyboard.insertText(`${STREAM_MARK} keep streaming in the right pane`)
  await page.keyboard.press("Enter")
  await expect.poll(() => fixtureAgentProgressTicks(boot?.kannaHome ?? "")).toBeGreaterThanOrEqual(1)
  await expect.poll(async () => {
    await scrollToY(left, 0)
    return hold.held.length
  }).toBeGreaterThan(0)
  await settle(left)
  const g = await geometry(left)
  const reading = firstFullyVisible(g, 80)
  hold.release()
  await expect.poll(async () => (await geometry(left)).max).toBeGreaterThan(g.max)
  await settle(left)
  const after = await geometry(left)
  const ticks = await fixtureAgentProgressTicks(boot.kannaHome)
  await expect.poll(() => fixtureAgentProgressTicks(boot?.kannaHome ?? "")).toBeGreaterThanOrEqual(ticks + 2)
  await settle(right)
  const streaming = await geometry(right)
  await record("split-1440", { before: reading.top, after: topOf(after, reading.id), rightDistance: streaming.max - streaming.scrollTop, rightOffset: streaming.offset, leftOffsetAbs: Math.abs(after.offset) })
  expect(topOf(after, reading.id)).toBe(reading.top)
  expect(streaming.max - streaming.scrollTop).toBeLessThanOrEqual(4)
  expect(streaming.offset).toBe(0)
  await paneOf(STREAM_TITLE).getByRole("button", { name: "Stop" }).click()
})

for (const viewport of [VIEWPORTS[0], VIEWPORTS[2]]) {
  test(`stream ${viewport.width}: reading history through a long stream makes no writes to the scroll position or the content offset and keeps the row exactly`, async ({ page, browserName }) => {
    if (!boot) throw new Error("boot failed")
    const home = boot.kannaHome
    const scroller = await open(page, "stream", viewport)
    await page.getByRole("textbox", { name: "Chat input" }).click()
    await page.keyboard.insertText(`${STREAM_MARK} a long stream at ${viewport.width}`)
    await page.keyboard.press("Enter")
    await expect.poll(() => fixtureAgentProgressTicks(home)).toBeGreaterThanOrEqual(1)
    await openReadingPosition(page, scroller, 1600)
    const g = await geometry(scroller)
    const reading = firstFullyVisible(g)
    await watchWrites(scroller)
    const cdp = await metrics(page, browserName)
    const metricsBefore = cdp ? await cdp.read() : null
    const ticks = await fixtureAgentProgressTicks(home)
    await expect.poll(() => fixtureAgentProgressTicks(home), { timeout: 30_000 }).toBeGreaterThanOrEqual(ticks + 40)
    const frames = await settle(scroller)
    const metricsAfter = cdp ? await cdp.read() : null
    const counts = await writes(page)
    const after = await geometry(scroller)
    await record(`stream-long-${viewport.width}`, { ticks: 40, frames, counts, cdp: delta(metricsBefore, metricsAfter), drift: (topOf(after, reading.id) ?? Number.NaN) - reading.top, distance: after.max - after.scrollTop })
    expect(frames).toBeLessThanOrEqual(SETTLE_FRAME_LIMIT)
    expect(counts).toEqual({ contentStyle: 0, scrolls: 0 })
    expect(topOf(after, reading.id)).toBe(reading.top)
    await page.getByRole("button", { name: "Stop" }).click()
    await expect(page.getByRole("button", { name: "Stop" })).toHaveCount(0)
  })
}

const SAME_LAYOUT_WIDTH: Record<number, number> = { 390: 430, 768: 790, 1440: 1100 }

async function resizeRoundTrip(page: Page, scroller: ReturnType<typeof transcript>, viewport: { width: number, height: number }, other: { width: number, height: number }) {
  await openReadingPosition(page, scroller, 1600)
  const before = await geometry(scroller)
  const reading = firstFullyVisible(before)
  const handle = await scroller.elementHandle()
  await page.setViewportSize(other)
  const narrowFrames = await settle(transcript(page))
  const narrow = await geometry(transcript(page))
  const sameScrollerNarrow = handle ? await handle.evaluate((el) => el.isConnected) : false
  await page.setViewportSize(viewport)
  const backFrames = await settle(transcript(page))
  const back = await geometry(transcript(page))
  const sameScrollerBack = handle ? await handle.evaluate((el) => el.isConnected) : false
  const narrowTop = topOf(narrow, reading.id)
  return { before, reading, narrow, back, narrowFrames, backFrames, narrowTop, sameScrollerNarrow, sameScrollerBack }
}

for (const viewport of VIEWPORTS) {
  test(`resize ${viewport.width}: narrowing the window within the same layout and widening it back keeps the row being read at its exact place in the transcript view`, async ({ page }) => {
    const scroller = await open(page, "read", viewport)
    const other = { width: SAME_LAYOUT_WIDTH[viewport.width], height: viewport.height }
    const run = await resizeRoundTrip(page, scroller, viewport, other)
    await record(`resize-${viewport.width}`, { other: other.width, reading: run.reading.id, before: run.reading.top, viewTop: run.before.viewTop, scrollTop: run.before.scrollTop, narrowTop: run.narrowTop, narrowViewTop: run.narrow.viewTop, narrowScrollTop: run.narrow.scrollTop, narrowOffset: run.narrow.offset, after: topOf(run.back, run.reading.id), backViewTop: run.back.viewTop, backScrollTop: run.back.scrollTop, backOffset: run.back.offset, narrowFrames: run.narrowFrames, backFrames: run.backFrames, sameScrollerNarrow: run.sameScrollerNarrow, sameScrollerBack: run.sameScrollerBack })
    expect(run.sameScrollerNarrow).toBe(true)
    expect(run.narrowFrames).toBeLessThanOrEqual(SETTLE_FRAME_LIMIT)
    expect(run.backFrames).toBeLessThanOrEqual(SETTLE_FRAME_LIMIT)
    expect(run.narrowTop === null ? null : run.narrowTop - run.narrow.viewTop).toBe(run.reading.top - run.before.viewTop)
    expect(run.back.viewTop).toBe(run.before.viewTop)
    expect(topOf(run.back, run.reading.id)).toBe(run.reading.top)
  })

  test(`breakpoint ${viewport.width}: crossing the phone/desktop breakpoint and back keeps the row being read in the transcript view`, async ({ page }) => {
    const scroller = await open(page, "read", viewport)
    const other = viewport.width === 390 ? VIEWPORTS[1] : VIEWPORTS[0]
    const run = await resizeRoundTrip(page, scroller, viewport, other)
    await record(`breakpoint-${viewport.width}`, { other: other.width, reading: run.reading.id, before: run.reading.top, viewTop: run.before.viewTop, scrollTop: run.before.scrollTop, narrowTop: run.narrowTop, narrowScrollTop: run.narrow.scrollTop, narrowMax: run.narrow.max, after: topOf(run.back, run.reading.id), backScrollTop: run.back.scrollTop, backMax: run.back.max, sameScrollerNarrow: run.sameScrollerNarrow, sameScrollerBack: run.sameScrollerBack })
    expect(run.narrowTop === null ? null : run.narrowTop - run.narrow.viewTop).toBe(run.reading.top - run.before.viewTop)
    expect(topOf(run.back, run.reading.id)).toBe(run.reading.top)
  })
}

for (const viewport of [VIEWPORTS[1], VIEWPORTS[2]]) {
  test(`switch ${viewport.width}: leaving the chat and coming back restores the row being read with no arrival replay`, async ({ page }) => {
    const scroller = await open(page, "read", viewport)
    await openReadingPosition(page, scroller, 1600)
    const roundTrip = async () => {
      await openSessionFromSidebar(page, STREAM_TITLE)
      await expect(page).toHaveURL(new RegExp(chatIds.get("stream") ?? "stream"))
      await settle(transcript(page))
      await openSessionFromSidebar(page, READ_TITLE)
      await expect(page).toHaveURL(new RegExp(chatIds.get("read") ?? "read"))
      const replay = await scroller.evaluate(async (el) => {
        const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
        let animated = 0
        for (let index = 0; index < 30; index += 1) {
          animated += [...el.querySelectorAll("[data-transcript-row-id]")].filter((row) => row.getAnimations().length > 0).length
          await frame()
        }
        return animated
      })
      await settle(scroller)
      return replay
    }
    const first = await geometry(scroller)
    const firstReading = firstFullyVisible(first)
    const firstChrome = await chromeAbove(scroller)
    const firstReplay = await roundTrip()
    const second = await geometry(scroller)
    const secondChrome = await chromeAbove(scroller)
    const secondReading = firstFullyVisible(second)
    const secondReplay = await roundTrip()
    const third = await geometry(scroller)
    await record(`switch-aba-${viewport.width}`, {
      firstReading: firstReading.id, firstTop: firstReading.top, firstViewTop: first.viewTop, firstScrollTop: first.scrollTop, firstOffset: first.offset, firstChrome,
      afterFirstTop: topOf(second, firstReading.id), afterFirstViewTop: second.viewTop, afterFirstScrollTop: second.scrollTop, afterFirstOffset: second.offset, secondChrome,
      secondReading: secondReading.id, secondTop: secondReading.top, afterSecondTop: topOf(third, secondReading.id), afterSecondViewTop: third.viewTop, afterSecondScrollTop: third.scrollTop, afterSecondOffset: third.offset,
      firstReplay, secondReplay,
    })
    expect(firstReplay).toBe(0)
    expect(second.scrollTop).toBe(first.scrollTop)
    expect(second.offset).toBe(first.offset)
    expect((topOf(second, firstReading.id) ?? Number.NaN) - second.viewTop).toBe(firstReading.top - first.viewTop)
    expect(secondReplay).toBe(0)
    expect(third.viewTop).toBe(second.viewTop)
    expect(third.scrollTop).toBe(second.scrollTop)
    expect(third.offset).toBe(second.offset)
    expect(topOf(third, secondReading.id)).toBe(secondReading.top)
  })
}
