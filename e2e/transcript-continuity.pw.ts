import { test, expect, type Page } from "@playwright/test"
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureAgentProgressTicks, fixtureAgentPrompts, STREAM_MARK } from "#e2e/fixture-agent/index.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

const LONG_SESSION = "5e5510aa-0000-4000-8000-00000000b001"
const LONG_TITLE = "Question 1 about the rail"
const OTHER_TITLE = "Review sidebar layout for the session rail"
const TURNS = 700

let boot: KannaBoot | undefined
const chatIds = new Map<string, string>()

async function seedLongSession(home: string) {
  const cwd = join(home, "work/alpha/kanna-app")
  const dir = join(home, ".claude", "projects", cwd.replace(/[^a-zA-Z0-9]/g, "-"))
  await mkdir(dir, { recursive: true })
  const start = Date.now() - 2 * 60 * 60_000
  const base = { sessionId: LONG_SESSION, cwd, version: "2.1.0" }
  const records: object[] = []
  for (let turn = 1; turn <= TURNS; turn += 1) {
    records.push({ ...base, type: "user", uuid: `long-u${turn}`, timestamp: new Date(start + turn * 2_000).toISOString(), message: { role: "user", content: `Question ${turn} about the rail` } })
    records.push({ ...base, type: "assistant", uuid: `long-a${turn}`, timestamp: new Date(start + turn * 2_000 + 1_000).toISOString(), message: { id: `long-m${turn}`, role: "assistant", model: "claude-opus-5-5", content: [{ type: "text", text: `Answer ${turn}: the rail keeps its spacing.` }] } })
  }
  await writeFile(join(dir, `${LONG_SESSION}.jsonl`), records.map((record) => JSON.stringify(record)).join("\n") + "\n")
}

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({
    seed: async (home) => {
      await seedWorkspace(home, 0)
      await seedLongSession(home)
    },
    agent: "fixture",
  })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const other = fixtureSessions(0).find((session) => session.title === OTHER_TITLE)
  if (!other) throw new Error("fixture session missing")
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: [LONG_SESSION, other.id] }))
  const results: Array<{ chatId?: string }> = imported.result?.results ?? []
  if (results[0]?.chatId) chatIds.set(LONG_TITLE, results[0].chatId)
  if (results[1]?.chatId) chatIds.set(OTHER_TITLE, results[1].chatId)
  await page.close()
  if (chatIds.size < 2) throw new Error(`import failed: ${JSON.stringify(imported)}`)
})

test.afterAll(async () => {
  await boot?.stop()
})

async function scrollTranscriptToTop(page: Page) {
  await page.evaluate(() => {
    const row = document.querySelector("[data-transcript-row-id]")
    let scroller = row?.parentElement ?? null
    while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement
    if (!scroller) throw new Error("no transcript scroller")
    scroller.scrollTop = 0
  })
}

async function oldestRenderedQuestion(page: Page): Promise<number> {
  return await page.evaluate(() => Math.min(...[...document.querySelectorAll("[data-transcript-row-id]")].map((row) => Number(/Question (\d+) about/.exec(row.textContent ?? "")?.[1] ?? Infinity))))
}

async function selectTopRow(page: Page) {
  return await page.evaluate(() => {
    const rows = [...document.querySelectorAll<HTMLElement>("[data-transcript-row-id]")]
    const row = rows.find((candidate) => candidate.getBoundingClientRect().top >= 80 && /Answer \d+:/.test(candidate.textContent ?? ""))
    if (!row) throw new Error("no answer row in view")
    const range = document.createRange()
    range.selectNodeContents(row)
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
    return { id: row.dataset.transcriptRowId ?? "", top: Math.round(row.getBoundingClientRect().top), text: selection?.toString() ?? "" }
  })
}

async function selectedRows(page: Page) {
  return await page.evaluate(() => {
    const selection = window.getSelection()
    const rowOf = (node: Node | null | undefined) => (node instanceof Element ? node : node?.parentElement)?.closest("[data-transcript-row-id]")?.getAttribute("data-transcript-row-id") ?? null
    return { text: selection?.toString() ?? "", start: rowOf(selection?.anchorNode), end: rowOf(selection?.focusNode) }
  })
}

async function rowTop(page: Page, id: string): Promise<number | null> {
  return await page.evaluate((rowId) => {
    const row = document.querySelector(`[data-transcript-row-id="${CSS.escape(rowId)}"]`)
    return row ? Math.round(row.getBoundingClientRect().top) : null
  }, id)
}

