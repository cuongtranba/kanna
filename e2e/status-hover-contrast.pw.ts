import { test, expect, type Page } from "@playwright/test"
import AxeBuilder from "@axe-core/playwright"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { HOLD_MARK, PLAN_MARK } from "#e2e/fixture-agent/index.ts"
import { FIXTURE_PROJECTS, fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

const PROJECT = FIXTURE_PROJECTS[0]

let boot: KannaBoot | undefined

test.afterAll(async () => {
  await boot?.stop()
})

async function expectReadableStatusWhileHovered(page: Page, rowSelector: string, status: string, place: string) {
  const row = page.locator(rowSelector)
  await expect(row).toHaveCount(1)
  await expect(row.getByText(status, { exact: true })).toBeVisible()
  const hoverFill = await page.evaluate(() => {
    const probe = document.createElement("div")
    probe.style.backgroundColor = "var(--hover)"
    document.body.append(probe)
    const color = getComputedStyle(probe).backgroundColor
    probe.remove()
    return color
  })
  await page.mouse.move(0, 0)
  await expect(row).not.toHaveCSS("background-color", hoverFill)
  await row.hover()
  await expect(row).toHaveCSS("background-color", hoverFill)
  await expect(row.getByText(status, { exact: true })).toBeVisible()
  const { violations, incomplete, passes } = await new AxeBuilder({ page }).include(rowSelector).withRules(["color-contrast"]).analyze()
  const unproven = [...violations, ...incomplete].flatMap((result) => result.nodes.map((node) => `${node.html} ${node.failureSummary ?? ""}`))
  expect.soft(unproven, `${status}: ${place}`).toEqual([])
  if (unproven.length === 0) expect(passes.flatMap((result) => result.nodes).length).toBeGreaterThan(0)
}

test("regression: the status of a waiting, running or idle session stays readable at WCAG AA in light mode while its row or count is hovered, on the project page, in search and in the notification center", async ({ page }) => {
  boot = await bootKanna({ agent: "fixture", seed: async (home) => { await seedWorkspace(home, 0) } })
  await page.emulateMedia({ colorScheme: "light" })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/projects`)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const sessions = fixtureSessions(0)
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: sessions.map((session) => session.id) }))
  const results: Array<{ chatId?: string }> = imported.result?.results ?? []
  const [waiting, running, idle] = sessions.flatMap((session, index) => (session.project === PROJECT ? [results[index]?.chatId ?? ""] : []))
  await wsCommand(page, "wait", { type: "chat.send", chatId: waiting, content: `${PLAN_MARK} wait for me`, provider: "claude" })
  await wsCommand(page, "run", { type: "chat.send", chatId: running, content: `${HOLD_MARK} keep running`, provider: "claude" })
  const opened = JSON.parse(await wsCommand(page, "open", { type: "project.open", localPath: join(boot.kannaHome, PROJECT) }))

  await page.goto(`${boot.baseUrl}/projects/${opened.result?.projectId}`)
  for (const [chatId, filter, status] of [[waiting, "needs_you", "Needs you"], [running, "running", "Running"], [idle, "idle", "Idle"]]) {
    await expect(page.locator(`[data-status-count="${filter}"]`)).toHaveText(`${status}1`)
    await expectReadableStatusWhileHovered(page, `[data-status-count="${filter}"]`, status ?? "", "count on the project page")
    await expectReadableStatusWhileHovered(page, `[data-session-row="${chatId}"]`, status ?? "", "row on the project page")
  }

  await page.getByRole("button", { name: "Notifications", exact: true }).filter({ visible: true }).first().click()
  await expectReadableStatusWhileHovered(page, `[data-notice-id="chat:${waiting}:needs-you"]`, "Needs you", "notification center")
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog", { name: "Notifications" })).toBeHidden()

  await page.keyboard.press("ControlOrMeta+k")
  await page.getByRole("combobox").fill("Investigate reconnect")
  await expectReadableStatusWhileHovered(page, `[role="option"][id*="${idle}"]`, "Idle", "search")
})
