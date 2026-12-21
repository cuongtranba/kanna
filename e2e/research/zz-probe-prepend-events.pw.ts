import { test, expect } from "@playwright/test"
import { bootKanna, type KannaBoot } from "../boot"
import { seedWorkspace } from "../workspace-fixture"
import { wsCommand } from "../ws-command"
import { seedVariableSession } from "./seed"
import { geometry, holdHistory, scrollToY, settle, topOf, transcript } from "./transcript-probe"

const READ = "5e5510aa-0000-4000-8000-00000000c001"
let boot: KannaBoot | undefined
let chatId = ""

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0); await seedVariableSession(home, READ, 700, "Question 1 about the reading rail") }, agent: "fixture" })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  chatId = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: [READ] })).result.results[0].chatId
  await page.close()
})
test.afterAll(async () => { await boot?.stop() })

for (const width of [390, 768, 1440]) {
  test(`probe prepend events ${width}`, async ({ page }) => {
    if (!boot) throw new Error("boot failed")
    const hold = await holdHistory(page)
    await page.setViewportSize({ width, height: width === 390 ? 844 : width === 768 ? 1024 : 900 })
    await page.goto(`${boot.baseUrl}/chat/${chatId}`)
    await expect(page.getByText(/^Answer 700:/)).toBeVisible()
    const scroller = transcript(page)
    await settle(scroller)
    await expect.poll(async () => { await scrollToY(scroller, 0); return hold.held.length }).toBeGreaterThan(0)
    await settle(scroller)
    const g = await geometry(scroller)
    const reading = g.rows.find((row) => row.top >= g.viewTop + 80 && row.bottom <= g.viewBottom && /-a\d+-text-\d+$/.test(row.id))
    if (!reading) throw new Error("no row")
    await scroller.evaluate((el, id) => {
      const log: Array<[string, number, number, string, number]> = []
      Reflect.set(window, "__probe", log)
      const t0 = performance.now()
      const content = el.firstElementChild
      const top = () => el.querySelector(`[data-transcript-row-id="${id}"]`)?.getBoundingClientRect().top ?? Number.NaN
      const tf = () => (content instanceof HTMLElement ? content.style.transform : "")
      el.addEventListener("scroll", () => log.push(["scroll", Math.round(performance.now() - t0), el.scrollTop, tf(), top()]), { passive: true })
      if (content) new MutationObserver((records) => log.push(["mut" + records.length, Math.round(performance.now() - t0), el.scrollTop, tf(), top()])).observe(content, { subtree: true, childList: true, attributes: true, attributeFilter: ["style"] })
      const frame = () => { log.push(["raf", Math.round(performance.now() - t0), el.scrollTop, tf(), top()]); if (performance.now() - t0 < 1500) requestAnimationFrame(frame) }
      requestAnimationFrame(frame)
    }, reading.id)
    hold.release()
    await expect.poll(async () => (await geometry(scroller)).max).toBeGreaterThan(g.max)
    await settle(scroller)
    const after = await geometry(scroller)
    const log = await page.evaluate(() => Reflect.get(window, "__probe"))
    const compact = log.filter((entry, index) => index === 0 || entry[0] !== "raf" || entry[2] !== log[index - 1][2] || entry[3] !== log[index - 1][3] || entry[4] !== log[index - 1][4])
    console.log(JSON.stringify({ hold: await page.evaluate(() => Reflect.get(window, "__hold")) }))
    console.log(JSON.stringify({ width, before: reading.top, after: topOf(after, reading.id), log: compact }))
  })
}