async function sampleRowFrames(page: Page, id: string, count: number) {
  await page.evaluate(({ rowId, frames }) => {
    const samples: Array<{ top: number | null, animations: number }> = []
    Object.assign(window, { __rowFrames: samples })
    const step = () => {
      const row = document.querySelector(`[data-transcript-row-id="${CSS.escape(rowId)}"]`)
      samples.push({ top: row ? row.getBoundingClientRect().top : null, animations: row ? row.getAnimations().length : 0 })
      if (samples.length < frames) requestAnimationFrame(step)
    }
    step()
  }, { rowId: id, frames: count })
}

async function sampledRowFrames(page: Page) {
  return await page.evaluate(() => (Reflect.get(window, "__rowFrames") as Array<{ top: number | null, animations: number }> | undefined) ?? [])
}

async function exactRowTop(page: Page, id: string) {
  return await page.evaluate((rowId) => document.querySelector(`[data-transcript-row-id="${CSS.escape(rowId)}"]`)?.getBoundingClientRect().top ?? null, id)
}

async function stillTopRow(page: Page): Promise<string> {
  let previous = ""
  await expect.poll(async () => {
    const seen = await page.evaluate(() => {
      const row = [...document.querySelectorAll<HTMLElement>("[data-transcript-row-id]")].filter((candidate) => candidate.getBoundingClientRect().top >= 80).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0]
      return row ? `${row.dataset.transcriptRowId ?? ""}@${row.getBoundingClientRect().top}` : ""
    })
    const still = seen !== "" && seen === previous
    previous = seen
    return still
  }, { intervals: [100] }).toBe(true)
  return previous.slice(0, previous.lastIndexOf("@"))
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`regression: at ${viewport.width}px a page of older history landing above the row being read never replays that row's arrival slide, never moves it after the page lands, and leaves the composer where it was`, async ({ page }) => {
    if (!boot) throw new Error("boot failed")
    const heldHistory: string[] = []
    let releaseHistory: () => void = () => {}
    await page.routeWebSocket(/\/ws$/, (socket) => {
      const server = socket.connectToServer()
      let holding = true
      socket.onMessage((message) => {
        const text = typeof message === "string" ? message : message.toString()
        if (holding && text.includes('"chat.loadHistory"')) {
          heldHistory.push(text)
          return
        }
        server.send(message)
      })
      releaseHistory = () => {
        holding = false
        for (const text of heldHistory.splice(0)) server.send(text)
      }
    })
    await page.setViewportSize(viewport)
    await page.goto(`${boot.baseUrl}/chat/${chatIds.get(LONG_TITLE)}`)
    await expect(page.getByText(`Answer ${TURNS}: the rail keeps its spacing.`)).toBeVisible()
    await expect.poll(async () => {
      await scrollTranscriptToTop(page)
      return heldHistory.length
    }).toBeGreaterThan(0)
    const oldestBefore = await oldestRenderedQuestion(page)
    const anchor = await selectTopRow(page)
    const topBefore = await exactRowTop(page, anchor.id)
    const composer = page.getByRole("textbox", { name: "Session input" })
    const composerBefore = await composer.boundingBox()

    await sampleRowFrames(page, anchor.id, 90)
    releaseHistory()
    await expect.poll(() => oldestRenderedQuestion(page)).toBeLessThan(oldestBefore)
    await expect.poll(async () => (await sampledRowFrames(page)).length).toBe(90)

    const frames = await sampledRowFrames(page)
    expect(frames.filter((frame) => frame.animations > 0)).toEqual([])
    const tops = frames.map((frame) => frame.top)
    const positions = tops.filter((top, index) => index === 0 || top !== tops[index - 1])
    expect(positions[0]).toBe(topBefore)
    expect(positions.length).toBeLessThanOrEqual(2)
    expect(await exactRowTop(page, anchor.id)).toBe(positions.at(-1))
    expect(await page.evaluate(() => window.getSelection()?.toString() ?? "")).toBe(anchor.text)
    expect(await composer.boundingBox()).toEqual(composerBefore)
  })
}

