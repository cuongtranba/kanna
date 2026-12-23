import { test, expect, type Locator, type Page } from "@playwright/test"
import AxeBuilder from "@axe-core/playwright"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { HOLD_MARK, PLAN_MARK } from "#e2e/fixture-agent/index.ts"
import { FIXTURE_PROJECTS, fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

const PROJECT = FIXTURE_PROJECTS[0]
const [WAITING, RUNNING, IDLE] = fixtureSessions(0).filter((session) => session.project === PROJECT).map((session) => session.title)

let boot: KannaBoot | undefined

test.afterAll(async () => {
  await boot?.stop()
})

async function contrastFailuresWhileHovered(page: Page, row: Locator): Promise<string[]> {
  const resting = await row.evaluate((element) => getComputedStyle(element).backgroundColor)
  await row.hover()
  const hoverFill = await page.evaluate(() => {
    const probe = document.createElement("div")
    probe.style.backgroundColor = "var(--hover)"
    document.body.append(probe)
    const color = getComputedStyle(probe).backgroundColor
    probe.remove()
    return color
  })
  expect(resting).not.toBe(hoverFill)
  await expect(row).toHaveCSS("background-color", hoverFill)
  const { violations } = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze()
  return violations.flatMap((violation) => violation.nodes.map((node) => `${node.html} ${node.failureSummary ?? ""}`))
}

test("regression: the status of a waiting, running or idle session stays readable at WCAG AA while its row is hovered in light mode, on the project page, in search and in the attention queue", async ({ page }) => {
  boot = await bootKanna({ agent: "fixture", seed: async (home) => { await seedWorkspace(home, 0) } })
  await page.emulateMedia({ colorScheme: "light" })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/projects`)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const sessions = fixtureSessions(0)
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: sessions.map((session) => session.id) }))
  const results: Array<{ chatId?: string }> = imported.result?.results ?? []
  const chatOf = (title: string | undefined) => results[sessions.findIndex((session) => session.title === title)]?.chatId
  await wsCommand(page, "wait", { type: "chat.send", chatId: chatOf(WAITING), content: `${PLAN_MARK} wait for me`, provider: "claude" })
  await wsCommand(page, "run", { type: "chat.send", chatId: chatOf(RUNNING), content: `${HOLD_MARK} keep running`, provider: "claude" })
  const opened = JSON.parse(await wsCommand(page, "open", { type: "project.open", localPath: join(boot.kannaHome, PROJECT) }))

  await page.goto(`${boot.baseUrl}/projects/${opened.result?.projectId}`)
  for (const [title, status] of [[WAITING, "Needs you"], [RUNNING, "Running"], [IDLE, "Idle"]] as const) {
    const row = page.locator("[data-session-row]").filter({ hasText: title }).filter({ hasText: status }).first()
    await expect(row).toBeVisible()
    expect.soft(await contrastFailuresWhileHovered(page, row), `${status} on the project page`).toEqual([])
  }

  await page.getByRole("button", { name: "Attention queue" }).filter({ visible: true }).first().click()
  const queue = page.getByRole("dialog", { name: "Needs you" })
  expect.soft(await contrastFailuresWhileHovered(page, queue.getByRole("button", { name: new RegExp(WAITING ?? "") })), "attention queue").toEqual([])
  await page.keyboard.press("Escape")
  await expect(queue).toBeHidden()

  await page.keyboard.press("ControlOrMeta+k")
  const option = page.getByRole("option").filter({ hasText: IDLE }).filter({ hasText: "Idle" }).first()
  await expect(option).toBeVisible()
  expect.soft(await contrastFailuresWhileHovered(page, option), "search").toEqual([])
})
