import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { test, expect, type Page, type WebSocketRoute } from "@playwright/test"
import AxeBuilder from "@axe-core/playwright"
import { bootKanna, type KannaBoot } from "./boot"
import { LONG_SESSION_ID, seedLongSession } from "./perf/long-session-fixture"
import { wsCommand } from "./ws-command"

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

async function openChat(page: Page): Promise<void> {
  if (!boot) throw new Error("boot failed")
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: [LONG_SESSION_ID] }))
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

async function expectHighlighted(page: Page, command: string): Promise<void> {
  await expect(page.locator(SLASH_MENU).locator("[aria-selected='true']").getByText(/^\/picker-skill/)).toHaveText(command)
}

test("a command list that refreshes while you arrow through the / picker keeps the highlight on the same command, and Enter inserts exactly that one", async ({ page }) => {
  let client: WebSocketRoute | undefined
  let latestCommands: string | undefined
  const sentCommands: string[] = []
  await page.routeWebSocket(/\/ws$/, (socket) => {
    client = socket
    const server = socket.connectToServer()
    socket.onMessage((message) => {
      const envelope = JSON.parse(String(message))
      if (envelope.type === "command") sentCommands.push(envelope.command?.type)
      server.send(message)
    })
    server.onMessage((message) => {
      if (String(message).includes('"project-commands"')) latestCommands = String(message)
      socket.send(message)
    })
  })
  await openChat(page)
  await page.locator("[contenteditable='true']").first().click()
  await page.keyboard.type("/picker-skill")
  const menu = page.locator(SLASH_MENU)
  await expect(menu.getByRole("option")).toHaveCount(SKILL_COUNT, { timeout: 30_000 })
  for (let i = 1; i <= 5; i++) {
    await page.keyboard.press("ArrowDown")
    await expect(menu.getByRole("option").nth(i)).toHaveAttribute("aria-selected", "true")
  }
  await expectHighlighted(page, "/picker-skill-05")

  const envelope = JSON.parse(latestCommands ?? "null")
  const commands = envelope.snapshot.data.commands
  const fixtureSkill = commands.find((command: { name: string }) => command.name === "picker-skill-00")
  commands.push({ ...fixtureSkill, name: "picker-skill-00-late", description: "Late fixture skill" })
  client?.send(JSON.stringify(envelope))

  await expect(menu.getByRole("option")).toHaveCount(SKILL_COUNT + 1)
  await expect(menu.getByRole("option").nth(1)).toContainText("/picker-skill-00-late")
  await expectHighlighted(page, "/picker-skill-05")
  expect(await selectedRowIsVisible(page)).toBe(true)

  await page.keyboard.press("ArrowDown")
  await expectHighlighted(page, "/picker-skill-06")
  await page.keyboard.press("Enter")
  await expect(menu).toHaveCount(0)
  await expect(page.locator("[contenteditable='true']").first()).toHaveText(/^\/picker-skill-06\s$/)
  expect(sentCommands).not.toContain("chat.send")
})

test("typing more of the query puts the highlight back on the first match, and the editor catching up with that typing later never moves it", async ({ page }) => {
  await openChat(page)
  await page.locator("[contenteditable='true']").first().click()
  await page.keyboard.type("/picker-skill-0")
  const menu = page.locator(SLASH_MENU)
  await expect(menu.getByRole("option")).toHaveCount(10, { timeout: 30_000 })
  for (let i = 1; i <= 3; i++) {
    await page.keyboard.press("ArrowDown")
    await expect(menu.getByRole("option").nth(i)).toHaveAttribute("aria-selected", "true")
  }

  const highlightedBeforeTheEditorCaughtUp = await page.evaluate(async (selector) => {
    const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve() }
    const editor = document.querySelector("[contenteditable='true']")
    if (!(editor instanceof HTMLElement)) throw new Error("no editor")
    document.execCommand("delete")
    await settle()
    for (let i = 0; i < 2; i++) {
      editor.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", code: "ArrowDown", bubbles: true, cancelable: true }))
      await settle()
    }
    return document.querySelector(selector)?.querySelector("[aria-selected='true']")?.textContent ?? ""
  }, SLASH_MENU)

  expect(highlightedBeforeTheEditorCaughtUp).toContain("/picker-skill-02")
  await expect(menu.getByRole("option")).toHaveCount(SKILL_COUNT)
  await page.keyboard.press("ArrowDown")
  await expectHighlighted(page, "/picker-skill-03")
  await page.keyboard.press("ArrowUp")
  await page.keyboard.press("ArrowUp")
  await page.keyboard.press("ArrowUp")
  await page.keyboard.press("ArrowUp")
  await expectHighlighted(page, "/picker-skill-19")
})

test("a query typed through an input method filters the / picker while it is composed, and Enter after it is committed inserts the first match", async ({ page }) => {
  await openChat(page)
  const editor = page.locator("[contenteditable='true']").first()
  await editor.click()
  await page.keyboard.type("/")
  const cdp = await page.context().newCDPSession(page)
  const composed = "picker-skill-1"
  for (let length = 1; length <= composed.length; length++) {
    const text = composed.slice(0, length)
    await cdp.send("Input.imeSetComposition", { text, selectionStart: text.length, selectionEnd: text.length })
  }
  const menu = page.locator(SLASH_MENU)
  await cdp.send("Input.insertText", { text: composed })
  await expect(menu.getByRole("option")).toHaveCount(10, { timeout: 30_000 })
  await expectHighlighted(page, "/picker-skill-10")
  await page.keyboard.press("ArrowDown")
  await expectHighlighted(page, "/picker-skill-11")
  await page.keyboard.press("Enter")
  await expect(menu).toHaveCount(0)
  await expect(editor).toHaveText(/^\/picker-skill-11\s$/)
})

test("the composer announces no listbox while the / picker is closed, empty or dismissed, and while it shows commands exactly one named listbox whose highlighted option the editor points at", async ({ page }) => {
  await openChat(page)
  const editor = page.locator("[contenteditable='true']").first()
  await editor.click()
  const listboxes = page.getByRole("listbox")
  await expect(listboxes).toHaveCount(0)

  await page.keyboard.type("/picker-skill")
  const picker = page.getByRole("listbox", { name: "Slash commands" })
  await expect(picker.getByRole("option")).toHaveCount(SKILL_COUNT, { timeout: 30_000 })
  await expect(listboxes).toHaveCount(1)
  await page.keyboard.press("ArrowDown")
  const activeOption = await editor.evaluate((element) => document.getElementById(element.getAttribute("aria-activedescendant") ?? "")?.textContent ?? null)
  expect(activeOption).toContain("/picker-skill-01")
  await expect(picker.getByRole("option", { selected: true })).toContainText("/picker-skill-01")
  const scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).include(SLASH_MENU).analyze()
  expect(scan.violations.map((violation) => violation.id)).toEqual([])

  await page.keyboard.type("-zzqxv")
  await expect(listboxes).toHaveCount(0)

  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.press("Backspace")
  await page.keyboard.type("/picker-skill")
  await expect(picker.getByRole("option")).toHaveCount(SKILL_COUNT)
  await page.keyboard.press("Escape")
  await expect(listboxes).toHaveCount(0)
  await expect(editor).toHaveText("/picker-skill")
})
