import { test, expect, type Locator, type Page } from "@playwright/test"
import AxeBuilder from "@axe-core/playwright"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "./boot"
import { DUPLICATE_TITLE, duplicateTitleSessions, fixtureSessions, seedWorkspace } from "./workspace-fixture"
import { wsCommand } from "./ws-command"

const WCAG_AA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]
const KNOWN_VIOLATIONS_ON_EVERY_PAGE: string[] = []

let boot: KannaBoot | undefined
let projectId = ""
let stackId = ""
const chatIdBySession = new Map<string, string>()

test.describe.configure({ mode: "serial" })

async function openProject(page: Page, home: string, relative: string): Promise<string> {
  const opened = JSON.parse(await wsCommand(page, `open-${relative}`, { type: "project.open", localPath: join(home, relative) }))
  return opened.result?.projectId ?? ""
}

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0, Date.now(), duplicateTitleSessions()) } })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const sessionIds = [...fixtureSessions(0), ...duplicateTitleSessions()].map((session) => session.id)
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds }))
  const results: Array<{ chatId?: string }> = imported.result?.results ?? []
  sessionIds.forEach((sessionId, index) => {
    const chatId = results[index]?.chatId
    if (typeof chatId === "string") chatIdBySession.set(sessionId, chatId)
  })
  projectId = await openProject(page, boot.kannaHome, "work/alpha/kanna-app")
  const beta = await openProject(page, boot.kannaHome, "work/beta/kanna-app")
  const created = JSON.parse(await wsCommand(page, "stack", { type: "stack.create", title: "Fixture platform stack", projectIds: [projectId, beta] }))
  stackId = created.result?.stackId ?? ""
  await page.close()
  if (!projectId || !stackId || chatIdBySession.size !== sessionIds.length) throw new Error("fixture setup failed")
})

test.afterAll(async () => {
  await boot?.stop()
})

function pages(): Array<[name: string, path: string]> {
  return [["Home", "/"], ["Projects", "/projects"], ["Automations", "/automations"], ["Project", `/projects/${projectId}`], ["Stack", `/stacks/${stackId}`]]
}

for (const scheme of ["light", "dark"] as const) {
  for (const width of [1440, 390]) {
    test(`the workspace pages pass WCAG 2.1 AA checks at ${width} px in ${scheme} mode`, async ({ page }) => {
      if (!boot) throw new Error("boot failed")
      await page.emulateMedia({ colorScheme: scheme })
      await page.setViewportSize({ width, height: 900 })
      await page.goto(`${boot.baseUrl}/projects`)
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
      expect(await page.locator("html").evaluate((root) => root.classList.contains("dark"))).toBe(scheme === "dark")
      const failures: string[] = []
      for (const [name, path] of pages()) {
        await page.goto(`${boot.baseUrl}${path}`)
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
        const { violations } = await new AxeBuilder({ page }).withTags(WCAG_AA).analyze()
        for (const violation of violations) failures.push(`${name}: ${violation.id} on ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`)
      }
      expect(failures).toEqual(pages().flatMap(([name]) => KNOWN_VIOLATIONS_ON_EVERY_PAGE.map((violation) => `${name}: ${violation}`)))
    })
  }
}

test("767 px is a phone: one header, drawer closes on Escape and gives focus back; 768 px is a desktop tab strip", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 767, height: 900 })
  await page.goto(`${boot.baseUrl}/projects`)
  const menu = page.locator("[data-pane-tab-strip]").getByRole("button", { name: "Open sidebar" })
  await expect(page.locator("[data-active-destination]")).toHaveText("Projects")
  await expect(page.getByRole("tablist", { name: "Open tabs" })).toHaveCount(0)
  for (const control of [menu, page.getByRole("button", { name: /^Switch tab, \d+ open$/ })]) {
    const box = await control.boundingBox()
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44)
  }
  await menu.click()
  const workspace = page.getByRole("navigation", { name: "Workspace" })
  await expect(workspace).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(workspace).toBeHidden()
  await expect(menu).toBeFocused()

  await page.setViewportSize({ width: 768, height: 900 })
  await expect(page.getByRole("tablist", { name: "Open tabs" })).toBeVisible()
  await expect(page.locator("[data-active-destination]")).toHaveCount(0)
  await expect(page.getByRole("navigation", { name: "Workspace" })).toBeVisible()
})

const DUPLICATE_OWNERS = [["work/alpha/kanna-app", "kanna-app · alpha"], ["work/beta/kanna-app", "kanna-app · beta"], ["work/rallium", "rallium"]] as const

function chatOf(sessionId: string | undefined): string {
  const chatId = sessionId ? chatIdBySession.get(sessionId) : undefined
  if (!chatId) throw new Error(`no chat for fixture session ${sessionId}`)
  return chatId
}

function duplicateChat(owner: string): string {
  const index = DUPLICATE_OWNERS.findIndex(([, label]) => label === owner)
  return chatOf(duplicateTitleSessions()[index]?.id)
}

