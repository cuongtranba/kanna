import { test, expect, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "./boot"
import { fixtureSessions, seedWorkspace } from "./workspace-fixture"
import { wsCommand } from "./ws-command"

const SESSIONS = fixtureSessions(0)
const SHORT_TITLE = "Review sidebar layout for the session rail"
const LONG_TITLE = SESSIONS.reduce((longest, session) => (session.title.length > longest.length ? session.title : longest), "")

let boot: KannaBoot | undefined
const chatIdByTitle = new Map<string, string>()

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) } })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: SESSIONS.map((session) => session.id) }))
  const results: Array<{ chatId?: string }> = imported.result?.results ?? []
  results.forEach((result, index) => { if (result.chatId) chatIdByTitle.set(SESSIONS[index].title, result.chatId) })
  await page.close()
})

test.afterAll(async () => {
  await boot?.stop()
})

async function openChat(page: Page, title: string) {
  if (!boot) throw new Error("boot failed")
  const chatId = chatIdByTitle.get(title)
  if (!chatId) throw new Error(`no imported chat for ${title}`)
  await page.goto(`${boot.baseUrl}/chat/${chatId}`)
}

async function expectReadable(page: Page, text: string, viewportWidth: number) {
  const label = page.getByText(text, { exact: true }).filter({ visible: true }).first()
  await expect(label).toBeVisible()
  const fit = await label.evaluate((element) => {
    const box = element.getBoundingClientRect()
    let clipped = false
    for (let ancestor = element.parentElement; ancestor; ancestor = ancestor.parentElement) {
      const style = getComputedStyle(ancestor)
      if (style.overflow === "visible" && style.overflowX === "visible") continue
      const clip = ancestor.getBoundingClientRect()
      if (box.left < clip.left - 1 || box.right > clip.right + 1) clipped = true
    }
    return { overflows: element.scrollWidth > element.clientWidth + 1, clipped, right: box.right }
  })
  expect(fit.overflows).toBe(false)
  expect(fit.clipped).toBe(false)
  expect(fit.right).toBeLessThanOrEqual(viewportWidth)
}

for (const width of [390, 767, 768]) {
  for (const title of [SHORT_TITLE, LONG_TITLE]) {
    test(`at ${width} px the chat header shows the whole session status for "${title.slice(0, 24)}…" with silencing still reachable`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 })
      await openChat(page, title)
      await expectReadable(page, "Idle", width)
      const silence = page.getByRole("button", { name: "Silence notifications" }).filter({ visible: true })
      if (width < 768) {
        await expect(silence).toHaveCount(0)
        await page.getByRole("button", { name: "More actions" }).filter({ visible: true }).click()
        await page.getByRole("menuitem", { name: "Silence notifications" }).click()
        await expect(page.getByRole("menuitem", { name: "Silence notifications" })).toHaveCount(0)
        await page.getByRole("button", { name: "More actions" }).filter({ visible: true }).click()
        await expect(page.getByRole("menuitem", { name: "Unsilence notifications" })).toBeVisible()
        await page.keyboard.press("Escape")
      } else {
        await expect(silence).toHaveCount(1)
      }
    })
  }
}