test("regression: crossing 768px in either direction keeps the row being read in place, with the draft, the selected words in it and the focus", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 768, height: 800 })
  await page.goto(`${boot.baseUrl}/chat/${chatIds.get(LONG_TITLE)}`)
  await expect(page.getByText(`Answer ${TURNS}: the rail keeps its spacing.`)).toBeVisible()
  const composer = page.getByRole("textbox", { name: "Session input" })
  await composer.click()
  await page.keyboard.insertText("alpha beta gamma delta")
  for (let step = 0; step < 6; step += 1) await page.keyboard.press("ArrowLeft")
  for (let step = 0; step < 5; step += 1) await page.keyboard.press("Shift+ArrowLeft")
  await page.mouse.move(500, 350)
  await page.mouse.wheel(0, -4_000)
  await expect(page.getByText(`Answer ${TURNS}: the rail keeps its spacing.`)).not.toBeInViewport()
  const readingRow = await stillTopRow(page)
  const before = await exactRowTop(page, readingRow) ?? Number.NaN

  for (const width of [767, 768]) {
    await page.setViewportSize({ width, height: 800 })
    await expect(page.locator("[data-pane-mobile=true]")).toHaveCount(width < 768 ? 1 : 0)
    await expect(composer).toHaveText("alpha beta gamma delta")
    await expect(composer).toBeFocused()
    expect(await page.evaluate(() => window.getSelection()?.toString())).toBe("gamma")
    await expect.poll(async () => Math.abs((await exactRowTop(page, readingRow) ?? Number.NaN) - before)).toBeLessThan(1)
  }
})

test("reading old turns while the agent streams, a prepend of older history keeps the row being read and its selection in place, and two session switches never jump to the tail", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  const kannaHome = boot.kannaHome
  let releaseHistory: () => void = () => {}
  const heldHistory: string[] = []
  await page.routeWebSocket(/\/ws$/, (socket) => {
    const server = socket.connectToServer()
    let holding = true
    socket.onMessage((message) => {
      const text = typeof message === "string" ? message : message.toString()
      if (holding && text.includes('"chat.loadHistory"')) {
        heldHistory.push(text)
        return
      }
      server.send(message)
    })
    releaseHistory = () => {
      holding = false
      for (const text of heldHistory.splice(0)) server.send(text)
    }
  })
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(`${boot.baseUrl}/chat/${chatIds.get(LONG_TITLE)}`)
  await expect(page.getByText(`Answer ${TURNS}: the rail keeps its spacing.`)).toBeVisible()
  await page.getByRole("textbox", { name: "Session input" }).click()
  await page.keyboard.insertText(`${STREAM_MARK} keep summarising the rail`)
  await page.keyboard.press("Enter")
  await expect(page.getByText("Fixture progress 1", { exact: true })).toBeVisible()

  await expect.poll(async () => {
    await scrollTranscriptToTop(page)
    return heldHistory.length
  }).toBeGreaterThan(0)
  const oldestBefore = await oldestRenderedQuestion(page)
  expect(oldestBefore).toBeGreaterThan(1)
  const anchor = await selectTopRow(page)
  expect(anchor.text).toMatch(/Answer \d+: the rail keeps its spacing\./)

  const ticks = await fixtureAgentProgressTicks(kannaHome)
  await expect.poll(() => fixtureAgentProgressTicks(kannaHome)).toBeGreaterThanOrEqual(ticks + 3)
  expect(await rowTop(page, anchor.id)).toBe(anchor.top)
  const topBefore = await exactRowTop(page, anchor.id) ?? Number.NaN

  releaseHistory()
  await expect.poll(async () => {
    await page.waitForTimeout(100)
    return await page.evaluate(() => document.querySelectorAll("[data-transcript-row-id]").length)
  }).toBeGreaterThan(0)
  await expect.poll(async () => Math.abs((await exactRowTop(page, anchor.id) ?? Number.NaN) - topBefore)).toBeLessThan(1)
  expect(await page.evaluate(() => window.getSelection()?.toString() ?? "")).toBe(anchor.text)
  await page.mouse.move(640, 400)
  await page.mouse.wheel(0, -600)
  await expect.poll(() => oldestRenderedQuestion(page)).toBeLessThan(oldestBefore)
  await page.mouse.wheel(0, 600)
  await expect.poll(() => rowTop(page, anchor.id)).not.toBeNull()

  for (let round = 0; round < 2; round += 1) {
    await page.getByRole("button", { name: new RegExp(`^${OTHER_TITLE}`) }).first().click()
    await expect(page.getByText(`Fixture reply for: ${OTHER_TITLE}`)).toBeVisible()
    await page.getByRole("button", { name: new RegExp(LONG_TITLE) }).first().click()
    await expect(page.locator(`[data-transcript-row-id="${anchor.id}"]`)).toBeInViewport()
    await expect(page.getByText(`Answer ${TURNS}: the rail keeps its spacing.`)).not.toBeInViewport()
    await expect.poll(() => selectedRows(page)).toEqual({ text: anchor.text, start: anchor.id, end: anchor.id })
  }

  await page.getByRole("button", { name: "Stop" }).click()
  await expect(page.getByRole("button", { name: "Stop" })).toHaveCount(0)
  expect((await fixtureAgentPrompts(kannaHome)).filter((prompt) => prompt.includes("keep summarising the rail"))).toHaveLength(1)
})
