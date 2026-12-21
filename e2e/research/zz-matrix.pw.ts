import { test, expect, type Page } from "@playwright/test"
import { appendFile, mkdir } from "node:fs/promises"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "../boot"
import { fixtureAgentProgressTicks, STREAM_MARK } from "../fixture-agent"
import { seedWorkspace } from "../workspace-fixture"
import { wsCommand } from "../ws-command"
import { seedVariableSession } from "./seed"

const VARIANT = process.env.R14ZL_VARIANT ?? "unknown"
const OUT = process.env.R14ZL_OUT ?? "/tmp/r14zl/matrix"
const READ_SESSION = "5e5510aa-0000-4000-8000-00000000c001"
const STREAM_SESSION = "5e5510aa-0000-4000-8000-00000000c002"
const TURNS = 700

let boot: KannaBoot | undefined
const chatIds = new Map<string, string>()

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({
    seed: async (home) => {
      await seedWorkspace(home, 0)
      await seedVariableSession(home, READ_SESSION, TURNS, "Question 1 about the reading rail")
      await seedVariableSession(home, STREAM_SESSION, TURNS, "Question 1 about the streaming rail")
    },
    agent: "fixture",
  })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: [READ_SESSION, STREAM_SESSION] }))
  const results: Array<{ chatId?: string }> = imported.result?.results ?? []
  if (results[0]?.chatId) chatIds.set("read", results[0].chatId)
  if (results[1]?.chatId) chatIds.set("stream", results[1].chatId)
  await page.close()
  if (chatIds.size < 2) throw new Error(`import failed: ${JSON.stringify(imported)}`)
  await mkdir(OUT, { recursive: true })
})

test.afterAll(async () => {
  await boot?.stop()
})

async function record(name: string, data: object) {
  await appendFile(join(OUT, `${VARIANT}.jsonl`), JSON.stringify({ variant: VARIANT, name, ...data }) + "\n")
}

async function holdHistory(page: Page) {
  const held: string[] = []
  const control = { holding: true, release: () => {} }
  await page.routeWebSocket(/\/ws$/, (socket) => {
    const server = socket.connectToServer()
    socket.onMessage((message) => {
      const text = typeof message === "string" ? message : message.toString()
      if (control.holding && text.includes('"chat.loadHistory"')) {
        held.push(text)
        return
      }
      server.send(message)
    })
    control.release = () => {
      for (const text of held.splice(0)) server.send(text)
    }
  })
  return { held, control }
}

async function openChat(page: Page, key: string, viewport: { width: number, height: number }, lastAnswer: number) {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize(viewport)
  await page.goto(`${boot.baseUrl}/chat/${chatIds.get(key)}`)
  await expect(page.getByText(new RegExp(`^Answer ${lastAnswer}:`))).toBeVisible()
}

async function scroller(page: Page) {
  return await page.evaluate(() => {
    const el = document.querySelector("[data-transcript-scroller]")
    if (!(el instanceof HTMLElement)) throw new Error("no transcript scroller")
    return { top: el.scrollTop, height: el.scrollHeight, client: el.clientHeight, distance: el.scrollHeight - el.clientHeight - el.scrollTop }
  })
}

async function setScrollTop(page: Page, value: number | "top") {
  await page.evaluate((target) => {
    const el = document.querySelector("[data-transcript-scroller]")
    if (!(el instanceof HTMLElement)) throw new Error("no transcript scroller")
    el.scrollTop = target === "top" ? 0 : target
  }, value)
}

async function settledTop(page: Page, id: string): Promise<number | null> {
  return await page.evaluate(async (rowId) => {
    const read = () => document.querySelector(`[data-transcript-row-id="${CSS.escape(rowId)}"]`)?.getBoundingClientRect().top ?? null
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
    let last = read()
    let same = 0
    for (let index = 0; index < 600 && same < 10; index += 1) {
      await frame()
      const now = read()
      same = now === last ? same + 1 : 0
      last = now
    }
    return last
  }, id)
}

async function settleLayout(page: Page) {
  await page.evaluate(async () => {
    const el = document.querySelector("[data-transcript-scroller]")
    if (!(el instanceof HTMLElement)) throw new Error("no transcript scroller")
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
    let last = `${el.scrollTop}:${el.scrollHeight}`
    let same = 0
    for (let index = 0; index < 600 && same < 10; index += 1) {
      await frame()
      const now = `${el.scrollTop}:${el.scrollHeight}`
      same = now === last ? same + 1 : 0
      last = now
    }
  })
}

