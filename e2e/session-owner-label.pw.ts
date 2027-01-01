import { test, expect, type Locator, type Page } from "@playwright/test"
import { mkdir } from "node:fs/promises"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureSessions, seedWorkspace, type FixtureSession } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

const SHARED_TITLE = "Tidy the release checklist"
const WORK_PROJECT = "work/kanna"
const PERSONAL_PROJECT = "personal/kanna"
const WORK_LABEL = "kanna · work"
const PERSONAL_LABEL = "kanna · personal"
const SAME_NAMED_SESSIONS: FixtureSession[] = [
  { id: "5e5510aa-0000-4000-8000-0000000c0001", project: WORK_PROJECT, title: SHARED_TITLE, ageMs: 60_000 },
  { id: "5e5510aa-0000-4000-8000-0000000c0002", project: PERSONAL_PROJECT, title: SHARED_TITLE, ageMs: 90_000 },
]

let boot: KannaBoot

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({
    agent: "disabled",
    seed: async (home) => {
      for (const project of [WORK_PROJECT, PERSONAL_PROJECT]) await mkdir(join(home, project), { recursive: true })
      await seedWorkspace(home, 0, Date.now(), SAME_NAMED_SESSIONS)
    },
  })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const sessions = [...fixtureSessions(0), ...SAME_NAMED_SESSIONS]
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: sessions.map((session) => session.id) }))
  expect(imported.result?.results ?? []).toHaveLength(sessions.length)
  await page.close()
})

test.afterAll(async () => {
  await boot?.stop()
})

function recentSessions(page: Page) {
  return page.getByRole("region", { name: "Recent sessions" })
}

function sessionRow(page: Page, ownerLabel: string) {
  return recentSessions(page)
    .locator("[data-chat-id]")
    .filter({ hasText: SHARED_TITLE })
    .filter({ has: page.locator("[data-row-owner]", { hasText: ownerLabel }) })
}

function rowButton(row: Locator) {
  return row.locator("button").first()
}

function composer(page: Page) {
  return page.getByRole("textbox", { name: "Session input" })
}

function breadcrumbs(page: Page) {
  return page.getByRole("navigation", { name: "Breadcrumb" })
}

async function chatIdOf(row: Locator): Promise<string> {
  const chatId = await row.getAttribute("data-chat-id")
  if (!chatId) throw new Error("the session row carries no chat id")
  return chatId
}

async function expectOpenChat(page: Page, chatId: string, ownerLabel: string, otherLabel: string) {
  await expect(page).toHaveURL(new RegExp(`/chat/${chatId}$`))
  await expect(breadcrumbs(page).filter({ hasText: ownerLabel }).first()).toBeVisible()
  await expect(breadcrumbs(page).filter({ hasText: otherLabel })).toHaveCount(0)
  await expect(composer(page)).toBeVisible()
}

async function expectDistinctVisibleOwners(page: Page) {
  const work = sessionRow(page, WORK_LABEL)
  const personal = sessionRow(page, PERSONAL_LABEL)
  await expect(work).toHaveCount(1)
  await expect(personal).toHaveCount(1)
  await expect(work.locator("[data-row-owner]")).toBeVisible()
  await expect(personal.locator("[data-row-owner]")).toBeVisible()
  await expect(work.locator("[data-row-owner]")).toHaveText(WORK_LABEL)
  await expect(personal.locator("[data-row-owner]")).toHaveText(PERSONAL_LABEL)
  expect(await chatIdOf(work)).not.toBe(await chatIdOf(personal))
}

async function typeDraft(page: Page, text: string, activate: "click" | "tap") {
  if (activate === "tap") await composer(page).tap()
  else await composer(page).click()
  await page.keyboard.type(text)
  await expect(composer(page)).toHaveText(text)
}

async function focusByKeyboard(page: Page, from: Locator, target: Locator) {
  for (const key of ["Tab", "Shift+Tab"]) {
    await from.focus()
    for (let step = 0; step < 12; step += 1) {
      if (await target.evaluate((element) => element === document.activeElement)) return
      await page.keyboard.press(key)
    }
  }
  throw new Error("the target session row never took keyboard focus")
}

