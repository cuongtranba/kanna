import { test, expect, type Page } from "@playwright/test"
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { bootKanna } from "#e2e/boot.ts"
import { fixtureAgentPrompts } from "#e2e/fixture-agent/index.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { takesTapsAtEdges, type HitArea } from "#e2e/touch-target.ts"
import { wsCommand } from "#e2e/ws-command.ts"

function composer(page: Page) {
  return page.getByRole("region", { name: "Start a session" }).getByRole("textbox", { name: "What should the session do?" })
}

async function openProject(page: Page, path: string, activate: "click" | "tap") {
  const row = page.locator('[data-directory-result^="project:"]').filter({ hasText: path })
  if (activate === "tap") await row.tap()
  else await row.click()
  await expect(page.getByRole("navigation", { name: "Breadcrumb" }).locator('[aria-current="page"]')).toBeVisible()
}

async function showSection(page: Page, name: "Overview" | "Sessions" | "Changes", activate: "click" | "tap") {
  const button = page.getByRole("navigation", { name: "Project sections" }).getByRole("button", { name })
  if (activate === "tap") await button.tap()
  else await button.click()
  await expect(button).toHaveAttribute("aria-current", "page")
}

async function createdChatProjects(home: string): Promise<string[]> {
  const log = await readFile(join(home, ".kanna", "data", "chats.jsonl"), "utf8").catch(() => "")
  return log.split("\n").filter((line: string) => line.includes('"type":"chat_created"')).map((line: string) => String(JSON.parse(line).projectId ?? ""))
}

async function projectIdOf(page: Page, path: string): Promise<string> {
  const row = page.locator('[data-directory-result^="project:"]').filter({ hasText: path })
  return (await row.getAttribute("data-directory-result"))?.replace("project:", "") ?? ""
}

test("Start and send, by keyboard and by touch, starts the session in its own same-named project exactly once, while the header New session creates and sends nothing", async ({ browser }) => {
  test.setTimeout(120_000)
  const sender = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) }, agent: "fixture" })
  try {
    const desk = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    await desk.goto(sender.baseUrl)
    await desk.waitForSelector("[data-sidebar]", { state: "attached" })
    const sessions = fixtureSessions(0)
    const imported = JSON.parse(await wsCommand(desk, "import", { type: "sessions.importClaudeSession", sessionIds: sessions.map((session) => session.id) }))
    expect(imported.result?.results ?? []).toHaveLength(sessions.length)
    await desk.goto(`${sender.baseUrl}/projects`)
    const betaId = await projectIdOf(desk, "~/work/beta/kanna-app")
    const alphaId = await projectIdOf(desk, "~/work/alpha/kanna-app")
    expect(betaId).not.toBe("")
    expect(alphaId).not.toBe(betaId)
    const before = await createdChatProjects(sender.kannaHome)
    const promptsBefore = (await fixtureAgentPrompts(sender.kannaHome)).length

    await openProject(desk, "~/work/beta/kanna-app", "click")
    await composer(desk).fill("Beta keyboard send")
    await showSection(desk, "Sessions", "click")
    const header = desk.locator("[data-project-new-session]")
    await expect(header).toHaveAccessibleName("New session")
    await header.focus()
    await desk.keyboard.press("Enter")
    await expect(composer(desk)).toBeFocused()
    await expect(composer(desk)).toHaveText("Beta keyboard send")
    expect(await createdChatProjects(sender.kannaHome)).toEqual(before)
    const region = desk.getByRole("region", { name: "Start a session" })
    await expect(region.getByRole("button", { name: "New session" })).toHaveCount(0)
    await desk.keyboard.press("Tab")
    await expect(region.getByRole("button", { name: "Add attachment" })).toBeFocused()
    const settings = region.locator('button[aria-haspopup="dialog"]:visible')
    await expect(settings).not.toHaveCount(0)
    for (const setting of await settings.all()) {
      await desk.keyboard.press("Tab")
      await expect(setting).toBeFocused()
    }
    await desk.keyboard.press("Tab")
    await expect(region.getByRole("button", { name: /^Dictate/ })).toBeFocused()
    await desk.keyboard.press("Tab")
    await expect(region.getByRole("button", { name: "Start and send", exact: true })).toBeFocused()
    await desk.keyboard.press("Enter")
    await expect(desk).toHaveURL(/\/chat\//)
    await expect(desk.getByText("Fixture agent reply: Beta keyboard send")).toBeVisible({ timeout: 30_000 })
    expect(await createdChatProjects(sender.kannaHome)).toEqual([...before, betaId])
    await desk.close()

    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
    const phone = await context.newPage()
    await phone.goto(`${sender.baseUrl}/projects`)
    await openProject(phone, "~/work/alpha/kanna-app", "tap")
    const phoneRegion = phone.getByRole("region", { name: "Start a session" })
    await expect(phoneRegion.getByRole("button", { name: "Create empty session", exact: true })).toBeVisible()
    await composer(phone).fill("Alpha touch send")
    await phone.locator("[data-project-new-session]").tap()
    expect(await createdChatProjects(sender.kannaHome)).toEqual([...before, betaId])
    await phoneRegion.getByRole("button", { name: "Start and send", exact: true }).tap()
    await expect(phone).toHaveURL(/\/chat\//)
    await expect(phone.getByText("Fixture agent reply: Alpha touch send")).toBeVisible({ timeout: 30_000 })
    expect(await createdChatProjects(sender.kannaHome)).toEqual([...before, betaId, alphaId])
    const sent = (await fixtureAgentPrompts(sender.kannaHome)).slice(promptsBefore)
    expect(sent.filter((prompt) => prompt === "Beta keyboard send")).toHaveLength(1)
    expect(sent.filter((prompt) => prompt === "Alpha touch send")).toHaveLength(1)
    await context.close()
  } finally {
    await sender.stop()
  }
})

