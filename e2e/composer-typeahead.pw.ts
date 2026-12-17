import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { test, expect, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { LONG_SESSION_ID, seedLongSession } from "#e2e/perf/long-session-fixture.ts"

const SKILL_COUNT = 20
const SLASH_MENU = "[data-kanna-typeahead-menu='slash']"

let boot: KannaBoot | undefined

async function seedSkills(kannaHome: string): Promise<void> {
  for (let i = 0; i < SKILL_COUNT; i++) {
    const name = `picker-skill-${String(i).padStart(2, "0")}`
    const dir = join(kannaHome, ".claude", "skills", name)
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, "SKILL.md"), `---\nname: ${name}\ndescription: Picker fixture skill ${String(i)}\n---\n\nFixture.\n`)
  }
}

test.beforeAll(async () => {
  boot = await bootKanna({
    seed: async (home) => {
      await seedLongSession(home, 1)
      await seedSkills(home)
    },
  })
})

test.afterAll(async () => {
  await boot?.stop()
})

async function command(page: Page, id: string, body: object): Promise<string> {
  return await page.evaluate(async ({ id, body }) => await new Promise<string>((resolve, reject) => {
    const socket = new WebSocket(`${location.origin.replace(/^http/, "ws")}/ws`)
    socket.onerror = () => reject(new Error("socket failed"))
    socket.onopen = () => socket.send(JSON.stringify({ v: 1, type: "command", id, command: body }))
    socket.onmessage = (event) => {
      const envelope = JSON.parse(String(event.data))
      if (envelope.id !== id) return
      socket.close()
      resolve(JSON.stringify(envelope))
    }
  }), { id, body })
}

async function openChat(page: Page): Promise<void> {
  if (!boot) throw new Error("boot failed")
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const imported = JSON.parse(await command(page, "import", { type: "sessions.importClaudeSession", sessionIds: [LONG_SESSION_ID] }))
  const chatId = imported.result?.results?.[0]?.chatId
  if (typeof chatId !== "string") throw new Error(`import failed: ${JSON.stringify(imported)}`)
  await page.goto(`${boot.baseUrl}/chat/${chatId}`)
}

function selectedRowIsVisible(page: Page): Promise<boolean> {
  return page.evaluate((selector) => {
    const menu = document.querySelector(selector)
    const row = menu?.querySelector("[aria-selected='true']")
    if (!menu || !row) return false
    const menuBox = menu.getBoundingClientRect()
    const rowBox = row.getBoundingClientRect()
    return rowBox.top >= menuBox.top - 1 && rowBox.bottom <= menuBox.bottom + 1
  }, SLASH_MENU)
}

test("arrow keys scroll the / picker so the highlighted command stays visible", async ({ page }) => {
  await openChat(page)
  const editor = page.locator("[contenteditable='true']").first()
  await editor.click()
  await page.keyboard.type("/picker-skill")

  const menu = page.locator(SLASH_MENU)
  await expect(menu.getByRole("option")).toHaveCount(SKILL_COUNT, { timeout: 30_000 })
  expect(await menu.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true)

  for (let i = 1; i < SKILL_COUNT; i++) {
    await page.keyboard.press("ArrowDown")
    await expect(menu.getByRole("option").nth(i)).toHaveAttribute("aria-selected", "true")
    expect(await selectedRowIsVisible(page), `row ${String(i)} is scrolled out of view`).toBe(true)
  }

  await page.keyboard.press("ArrowUp")
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("ArrowDown")
  await expect(menu.getByRole("option").first()).toHaveAttribute("aria-selected", "true")
  expect(await selectedRowIsVisible(page), "wrapping to the first row leaves it out of view").toBe(true)
})
