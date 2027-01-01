import { test, expect, type Page } from "@playwright/test"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

async function command(page: Page, id: string, body: object): Promise<Record<string, unknown>> {
  const envelope = JSON.parse(await wsCommand(page, id, body))
  if (envelope.type !== "ack") throw new Error(`${id} failed: ${JSON.stringify(envelope)}`)
  return envelope.result ?? {}
}

async function soundsPlayed(page: Page): Promise<number> {
  return page.evaluate(() => {
    const log: object = window
    return "__chatSounds" in log && Array.isArray(log.__chatSounds) ? log.__chatSounds.length : -1
  })
}

test("a server restart and reconnect replay no chat sound for replies already unread, and the next new reply sounds exactly once", async ({ page }) => {
  let boot: KannaBoot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) }, agent: "fixture" })
  try {
    await page.addInitScript(() => {
      const log: object = window
      Object.assign(log, { __chatSounds: [] })
      HTMLMediaElement.prototype.play = function play(this: HTMLMediaElement) {
        if ("__chatSounds" in log && Array.isArray(log.__chatSounds)) log.__chatSounds.push(this.src)
        return Promise.resolve()
      }
    })
    let socketsOpened = 0
    page.on("websocket", () => { socketsOpened += 1 })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`${boot.baseUrl}/projects`)
    await page.waitForSelector("[data-sidebar]", { state: "attached" })
    const projectId = String((await command(page, "open", { type: "project.open", localPath: join(boot.kannaHome, "work/alpha/kanna-app") })).projectId ?? "")
    const viewing = String((await command(page, "viewing", { type: "chat.create", projectId })).chatId ?? "")
    const first = String((await command(page, "first", { type: "chat.create", projectId })).chatId ?? "")
    const second = String((await command(page, "second", { type: "chat.create", projectId })).chatId ?? "")
    await page.goto(`${boot.baseUrl}/chat/${viewing}`)
    await expect(page.getByRole("textbox", { name: "Session input" })).toBeVisible()
    expect(await soundsPlayed(page)).toBe(0)

    await command(page, "send-first", { type: "chat.send", chatId: first, content: "Summarize the release notes" })
    await expect.poll(() => soundsPlayed(page)).toBe(1)
    await expect(page).toHaveTitle(/^\[1\] /)

    for (let restart = 0; restart < 2; restart += 1) {
      const socketsBefore = socketsOpened
      boot = await boot.restart({ agent: "fixture" })
      await expect.poll(() => socketsOpened).toBeGreaterThan(socketsBefore)
      await expect(page.getByRole("status").filter({ hasText: "Reconnecting to Kanna" })).toHaveCount(0, { timeout: 30_000 })
      await expect(page.getByRole("textbox", { name: "Session input" })).toBeVisible()
      const probeTitle = `Reconnect probe ${String(restart + 1)}`
      await command(page, `probe-${String(restart)}`, { type: "chat.rename", chatId: viewing, title: probeTitle })
      await expect(page.locator("[data-sidebar]").getByText(probeTitle)).toBeVisible()
      await expect(page).toHaveTitle(/^\[1\] /)
      expect(await soundsPlayed(page)).toBe(1)
    }

    await command(page, "send-second", { type: "chat.send", chatId: second, content: "Draft the migration checklist" })
    await expect.poll(() => soundsPlayed(page)).toBe(2)
    await expect(page).toHaveTitle(/^\[2\] /)
    const sources = await page.evaluate(() => {
      const log: object = window
      return "__chatSounds" in log && Array.isArray(log.__chatSounds) ? log.__chatSounds.map(String) : []
    })
    expect(sources.every((source) => source.includes("/chat-sounds/"))).toBe(true)
  } finally {
    await boot.stop()
  }
})