test("by keyboard the rail's New session inside a project explains that nothing runs until you send and creates one empty chat in that project without sending anything", async ({ browser }) => {
  test.setTimeout(120_000)
  const kanna = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) }, agent: "fixture" })
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    await page.goto(kanna.baseUrl)
    await page.waitForSelector("[data-sidebar]", { state: "attached" })
    const sessions = fixtureSessions(0)
    const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: sessions.map((session) => session.id) }))
    expect(imported.result?.results ?? []).toHaveLength(sessions.length)
    await page.goto(`${kanna.baseUrl}/projects`)
    const alphaId = await projectIdOf(page, "~/work/alpha/kanna-app")
    expect(alphaId).not.toBe("")
    const before = await createdChatProjects(kanna.kannaHome)
    const promptsBefore = (await fixtureAgentPrompts(kanna.kannaHome)).length
    await openProject(page, "~/work/alpha/kanna-app", "click")
    const workspace = page.getByRole("navigation", { name: "Workspace" })
    const rail = workspace.getByRole("button", { name: /^New session in / })
    await expect(rail).toHaveCount(1)
    await expect(rail).toContainText("New session")
    await workspace.getByRole("button", { name: /^Search/ }).press("Shift+Tab")
    await expect(rail).toBeFocused()
    await expect(page.getByRole("tooltip")).toContainText("Nothing runs until you send.")
    await expect(rail).toHaveAccessibleDescription(/Nothing runs until you send\./)
    await page.keyboard.press("Enter")
    await expect(page).toHaveURL(/\/chat\//)
    await expect.poll(() => createdChatProjects(kanna.kannaHome)).toEqual([...before, alphaId])
    expect((await fixtureAgentPrompts(kanna.kannaHome)).length).toBe(promptsBefore)
    await page.close()
  } finally {
    await kanna.stop()
  }
})