async function readingAnchor(page: Page) {
  await settleLayout(page)
  return await page.evaluate(() => {
    const el = document.querySelector("[data-transcript-scroller]")
    if (!(el instanceof HTMLElement)) throw new Error("no transcript scroller")
    const box = el.getBoundingClientRect()
    const rows = [...el.querySelectorAll<HTMLElement>("[data-transcript-row-id]")]
    const row = rows.find((candidate) => candidate.getBoundingClientRect().top >= box.top + 80 && candidate.getBoundingClientRect().top < box.bottom - 40 && /Answer \d+:/.test(candidate.textContent ?? ""))
    if (!row) throw new Error("no answer row in view")
    return { id: row.dataset.transcriptRowId ?? "", top: row.getBoundingClientRect().top }
  })
}

async function oldestQuestion(page: Page): Promise<number> {
  return await page.evaluate(() => Math.min(...[...document.querySelectorAll("[data-transcript-row-id]")].map((row) => Number(/Question (\d+) about/.exec(row.textContent ?? "")?.[1] ?? Infinity))))
}

async function rowGeometry(page: Page) {
  return await page.evaluate(() => {
    const rows = [...document.querySelectorAll<HTMLElement>("[data-transcript-row-id]")]
      .map((row) => ({ id: row.dataset.transcriptRowId ?? "", top: row.getBoundingClientRect().top, bottom: row.getBoundingClientRect().bottom, height: row.getBoundingClientRect().height }))
      .sort((a, b) => a.top - b.top)
    Reflect.set(window, "__rows", rows.map((row) => [row.id.slice(-14), row.top, row.bottom]))
    const gaps = rows.slice(1).map((row, index) => row.top - rows[index].bottom)
    const composer = document.querySelector<HTMLElement>('[aria-label="Chat input"]')?.getBoundingClientRect().top ?? null
    const fractionalHeights = rows.filter((row) => !Number.isInteger(row.height)).length
    return { rendered: rows.length, gaps, fractionalHeights, lastBottom: rows.at(-1)?.bottom ?? null, composerTop: composer, domNodes: document.getElementsByTagName("*").length }
  })
}