test("on a desktop, same-titled sessions of two projects both named kanna show distinct owner paths, open the right project and keep their own drafts", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(boot.baseUrl)
  await expectDistinctVisibleOwners(page)
  const workRow = sessionRow(page, WORK_LABEL)
  const personalRow = sessionRow(page, PERSONAL_LABEL)
  const workChat = await chatIdOf(workRow)
  const personalChat = await chatIdOf(personalRow)

  await rowButton(personalRow).click()
  await expectOpenChat(page, personalChat, PERSONAL_LABEL, WORK_LABEL)
  await typeDraft(page, "Personal desktop draft", "click")

  await focusByKeyboard(page, rowButton(personalRow), rowButton(workRow))
  await page.keyboard.press("Enter")
  await expectOpenChat(page, workChat, WORK_LABEL, PERSONAL_LABEL)
  await expect(composer(page)).toHaveText("")
  await typeDraft(page, "Work desktop draft", "click")

  await focusByKeyboard(page, rowButton(workRow), rowButton(personalRow))
  await page.keyboard.press("Enter")
  await expectOpenChat(page, personalChat, PERSONAL_LABEL, WORK_LABEL)
  await expect(composer(page)).toHaveText("Personal desktop draft")

  await rowButton(workRow).click()
  await expectOpenChat(page, workChat, WORK_LABEL, PERSONAL_LABEL)
  await expect(composer(page)).toHaveText("Work desktop draft")
})

test("on a phone, the drawer rows of same-titled sessions in two kanna projects show distinct owner paths at 44 px, open the tapped project and keep their own drafts", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  const page = await context.newPage()
  const openSidebar = page.getByRole("button", { name: "Open sidebar" })
  try {
    await page.goto(boot.baseUrl)
    await openSidebar.tap()
    await expectDistinctVisibleOwners(page)
    const workRow = sessionRow(page, WORK_LABEL)
    const personalRow = sessionRow(page, PERSONAL_LABEL)
    for (const row of [workRow, personalRow]) {
      const box = await rowButton(row).boundingBox()
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
      const ownerBox = await row.locator("[data-row-owner]").boundingBox()
      expect(ownerBox?.width ?? 0).toBeGreaterThan(0)
    }
    const workChat = await chatIdOf(workRow)
    const personalChat = await chatIdOf(personalRow)

    await rowButton(personalRow).tap()
    await expect(recentSessions(page)).toBeHidden()
    await expectOpenChat(page, personalChat, PERSONAL_LABEL, WORK_LABEL)
    await typeDraft(page, "Personal phone draft", "tap")

    await openSidebar.focus()
    await page.keyboard.press("Enter")
    await expect(recentSessions(page)).toBeVisible()
    await focusByKeyboard(page, rowButton(personalRow), rowButton(workRow))
    await page.keyboard.press("Enter")
    await expect(recentSessions(page)).toBeHidden()
    await expectOpenChat(page, workChat, WORK_LABEL, PERSONAL_LABEL)
    await expect(composer(page)).toHaveText("")
    await typeDraft(page, "Work phone draft", "tap")

    await openSidebar.tap()
    await rowButton(personalRow).tap()
    await expectOpenChat(page, personalChat, PERSONAL_LABEL, WORK_LABEL)
    await expect(composer(page)).toHaveText("Personal phone draft")

    await openSidebar.tap()
    await rowButton(workRow).tap()
    await expectOpenChat(page, workChat, WORK_LABEL, PERSONAL_LABEL)
    await expect(composer(page)).toHaveText("Work phone draft")
  } finally {
    await context.close()
  }
})

test("Search opened from one of two same-titled session rows returns focus to that row on Escape, and to the drawer opener once the rail folds, never to the other project's row", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(boot.baseUrl)
  await expectDistinctVisibleOwners(page)
  const workRow = sessionRow(page, WORK_LABEL)
  const personalRow = sessionRow(page, PERSONAL_LABEL)
  const search = page.getByRole("dialog", { name: "Search sessions" })
  await expect(page.getByRole("region", { name: "Start a session" }).getByRole("textbox", { name: "What should the session do?" })).toBeFocused()
  await focusByKeyboard(page, rowButton(workRow), rowButton(personalRow))
  await page.keyboard.press("Control+k")
  await expect(search).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await expect(rowButton(personalRow)).toBeFocused()

  await page.keyboard.press("Control+k")
  await expect(search).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.getByRole("button", { name: "Open sidebar", includeHidden: true })).toBeVisible()
  await expect.poll(() => search.evaluate((dialog) => dialog.contains(document.activeElement))).toBe(true)
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Open sidebar" })).toBeFocused()
})
