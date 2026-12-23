import { test, expect, type Page } from "@playwright/test"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

const SESSIONS = fixtureSessions(0)

let boot: KannaBoot | undefined
let stackId = ""

test.describe.configure({ mode: "serial" })

async function projectIdFor(page: Page, home: string, relative: string): Promise<string> {
  const opened = JSON.parse(await wsCommand(page, `open-${relative}`, { type: "project.open", localPath: join(home, relative) }))
  const projectId: string = opened.result?.projectId ?? ""
  if (!projectId) throw new Error(`project.open failed: ${JSON.stringify(opened)}`)
  return projectId
}

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) } })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: SESSIONS.map((session) => session.id) })
  const alpha = await projectIdFor(page, boot.kannaHome, "work/alpha/kanna-app")
  const beta = await projectIdFor(page, boot.kannaHome, "work/beta/kanna-app")
  const created = JSON.parse(await wsCommand(page, "stack", { type: "stack.create", title: "Fixture platform stack", projectIds: [alpha, beta] }))
  stackId = created.result?.stackId ?? ""
  await page.close()
  if (!stackId) throw new Error(`stack.create failed: ${JSON.stringify(created)}`)
})

test.afterAll(async () => {
  await boot?.stop()
})

function results(page: Page) {
  return page.locator("[data-directory-result]")
}

test("on a phone the Projects directory is searched and opened from the keyboard, telling same-named repositories apart by path", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`${boot.baseUrl}/projects`)
  const search = page.getByRole("searchbox", { name: "Search projects, stacks and folders" })
  await expect(search).toBeVisible()
  await expect(page.locator('[data-directory-result^="project:"]').filter({ hasText: "kanna-app · alpha" })).toHaveCount(1)
  await expect(page.locator('[data-directory-result^="project:"]').filter({ hasText: "kanna-app · beta" })).toHaveCount(1)
  await search.focus()
  await page.keyboard.type("beta/kanna")
  await expect(results(page)).toHaveCount(1)
  await expect(results(page).first()).toContainText("kanna-app · beta")
  await page.keyboard.press("ArrowDown")
  await expect(results(page).first()).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(/\/projects\/[^/]+$/)
  await expect(page.locator("[data-active-destination]")).toHaveText("kanna-app · beta")
})

test("the directory search walks a long result list with the arrow keys and Escape restores everything", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/projects`)
  const search = page.getByRole("searchbox", { name: "Search projects, stacks and folders" })
  await search.fill("")
  await search.focus()
  const total = await results(page).count()
  expect(total).toBeGreaterThan(2)
  for (let step = 0; step < total + 3; step += 1) await page.keyboard.press("ArrowDown")
  await expect(results(page).last()).toBeFocused()
  for (let step = 0; step < total - 1; step += 1) await page.keyboard.press("ArrowUp")
  await expect(results(page).first()).toBeFocused()
  await search.focus()
  await page.keyboard.type("Fixture platform")
  await expect(results(page)).toHaveCount(1)
  await page.keyboard.press("Escape")
  await expect(search).toHaveValue("")
  await expect(results(page)).toHaveCount(total)
})

test("while the server is unreachable the directory and a stack keep what they last showed and offer no changes", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/stacks/${stackId}`)
  await expect(page.getByRole("heading", { name: "Fixture platform stack", level: 1 })).toBeVisible()
  await page.goto(`${boot.baseUrl}/projects`)
  await expect(results(page).filter({ hasText: "Fixture platform stack" })).toHaveCount(1)
  const before = await results(page).count()

  await boot.stop()

  await expect(page.getByRole("status").filter({ hasText: "Reconnecting to Kanna" })).toBeVisible({ timeout: 15_000 })
  await expect(results(page)).toHaveCount(before)
  for (const name of ["New project", "New stack", "Import Claude sessions"]) {
    await expect(page.getByRole("button", { name, exact: true })).toBeDisabled()
  }
  await results(page).filter({ hasText: "Fixture platform stack" }).click()
  await expect(page.getByRole("heading", { name: "Fixture platform stack", level: 1 })).toBeVisible()
  await expect(page.getByRole("button", { name: "kanna-app · alpha", exact: true })).toBeVisible()
  await expect(page.getByRole("status").filter({ hasText: "Reconnecting to Kanna" })).toBeVisible()
})