test("on a phone at 390 and 320 px the Start composer's attach, project, settings, dictate and send controls share one row and each take taps across at least 44 px inside the card without covering each other", async ({ browser }) => {
  test.setTimeout(120_000)
  const kanna = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) }, agent: "fixture" })
  try {
    for (const width of [390, 320]) {
      const context = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: true, isMobile: true })
      const page = await context.newPage()
      await page.goto(kanna.baseUrl)
      await page.waitForSelector("[data-sidebar]", { state: "attached" })
      if (width === 390) {
        const sessions = fixtureSessions(0)
        const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: sessions.map((session) => session.id) }))
        expect(imported.result?.results ?? []).toHaveLength(sessions.length)
      }
      await page.goto(kanna.baseUrl)
      const region = page.getByRole("region", { name: "Start a session" })
      const project = region.getByRole("combobox", { name: "Project for the new session" })
      await project.selectOption({ index: 1 })
      const controls = [
        region.getByRole("button", { name: "Add attachment" }),
        project,
        region.locator('button[aria-haspopup="dialog"]:visible'),
        region.getByRole("button", { name: /^Dictate/ }),
        region.getByRole("button", { name: "Create empty session", exact: true }),
      ]
      const card = await region.locator(":scope > div").first().boundingBox()
      if (card === null) throw new Error("the Start composer card has no box")
      const areas: HitArea[] = []
      for (const control of controls) {
        await expect(control).toBeVisible()
        const area = await takesTapsAtEdges(control)
        expect(area.left, `${width} px left edge`).toBeGreaterThanOrEqual(card.x)
        expect(area.right, `${width} px right edge`).toBeLessThanOrEqual(card.x + card.width)
        areas.push(area)
      }
      const middles = areas.map((area) => (area.top + area.bottom) / 2)
      expect(Math.max(...middles) - Math.min(...middles), `${width} px controls leave their row`).toBeLessThanOrEqual(2)
      for (const [index, area] of areas.entries()) {
        for (const other of areas.slice(index + 1)) {
          const overlapX = Math.min(area.right, other.right) - Math.max(area.left, other.left)
          const overlapY = Math.min(area.bottom, other.bottom) - Math.max(area.top, other.top)
          expect(Math.min(overlapX, overlapY), `${width} px controls ${index} and ${areas.indexOf(other)} overlap`).toBeLessThanOrEqual(0)
        }
      }
      await context.close()
    }
  } finally {
    await kanna.stop()
  }
})

test("regression: the Start composer names the provider and model in one picker and keeps every setting on one row, at desktop widths and folded on a phone", async ({ browser }) => {
  test.setTimeout(120_000)
  const kanna = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) }, agent: "fixture" })
  try {
    const seeder = await browser.newPage()
    await seeder.goto(kanna.baseUrl)
    await seeder.waitForSelector("[data-sidebar]", { state: "attached" })
    const imported = JSON.parse(await wsCommand(seeder, "import", { type: "sessions.importClaudeSession", sessionIds: fixtureSessions(0).map((session) => session.id) }))
    expect(imported.result?.results ?? []).toHaveLength(fixtureSessions(0).length)
    await seeder.close()
    for (const width of [1440, 1200]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } })
      await page.goto(kanna.baseUrl)
      await page.waitForSelector("[data-sidebar]", { state: "attached" })
      await page.goto(kanna.baseUrl)
      const region = page.getByRole("region", { name: "Start a session" })
      await region.getByRole("button", { name: /, Claude Code$/ }).click()
      await page.getByRole("group", { name: "Model" }).getByRole("button", { name: /^Sonnet 4\.6/ }).click()
      const settings = region.locator('button[aria-haspopup="dialog"]:visible')
      await expect(settings).toHaveCount(4)
      await expect(settings.first()).toHaveAccessibleName("Sonnet 4.6, Claude Code")
      const boxes = await Promise.all([...await settings.all(), region.getByRole("button", { name: "Add attachment" })].map(async (control) => {
        const box = await control.boundingBox()
        if (box === null) throw new Error("a composer control has no box")
        return box.y + box.height / 2
      }))
      expect(Math.max(...boxes) - Math.min(...boxes), `${width} px settings leave their row`).toBeLessThanOrEqual(2)
      await page.close()
    }
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
    const phone = await context.newPage()
    await phone.goto(kanna.baseUrl)
    await phone.waitForSelector("[data-sidebar]", { state: "attached" })
    await phone.goto(kanna.baseUrl)
    const folded = phone.getByRole("region", { name: "Start a session" }).getByRole("button", { name: /, Claude Code, session settings$/ })
    await expect(folded).toContainText("Opus 5.5")
    await folded.tap()
    await phone.getByRole("dialog", { name: "Session settings" }).getByRole("button", { name: "Opus 5.5, Claude Code" }).tap()
    await phone.getByRole("group", { name: "Provider" }).getByRole("button", { name: /^Codex/ }).tap()
    await expect(phone.getByRole("dialog", { name: "Session settings" }).getByRole("button", { name: /, Codex$/ })).toBeVisible()
    await context.close()
  } finally {
    await kanna.stop()
  }
})