for (const viewport of [{ width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1440, height: 900 }]) {
  test(`matrix ${viewport.width}: rendered rows meet edge to edge, the tail sits at the end and clear of the composer`, async ({ page }) => {
    await openChat(page, "read", viewport, TURNS)
    await expect.poll(async () => (await scroller(page)).distance).toBeLessThanOrEqual(4)
    const geometry = await rowGeometry(page)
    const overlaps = geometry.gaps.filter((gap) => gap < 0)
    const holes = geometry.gaps.filter((gap) => gap > 0)
    await record(`geometry-${viewport.width}`, { holeAt: geometry.gaps.flatMap((gap, index) => (gap > 1 ? [{ index, gap }] : [])), rendered: geometry.rendered, fractionalHeights: geometry.fractionalHeights, overlaps: overlaps.length, minGap: Math.min(0, ...geometry.gaps), holes: holes.length, maxGap: Math.max(0, ...geometry.gaps), lastBottom: geometry.lastBottom, composerTop: geometry.composerTop, domNodes: geometry.domNodes })
    expect.soft(overlaps).toEqual([])
    expect.soft(holes).toEqual([])
  })

  test(`matrix ${viewport.width}: three idle prepends in a row keep the row being read at its exact position with no arrival replay`, async ({ page }) => {
    const { held, control } = await holdHistory(page)
    await openChat(page, "read", viewport, TURNS)
    const rounds: object[] = []
    for (let round = 0; round < 3; round += 1) {
      const before = held.length
      await expect.poll(async () => {
        await setScrollTop(page, "top")
        return held.length
      }).toBeGreaterThan(before)
      const anchor = await readingAnchor(page)
      const oldest = await oldestQuestion(page)
      const heightBefore = (await scroller(page)).height
      const exactBefore = await settledTop(page, anchor.id)
      await page.evaluate((rowId) => {
        const samples: number[] = []
        Object.assign(window, { __animations: samples })
        const step = () => {
          const row = document.querySelector(`[data-transcript-row-id="${CSS.escape(rowId)}"]`)
          samples.push(row ? row.getAnimations().length : 0)
          if (samples.length < 60) requestAnimationFrame(step)
        }
        step()
      }, anchor.id)
      if (process.env.R14ZL_TRACE === "1") {
        await page.evaluate((rowId) => {
          const trace: Array<[number, number, string, number | null]> = []
          Object.assign(window, { __trace: trace })
          const el = document.querySelector<HTMLElement>("[data-transcript-scroller]")
          const content = el?.firstElementChild
          let n = 0
          const step = () => {
            const row = document.querySelector(`[data-transcript-row-id="${CSS.escape(rowId)}"]`)
            trace.push([n, el?.scrollTop ?? -1, content instanceof HTMLElement ? content.style.transform : "", row ? row.getBoundingClientRect().top : null])
            n += 1
            if (n < 90) requestAnimationFrame(step)
          }
          step()
          const events: object[] = []
          Object.assign(window, { __events: events })
          const describe = (kind: string) => {
            if (!el || events.length > 60) return
            const view = el.getBoundingClientRect().top
            const rows = [...el.querySelectorAll<HTMLElement>("[data-transcript-row-id]")]
            const first = rows.map((r) => [r.dataset.transcriptRowId?.slice(-12), r.getBoundingClientRect().top] as const).filter(([, t]) => t >= view).sort((a, b) => a[1] - b[1])[0]
            const header = content?.firstElementChild?.getBoundingClientRect().height
            const row = document.querySelector(`[data-transcript-row-id="${CSS.escape(rowId)}"]`)
            events.push({ kind, n, scrollTop: el.scrollTop, transform: content instanceof HTMLElement ? content.style.transform : "", read: row ? row.getBoundingClientRect().top : null, first, header })
          }
          el?.addEventListener("scroll", () => describe("scroll"), { passive: true })
          if (content) new MutationObserver(() => describe("mutation")).observe(content, { subtree: true, childList: true, attributes: true, attributeFilter: ["style"] })
        }, anchor.id)
      }
      control.release()
      await expect.poll(async () => (await scroller(page)).height).toBeGreaterThan(heightBefore)
      const exactAfter = await settledTop(page, anchor.id)
      const oldestAfter = await oldestQuestion(page)
      const animations = await page.evaluate(() => (Reflect.get(window, "__animations") as number[] | undefined) ?? [])
      const trace = process.env.R14ZL_TRACE === "1" ? await page.evaluate(() => ({ frames: Reflect.get(window, "__trace"), events: Reflect.get(window, "__events") })) : undefined
      rounds.push({ trace, round, oldest, oldestAfter, heightBefore, exactBefore, exactAfter, drift: exactBefore === null || exactAfter === null ? null : exactAfter - exactBefore, animatedFrames: animations.filter((count) => count > 0).length })
      expect.soft(exactAfter).toBe(exactBefore)
      expect.soft(animations.filter((count) => count > 0)).toEqual([])
    }
    control.holding = false
    await record(`idle-prepend-x3-${viewport.width}`, { rounds })
  })

  test(`matrix ${viewport.width}: a row above the one being read growing late by a fractional height leaves the read row in place`, async ({ page }) => {
    await openChat(page, "read", viewport, TURNS)
    const state = await scroller(page)
    await setScrollTop(page, Math.max(0, state.height - state.client - 1600))
    const anchor = await readingAnchor(page)
    const exactBefore = await settledTop(page, anchor.id)
    const topBefore = (await scroller(page)).top
    const grown = await page.evaluate((rowId) => {
      const rows = [...document.querySelectorAll<HTMLElement>("[data-transcript-row-id]")].sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
      const index = rows.findIndex((row) => row.dataset.transcriptRowId === rowId)
      const target = rows[index - 2] ?? rows[index - 1]
      if (!target) return null
      const block = document.createElement("div")
      block.style.height = "37.25px"
      target.firstElementChild?.appendChild(block) ?? target.appendChild(block)
      const view = document.querySelector("[data-transcript-scroller]")?.getBoundingClientRect().top ?? 0
      const box = target.getBoundingClientRect()
      return { id: target.dataset.transcriptRowId ?? "", top: box.top - view, bottom: box.bottom - view, straddlesTop: box.top < view }
    }, anchor.id)
    const exactAfter = await settledTop(page, anchor.id)
    const topAfter = (await scroller(page)).top
    await record(`late-expansion-${viewport.width}`, { grown, anchorTop: exactBefore, topBefore, topAfter, scrollDelta: topAfter - topBefore, exactBefore, exactAfter, drift: exactBefore === null || exactAfter === null ? null : exactAfter - exactBefore })
    expect(grown).not.toBeNull()
    expect.soft(exactAfter).toBe(exactBefore)
  })

  test(`matrix ${viewport.width}: narrowing the window and widening it back keeps the row being read in view`, async ({ page }) => {
    await openChat(page, "read", viewport, TURNS)
    const state = await scroller(page)
    await setScrollTop(page, Math.max(0, state.height - state.client - 1600))
    const anchor = await readingAnchor(page)
    const exactBefore = await settledTop(page, anchor.id)
    const other = viewport.width === 390 ? { width: 768, height: 1024 } : { width: 390, height: 844 }
    await page.setViewportSize(other)
    const narrowTop = await settledTop(page, anchor.id)
    await expect.soft(page.locator(`[data-transcript-row-id="${anchor.id}"]`)).toBeInViewport()
    await page.setViewportSize(viewport)
    const exactAfter = await settledTop(page, anchor.id)
    await expect.soft(page.locator(`[data-transcript-row-id="${anchor.id}"]`)).toBeInViewport()
    await record(`resize-${viewport.width}`, { exactBefore, narrowTop, exactAfter, drift: exactBefore === null || exactAfter === null ? null : exactAfter - exactBefore })
  })
}