async function openChatWithRail(page: Page, width: number) {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${chatOf(fixtureSessions(0)[0]?.id)}`)
  await expect(page.getByRole("textbox", { name: "Chat input" })).toBeVisible()
  if (width < 768) await page.getByRole("button", { name: "Open sidebar" }).first().click()
  const sidebar = page.locator("[data-sidebar]").filter({ visible: true }).filter({ has: page.getByRole("navigation", { name: "Workspace" }) })
  await expect(sidebar.getByText(DUPLICATE_TITLE)).toHaveCount(DUPLICATE_OWNERS.length)
  return sidebar
}

async function buttonNames(scope: Locator): Promise<string[]> {
  const snapshot = await scope.ariaSnapshot()
  return snapshot.split("\n").flatMap((line) => {
    const match = /^\s*- '?button(?: "((?:[^"\\]|\\.)*)")?/.exec(line)
    return match ? [match[1] ?? ""] : []
  })
}

for (const scheme of ["light", "dark"] as const) {
  for (const width of [1440, 390]) {
    test(`an open chat with duplicate session titles in its rail passes WCAG 2.1 AA checks at ${width} px in ${scheme} mode${width < 768 ? " with the drawer open" : ""}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme })
      await openChatWithRail(page, width)
      const { violations } = await new AxeBuilder({ page }).withTags(WCAG_AA).analyze()
      expect(violations.map((violation) => `${violation.id} on ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`)).toEqual([])
    })
  }
}

for (const width of [1440, 900, 390]) {
  test(`every rail button in an open chat at ${width} px has a name, and each Fork and Archive names the session and project of its own row`, async ({ page }) => {
    const sidebar = await openChatWithRail(page, width)
    const names = await buttonNames(sidebar)
    expect(names.filter((name) => name.trim() === "")).toEqual([])
    const actions = names.filter((name) => /^(Fork|Archive) chat: /.test(name))
    expect(actions.length).toBeGreaterThanOrEqual(2 * DUPLICATE_OWNERS.length)
    expect(new Set(actions).size).toBe(actions.length)
    for (const [, owner] of DUPLICATE_OWNERS) {
      const row = sidebar.locator(`[data-chat-id="${duplicateChat(owner)}"]`)
      for (const action of ["Fork", "Archive"]) {
        await expect(row.getByRole("button", { name: `${action} chat: ${DUPLICATE_TITLE} (${owner})`, exact: true })).toHaveCount(1)
      }
    }
  })
}

test.describe("on a touch screen", () => {
  test.use({ hasTouch: true })

  test("keyboard and touch open and archive exactly the duplicate-titled session they name, and the open chat keeps its draft", async ({ page }) => {
    const home = chatOf(fixtureSessions(0)[0]?.id)
    const draft = "Draft kept while using the rail"
    const sidebar = await openChatWithRail(page, 1440)
    const workspace = page.getByRole("navigation", { name: "Workspace" })
    const composer = page.getByRole("textbox", { name: "Chat input" })
    await composer.click()
    await page.keyboard.type(draft)
    const row = (owner: string) => sidebar.locator(`[data-chat-id="${duplicateChat(owner)}"]`)
    const openButton = (owner: string) => row(owner).getByRole("button", { name: new RegExp(`^${DUPLICATE_TITLE} ${owner}`) })
    const homeButton = sidebar.locator(`[data-chat-id="${home}"]`).getByRole("button").first()

    await openButton("kanna-app · beta").focus()
    await page.keyboard.press("Enter")
    await expect(page).toHaveURL(new RegExp(`/chat/${duplicateChat("kanna-app · beta")}$`))
    await expect(composer).toBeFocused()

    await openButton("rallium").focus()
    await page.keyboard.press("Tab")
    await expect(page.locator(":focus")).toHaveAccessibleName(`Fork chat: ${DUPLICATE_TITLE} (rallium)`)
    await page.keyboard.press("Tab")
    const archiveRallium = row("rallium").getByRole("button", { name: `Archive chat: ${DUPLICATE_TITLE} (rallium)`, exact: true })
    await expect(archiveRallium).toBeFocused()
    await expect.poll(() => archiveRallium.evaluate((button) => getComputedStyle(button.parentElement ?? button).opacity)).toBe("1")
    await page.keyboard.press("Enter")
    await expect(row("rallium")).toHaveCount(0)
    await expect(row("kanna-app · alpha")).toHaveCount(1)
    await expect(row("kanna-app · beta")).toHaveCount(1)

    await homeButton.focus()
    await page.keyboard.press("Enter")
    await expect(page).toHaveURL(new RegExp(`/chat/${home}$`))
    await expect(composer).toHaveText(draft)

    await page.setViewportSize({ width: 390, height: 844 })
    const openSidebar = page.getByRole("button", { name: "Open sidebar" }).first()
    await openSidebar.tap()
    await openButton("kanna-app · alpha").tap()
    await expect(page).toHaveURL(new RegExp(`/chat/${duplicateChat("kanna-app · alpha")}$`))
    await expect(workspace).toBeHidden()

    await openSidebar.tap()
    await row("kanna-app · beta").getByRole("button", { name: `Archive chat: ${DUPLICATE_TITLE} (kanna-app · beta)`, exact: true }).tap()
    await expect(row("kanna-app · beta")).toHaveCount(0)
    await expect(row("kanna-app · alpha")).toHaveCount(1)
    if (!(await workspace.isVisible())) await openSidebar.tap()
    await homeButton.tap()
    await expect(page).toHaveURL(new RegExp(`/chat/${home}$`))
    await expect(composer).toHaveText(draft)
  })
})
