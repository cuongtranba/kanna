import { test, expect, type Page } from "@playwright/test"
import { appendFile } from "node:fs/promises"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureAgentPrompts } from "#e2e/fixture-agent/index.ts"
import { INBOX_THREADS, seedInbox } from "#e2e/inbox-fixture.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

const PROBLEM_TITLE = "Rail fixture env file is missing"
const PROBLEM_SUMMARY = "the rail fixture env file is missing from the checkout"
const NOTICE_TITLE = "A rail test turn failed"
const RETRY_NOTE = "Restored the env file from the template"

let boot: KannaBoot | undefined

test.beforeEach(async ({ browser }) => {
  const first = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0); await seedInbox(home) } })
  const page = await browser.newPage()
  await page.goto(first.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const [session] = fixtureSessions(0)
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: [session?.id] }))
  const chatId: string | undefined = imported.result?.results?.[0]?.chatId
  await page.close()
  if (!chatId) {
    await first.stop()
    throw new Error(`import failed: ${JSON.stringify(imported)}`)
  }
  const at = Date.now()
  const problem = { id: "activity-problem-1", ts: at, subject: "kanna.harness.problem", source: { kind: "store", log: "harness" }, chatId, title: PROBLEM_TITLE, preview: PROBLEM_SUMMARY, payload: { chatId, timestamp: at, origin: "chat", problemKind: "missing_file", summary: PROBLEM_SUMMARY }, attention: true, unread: true }
  const notice = { id: "activity-notice-1", ts: at + 1, subject: "kanna.turn.failed", source: { kind: "store", log: "turns" }, title: NOTICE_TITLE, preview: "The provider stopped the turn", payload: { error: "The provider stopped the turn" }, attention: true, unread: true }
  const events = [problem, notice].map((item) => ({ v: 1, ts: item.ts, kind: "inbox_activity_added", item }))
  boot = await first.restart({
    agent: "fixture",
    seed: async (home) => { await appendFile(join(home, ".kanna", "data", "inbox.jsonl"), events.map((event) => JSON.stringify(event)).join("\n") + "\n") },
  })
})

test.afterEach(async () => {
  await boot?.stop()
})

const tab = (page: Page, label: string) => page.getByRole("button", { name: label, exact: true })
const activityRow = (page: Page, title: string) => page.getByRole("button", { name: new RegExp(`^(Unread\\. )?${title} · `) })

test("Inbox shows attention records beside threads, Activity shows every record newest first, and opening an unread record marks it read everywhere", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(`${boot.baseUrl}/inbox`)
  const railInbox = page.getByRole("navigation", { name: "Workspace" }).getByRole("button", { name: /^Inbox/ })
  await expect(page.getByRole("checkbox", { name: `Select thread from ${INBOX_THREADS.build.sender}` })).toHaveCount(1)
  await expect(activityRow(page, NOTICE_TITLE)).toHaveCount(1)
  await expect(activityRow(page, PROBLEM_TITLE)).toHaveCount(1)
  await expect(activityRow(page, "Project opened")).toHaveCount(0)
  await expect(railInbox).toHaveAccessibleName(/4 unread/)
  await tab(page, "Activity").click()
  await expect(activityRow(page, "Project opened")).toHaveCount(1)
  await expect(page.getByRole("checkbox", { name: `Select thread from ${INBOX_THREADS.build.sender}` })).toHaveCount(1)
  const order = await page.getByRole("button", { name: /· / }).evaluateAll((rows) => rows.map((row) => row.textContent ?? ""))
  const position = (title: string) => order.findIndex((text) => text.includes(title))
  expect(position(NOTICE_TITLE)).toBeLessThan(position(PROBLEM_TITLE))
  expect(position(PROBLEM_TITLE)).toBeLessThan(position("Project opened"))
  await expect(activityRow(page, NOTICE_TITLE)).toHaveAccessibleName(/^Unread\. /)
  await activityRow(page, NOTICE_TITLE).click()
  await expect(activityRow(page, NOTICE_TITLE)).not.toHaveAccessibleName(/^Unread\. /)
  await expect(activityRow(page, PROBLEM_TITLE)).toHaveAccessibleName(/^Unread\. /)
  await expect(railInbox).toHaveAccessibleName(/3 unread/)
})

test("retrying a reported problem with a note sends it to the chat once, marks it retried, and it stays retried after a reload", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(`${boot.baseUrl}/inbox`)
  await tab(page, "Activity").click()
  const before = (await fixtureAgentPrompts(boot.kannaHome)).length
  await page.getByRole("textbox", { name: "What did you fix? (optional)" }).fill(RETRY_NOTE)
  await page.getByRole("button", { name: "Retry", exact: true }).click()
  await expect(page.getByText("Sent to the chat.")).toBeVisible()
  await expect(page.getByRole("button", { name: "Retry", exact: true })).toHaveCount(0)
  await expect.poll(async () => (await fixtureAgentPrompts(boot?.kannaHome ?? "")).slice(before)).toHaveLength(1)
  const [sent] = (await fixtureAgentPrompts(boot.kannaHome)).slice(before)
  expect(sent).toContain(PROBLEM_SUMMARY)
  expect(sent).toContain(`Note from the user: ${RETRY_NOTE}`)
  await expect(activityRow(page, PROBLEM_TITLE)).not.toHaveAccessibleName(/^Unread\. /)
  await page.reload()
  await tab(page, "Activity").click()
  await expect(page.getByText("Sent to the chat.")).toBeVisible()
  await expect(page.getByRole("button", { name: "Retry", exact: true })).toHaveCount(0)
  expect((await fixtureAgentPrompts(boot.kannaHome)).slice(before)).toHaveLength(1)
})