test("matrix 1440: a reply arriving while the reader is at the end keeps the end in view", async ({ page }) => {
  await openChat(page, "stream", { width: 1440, height: 900 }, TURNS)
  await expect.poll(async () => (await scroller(page)).distance).toBeLessThanOrEqual(4)
  await page.getByRole("textbox", { name: "Chat input" }).click()
  await page.keyboard.insertText("summarise the rail once")
  await page.keyboard.press("Enter")
  await expect(page.getByText("Fixture agent reply: summarise the rail once")).toBeVisible()
  await expect.poll(async () => (await scroller(page)).distance).toBeLessThanOrEqual(4)
  await expect(page.getByText("Fixture agent reply: summarise the rail once")).toBeInViewport()
  await record("append-follow-1440", { distance: (await scroller(page)).distance })
})

test("matrix 1440: streaming at the end follows the stream; scrolled up it leaves the row being read exactly in place", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  const home = boot.kannaHome
  await openChat(page, "stream", { width: 1440, height: 900 }, TURNS)
  await page.getByRole("textbox", { name: "Chat input" }).click()
  await page.keyboard.insertText(`${STREAM_MARK} keep streaming the rail`)
  await page.keyboard.press("Enter")
  await expect(page.getByText("Fixture progress 1", { exact: true })).toBeVisible()
  const ticks = await fixtureAgentProgressTicks(home)
  await expect.poll(() => fixtureAgentProgressTicks(home)).toBeGreaterThanOrEqual(ticks + 3)
  await expect.poll(async () => (await scroller(page)).distance).toBeLessThanOrEqual(4)
  const followDistance = (await scroller(page)).distance

  const state = await scroller(page)
  await setScrollTop(page, Math.max(0, state.height - state.client - 1600))
  const anchor = await readingAnchor(page)
  const exactBefore = await settledTop(page, anchor.id)
  const ticksAway = await fixtureAgentProgressTicks(home)
  await expect.poll(() => fixtureAgentProgressTicks(home)).toBeGreaterThanOrEqual(ticksAway + 3)
  const exactAfter = await settledTop(page, anchor.id)
  const away = (await scroller(page)).distance
  await record("stream-follow-and-read-1440", { followDistance, exactBefore, exactAfter, drift: exactBefore === null || exactAfter === null ? null : exactAfter - exactBefore, distanceWhileReading: away })
  expect.soft(exactAfter).toBe(exactBefore)
  expect.soft(away).toBeGreaterThan(4)
  await page.getByRole("button", { name: "Stop" }).click()
  await expect(page.getByRole("button", { name: "Stop" })).toHaveCount(0)
})

test("matrix 1440: the composer keeps keyboard focus while older history lands above", async ({ page }) => {
  const { held, control } = await holdHistory(page)
  await openChat(page, "read", { width: 1440, height: 900 }, TURNS)
  await expect.poll(async () => {
    await setScrollTop(page, "top")
    return held.length
  }).toBeGreaterThan(0)
  const composer = page.getByRole("textbox", { name: "Chat input" })
  await composer.focus()
  const anchor = await readingAnchor(page)
  const heightBefore = (await scroller(page)).height
  const exactBefore = await settledTop(page, anchor.id)
  control.holding = false
  control.release()
  await expect.poll(async () => (await scroller(page)).height).toBeGreaterThan(heightBefore)
  const exactAfter = await settledTop(page, anchor.id)
  await record("focus-prepend-1440", { exactBefore, exactAfter, drift: exactBefore === null || exactAfter === null ? null : exactAfter - exactBefore })
  await expect(composer).toBeFocused()
  expect.soft(exactAfter).toBe(exactBefore)
})
