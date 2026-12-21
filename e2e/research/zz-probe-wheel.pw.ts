import { test, expect } from "@playwright/test"
import { bootKanna, type KannaBoot } from "../boot"
import { seedWorkspace } from "../workspace-fixture"
import { wsCommand } from "../ws-command"
import { seedVariableSession } from "./seed"
import { geometry, grow, openReadingPosition, settle, transcript } from "./transcript-probe"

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

for (const grown of [0, 37.25]) {
  test(`probe wheel after growth ${grown}`, async ({ page }) => {
    if (!boot) throw new Error("boot failed")
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`${boot.baseUrl}/chat/${chatId}`)
    await expect(page.getByText(/^Answer 700:/)).toBeVisible()
    const scroller = transcript(page)
    await settle(scroller)
    await openReadingPosition(page, scroller, 1600)
    const g = await geometry(scroller)
    const cut = g.rows.find((row) => row.top < g.viewTop && row.bottom > g.viewTop)
    if (grown > 0 && cut) { await grow(scroller, cut.id, grown); await settle(scroller) }
    await scroller.evaluate((el, id) => { const row = el.querySelector(`[data-transcript-row-id="${id}"]`); if (row) new MutationObserver(() => { if (!row.isConnected) Reflect.set(window, "__cutGone", performance.now()) }).observe(el, { subtree: true, childList: true }) }, cut?.id ?? "")
    await scroller.evaluate((el) => {
      const log: Array<[string, number, number, string]> = []
      Reflect.set(window, "__probe", log)
      const t0 = performance.now()
      const content = el.firstElementChild
      el.addEventListener("scroll", () => log.push(["scroll", Math.round(performance.now() - t0), el.scrollTop, content instanceof HTMLElement ? content.style.transform : ""]), { passive: true })
      el.addEventListener("wheel", (event) => log.push(["wheel", Math.round(performance.now() - t0), event.deltaY, ""]), { passive: true })
      if (content) new MutationObserver((records) => log.push(["mutation", Math.round(performance.now() - t0), el.scrollTop, String(records.length)])).observe(content, { subtree: true, childList: true, attributes: true, attributeFilter: ["style"] })
    })
    const box = await scroller.boundingBox()
    if (!box) throw new Error("no box")
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    const before = (await geometry(scroller)).scrollTop
    await page.mouse.wheel(0, 120)
    await settle(scroller)
    const after = (await geometry(scroller)).scrollTop
    const late = await scroller.evaluate((el) => document.head.querySelectorAll("style[data-late-growth]").length)
    console.log(JSON.stringify({ lateBlocksAfterWheel: late, cutMounted: cut ? await scroller.locator(`[data-transcript-row-id="${cut.id}"]`).count() : -1 }))
    console.log(JSON.stringify({ grown, before, after, scrolled: after - before, log: await page.evaluate(() => Reflect.get(window, "__probe")) }))
  })
}
