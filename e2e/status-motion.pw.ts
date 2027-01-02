import { test, expect, type Locator } from "@playwright/test"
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

async function expectMotion(scope: Locator, moving: boolean, place: string) {
  await expect(scope, place).toHaveCount(1)
  await expect.poll(() => scope.evaluate((node) =>
    node.getAnimations({ subtree: true }).some((animation) => animation.playState === "running" && animation.effect?.getComputedTiming().iterations === Infinity)), { message: place }).toBe(moving)
}

test("a session's status icon moves while it runs or needs you, rests when it is idle or its count is zero, and never moves under reduced motion", async ({ page }) => {
  boot = await bootKanna({ agent: "fixture", seed: async (home) => { await seedWorkspace(home, 0) } })
  await page.emulateMedia({ reducedMotion: "no-preference" })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/projects`)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const sessions = fixtureSessions(0)
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: sessions.map((session) => session.id) }))
  const results: Array<{ chatId?: string }> = imported.result?.results ?? []
  const [waiting, running, idle] = sessions.flatMap((session, index) => (session.project === PROJECT ? [results[index]?.chatId ?? ""] : []))
  const opened = JSON.parse(await wsCommand(page, "open", { type: "project.open", localPath: join(boot.kannaHome, PROJECT) }))
  await page.goto(`${boot.baseUrl}/projects/${opened.result?.projectId}`)

  const count = (filter: string) => page.locator(`[data-status-count="${filter}"]`)
  await expect(count("running")).toHaveText("Running0")
  await expectMotion(count("running"), false, "Running count at zero")

  await wsCommand(page, "pin", { type: "chat.setPin", chatId: running, pinned: true })
  await expectMotion(page.getByRole("button", { name: "Notifications", exact: true }).filter({ visible: true }), false, "bell with nothing waiting")

  await wsCommand(page, "wait", { type: "chat.send", chatId: waiting, content: `${PLAN_MARK} wait for me`, provider: "claude" })
  await wsCommand(page, "run", { type: "chat.send", chatId: running, content: `${HOLD_MARK} keep running`, provider: "claude" })
  await expect(count("running")).toHaveText("Running1")
  await expect(count("needs_you")).toHaveText("Needs you1")

  const places = [
    [count("running"), true, "Running count"],
    [page.locator(`[data-session-row="${running}"]`), true, "running row"],
    [page.locator(`[data-session-row="${waiting}"]`), true, "waiting row"],
    [page.locator(`[data-session-row="${idle}"]`), false, "idle row"],
    [page.locator(`[data-sidebar] [data-chat-id="${running}"]`), true, "pinned running sidebar row"],
    [page.locator(`[data-sidebar] [data-chat-id="${idle}"]`), false, "idle sidebar row"],
    [page.getByRole("button", { name: "Notifications", exact: true }).filter({ visible: true }), true, "bell with a session waiting"],
  ] as const
  for (const [scope, moving, place] of places) await expectMotion(scope, moving, place)

  await page.emulateMedia({ reducedMotion: "reduce" })
  for (const [scope, , place] of places) await expectMotion(scope, false, `${place} under reduced motion`)

  await page.emulateMedia({ reducedMotion: "no-preference" })
  for (const [chatId, name] of [[running, "Running"], [waiting, "Needs you"]] as const) {
    await page.goto(`${boot.baseUrl}/chat/${chatId}`)
    const sessionHeader = page.locator("header").filter({ has: page.getByRole("navigation", { name: "Session views" }) }).filter({ visible: true })
    await expectMotion(sessionHeader.getByRole("img", { name, exact: true }), true, `${name} session header`)
    await expectMotion(page.locator("[data-session-status]").filter({ visible: true }), true, `${name} top bar`)
    await expectMotion(page.locator('[role="tab"][aria-selected="true"]').locator("[data-tab-status]"), true, `${name} tab`)
  }
})
