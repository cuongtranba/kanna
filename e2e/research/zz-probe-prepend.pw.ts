import { test, expect } from "@playwright/test"
import { bootKanna, type KannaBoot } from "../boot"
import { seedWorkspace } from "../workspace-fixture"
import { wsCommand } from "../ws-command"
import { seedVariableSession } from "./seed"

const READ_SESSION = "5e5510aa-0000-4000-8000-00000000c001"
let boot: KannaBoot | undefined
let chatId = ""

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0); await seedVariableSession(home, READ_SESSION, 700, "Question 1 about the reading rail") }, agent: "fixture" })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  chatId = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: [READ_SESSION] })).result.results[0].chatId
  await page.close()
})
test.afterAll(async () => { await boot?.stop() })

test("probe: which visible rows change size when older history lands", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  const held: string[] = []
  let release = () => {}
  await page.routeWebSocket(/\/ws$/, (socket) => {
    const server = socket.connectToServer()
    let holding = true
    socket.onMessage((message) => {
      const text = typeof message === "string" ? message : message.toString()
      if (holding && text.includes('"chat.loadHistory"')) { held.push(text); return }
      server.send(message)
    })
    release = () => { holding = false; for (const text of held.splice(0)) server.send(text) }
  })
  await page.setViewportSize({ width: 768, height: 1024 })
  await page.goto(`${boot.baseUrl}/chat/${chatId}`)
  await expect(page.getByText(/^Answer 700:/)).toBeVisible()
  await expect.poll(async () => { await page.evaluate(() => { const el = document.querySelector<HTMLElement>("[data-transcript-scroller]"); if (el) el.scrollTop = 0 }); return held.length }).toBeGreaterThan(0)
  const snap = () => page.evaluate(async () => {
    const frame = () => new Promise((r) => requestAnimationFrame(r))
    for (let i = 0; i < 20; i += 1) await frame()
    const el = document.querySelector<HTMLElement>("[data-transcript-scroller]")!
    const view = el.getBoundingClientRect()
    const content = el.firstElementChild as HTMLElement
    return { scrollTop: el.scrollTop, transform: content.style.transform, headerH: content.firstElementChild?.getBoundingClientRect().height, rows: [...el.querySelectorAll<HTMLElement>("[data-transcript-row-id]")].map((row) => {
      const box = row.getBoundingClientRect()
      const style = getComputedStyle(row)
      const kids = [...row.querySelectorAll<HTMLElement>("*")].slice(0, 4).map((k) => [k.tagName, Math.round((k.getBoundingClientRect().top - box.top) * 1000) / 1000, k.getBoundingClientRect().height, k.className.toString().slice(0, 40)])
      return { id: row.dataset.transcriptRowId?.slice(-14), top: box.top - view.top, h: box.height, pt: style.paddingTop, pb: style.paddingBottom, cls: row.className.toString().slice(0, 60), kids, text: (row.textContent ?? "").slice(0, 30) }
    }).filter((r) => r.top > -50 && r.top < view.height) }
  })
  const before = await snap()
  const height = await page.evaluate(() => document.querySelector<HTMLElement>("[data-transcript-scroller]")?.scrollHeight ?? 0)
  release()
  await expect.poll(async () => page.evaluate(() => document.querySelector<HTMLElement>("[data-transcript-scroller]")?.scrollHeight ?? 0)).toBeGreaterThan(height)
  const after = await snap()
  console.log(JSON.stringify({ before, after }))
})
