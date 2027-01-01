import { test, expect, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

const TYPING_TITLE = "Review sidebar layout for the session rail"
const WAITING_TITLE = "Audit focus rings in dialogs"
const DRAFT = "Draft kept while another session starts waiting"

let boot: KannaBoot | undefined
const chatIds = new Map<string, string>()

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ agent: "fixture", seed: async (home) => { await seedWorkspace(home, 0) } })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl + "/projects")
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const sessions = fixtureSessions(0)
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: sessions.map((session) => session.id) }))
  const results: Array<{ chatId?: string }> = imported.result?.results ?? []
  sessions.forEach((session, index) => chatIds.set(session.title, results[index]?.chatId ?? ""))
  await page.close()
})

test.afterAll(async () => {
  await boot?.stop()
})

function chatOf(title: string): string {
  const id = chatIds.get(title)
  if (!id) throw new Error("fixture session missing: " + title)
  return id
}

async function composerValue(page: Page): Promise<{ focused: boolean; value: string }> {
  return await page.getByRole("textbox", { name: "Session input" }).first().evaluate((el) => ({ focused: el === document.activeElement, value: el instanceof HTMLElement ? el.innerText.trim() : "" }))
}

test("a session that starts waiting while another is being typed in opens one background tab, keeps the draft and focus where they were, and Needs you opens that session", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(boot.baseUrl + "/chat/" + chatOf(TYPING_TITLE))
  const composer = page.getByRole("textbox", { name: "Session input" }).first()
  await composer.click()
  await composer.pressSequentially(DRAFT)

  await wsCommand(page, "wait", { type: "chat.send", chatId: chatOf(WAITING_TITLE), content: "[plan] waiting while the other session is typed in", provider: "claude" })

  const waitingTab = page.getByRole("tab", { name: new RegExp(WAITING_TITLE) })
  await expect(waitingTab).toHaveCount(1)
  await expect(waitingTab).toHaveAttribute("aria-selected", "false")
  await expect(page.getByRole("tab", { name: new RegExp(TYPING_TITLE) })).toHaveAttribute("aria-selected", "true")
  await expect(page).toHaveURL(new RegExp("/chat/" + chatOf(TYPING_TITLE) + "$"))
  expect(await composerValue(page)).toEqual({ focused: true, value: DRAFT })

  const queue = page.getByRole("button", { name: "Notifications", exact: true }).filter({ visible: true }).first()
  await queue.focus()
  await page.keyboard.press("Enter")
  const dialog = page.getByRole("dialog", { name: "Notifications" })
  await expect(dialog).toBeVisible()
  const row = dialog.getByRole("button", { name: new RegExp(WAITING_TITLE) })
  await expect(row).toHaveCount(1)
  await row.focus()
  await page.keyboard.press("Enter")

  await expect(dialog).toBeHidden()
  await expect(page).toHaveURL(new RegExp("/chat/" + chatOf(WAITING_TITLE) + "$"))
  await expect(page.getByRole("tab", { name: new RegExp(WAITING_TITLE) })).toHaveCount(1)
  await expect(page.getByRole("tab", { name: new RegExp(WAITING_TITLE) })).toHaveAttribute("aria-selected", "true")

  await page.getByRole("tab", { name: new RegExp(TYPING_TITLE) }).click()
  await expect(page).toHaveURL(new RegExp("/chat/" + chatOf(TYPING_TITLE) + "$"))
  await expect(page.getByRole("textbox", { name: "Session input" }).first()).toHaveText(DRAFT)
})

test("regression: on a session page the header bell keeps its count but drops its Needs you label until the header is wide, so the project name and branch keep their room", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  const waiting = chatOf("Review sidebar spacing on mobile")
  await page.goto(boot.baseUrl + "/chat/" + waiting)
  await wsCommand(page, "wait-again", { type: "chat.send", chatId: waiting, content: "[plan] waiting for the bell", provider: "claude" })
  const bell = page.getByRole("button", { name: "Notifications", exact: true }).filter({ visible: true }).first()
  await expect(bell).toContainText("need you")
  const label = bell.getByText("Needs you", { exact: true })
  for (const width of [651, 768, 800, 801, 1001]) {
    await page.setViewportSize({ width, height: 800 })
    await expect(label, "label at " + String(width)).toBeHidden()
    const box = await bell.boundingBox()
    if (!box) throw new Error("the bell has no box at " + String(width))
    expect(box.x + box.width, "right edge at " + String(width)).toBeLessThanOrEqual(width)
  }
  await page.setViewportSize({ width: 1920, height: 1080 })
  await expect(label).toBeVisible()
})

test("opening a session closes the device notification of that session and leaves the others", async ({ context, page }) => {
  if (!boot) throw new Error("boot failed")
  await context.grantPermissions(["notifications"], { origin: boot.baseUrl })
  await page.goto(boot.baseUrl + "/chat/" + chatOf(TYPING_TITLE))
  await expect(page.getByRole("textbox", { name: "Session input" }).first()).toBeVisible()
  const opened = "/chat/" + chatOf(WAITING_TITLE)
  await page.evaluate(async (paths) => {
    await navigator.serviceWorker.register("/sw.js")
    const registration = await navigator.serviceWorker.ready
    for (const chatUrl of paths) await registration.showNotification("Kanna", { tag: chatUrl, data: { chatUrl } })
  }, [opened, "/inbox/other"])
  const shown = async () => await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready
    return (await registration.getNotifications()).map((notification) => notification.tag).sort()
  })
  expect(await shown()).toEqual([opened, "/inbox/other"])

  await page.goto(boot.baseUrl + opened)

  await expect.poll(shown).toEqual(["/inbox/other"])
})
