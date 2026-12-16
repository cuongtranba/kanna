import { test, expect, type Page } from "@playwright/test"
import { appendFile } from "node:fs/promises"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "./boot"
import { fixtureSessions, seedWorkspace } from "./workspace-fixture"
import { wsCommand } from "./ws-command"

const OWNER_TITLE = "Review sidebar layout for the session rail"
const OTHER_TITLE = "Refine the command palette shortcuts"
const STEPS = 150

let boot: KannaBoot | undefined
const chatIds = new Map<string, string>()

function runEvents(chatId: string, runId: string, label: string, steps: number, end: "completed" | "failed", at: number): object[] {
  const events: object[] = [{ v: 3, type: "subagent_run_started", timestamp: at, chatId, runId, subagentId: "fixture-reviewer", subagentName: "reviewer", label, provider: "claude", model: "claude-opus-5-5", parentUserMessageId: `${runId}-parent`, parentRunId: null, depth: 0 }]
  for (let step = 1; step <= steps; step += 1) {
    events.push({ v: 3, type: "subagent_entry_appended", timestamp: at + step, chatId, runId, entry: { _id: `${runId}-e${step}`, createdAt: at + step, kind: "assistant_text", text: `${label} step ${step}` } })
  }
  events.push(end === "completed"
    ? { v: 3, type: "subagent_run_completed", timestamp: at + steps + 1, chatId, runId, finalContent: `${label} done` }
    : { v: 3, type: "subagent_run_failed", timestamp: at + steps + 1, chatId, runId, error: { code: "PROVIDER_ERROR", message: "Fixture run stopped" } })
  return events
}

test.beforeAll(async ({ browser }) => {
  const first = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) } })
  const page = await browser.newPage()
  await page.goto(first.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const sessions = fixtureSessions(0)
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: sessions.map((session) => session.id) }))
  const results: Array<{ chatId?: string }> = imported.result?.results ?? []
  sessions.forEach((session, index) => {
    const chatId = results[index]?.chatId
    if (chatId) chatIds.set(session.title, chatId)
  })
  await page.close()
  await first.stop({ keepHome: true })
  const owner = chatIds.get(OWNER_TITLE)
  const other = chatIds.get(OTHER_TITLE)
  if (!owner || !other) throw new Error(`import failed: ${JSON.stringify(imported)}`)
  const at = Date.now()
  const events = [
    ...runEvents(owner, "run-audit", "Audit rail spacing", STEPS, "completed", at),
    ...runEvents(owner, "run-flaky", "Reproduce flaky drag", 3, "failed", at + 1_000),
    ...runEvents(other, "run-palette", "Palette shortcut survey", 2, "completed", at + 2_000),
  ]
  await appendFile(join(first.kannaHome, ".kanna", "data", "turns.jsonl"), events.map((event) => JSON.stringify(event)).join("\n") + "\n")
  boot = await bootKanna({ reuseHome: first.kannaHome })
})

test.afterAll(async () => {
  await boot?.stop()
})

function sessionPane(page: Page, title: string) {
  return page.locator("[data-pane-id]").filter({ has: page.locator('[role="tab"][aria-selected="true"]').filter({ hasText: title }) })
}

async function openActivity(page: Page, title: string) {
  if (!boot) throw new Error("boot failed")
  await page.goto(`${boot.baseUrl}/chat/${chatIds.get(title)}`)
  await sessionPane(page, title).locator("[contenteditable='true']").first().click()
  await page.keyboard.press("ControlOrMeta+b")
  const inspector = page.getByRole("region", { name: "Inspector" })
  await expect(inspector.locator("header")).toContainText(title)
  await inspector.getByRole("tab", { name: "Activity" }).click()
  return inspector
}

function runRow(inspector: ReturnType<Page["getByRole"]>, label: string) {
  return inspector.locator("li").filter({ hasText: label }).first()
}

test("activity lists the session's subagent runs with their status and step counts, and pages a long run's steps newest first", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const inspector = await openActivity(page, OWNER_TITLE)
  const audit = runRow(inspector, "Audit rail spacing")
  await expect(audit).toContainText(`reviewer · completed · ${STEPS} steps`)
  await expect(runRow(inspector, "Reproduce flaky drag")).toContainText("reviewer · failed · 3 steps")
  await expect(inspector).not.toContainText("Palette shortcut survey")
  await audit.getByRole("button", { name: "Show steps" }).click()
  const steps = audit.locator("ol > li")
  await expect(steps).toHaveCount(100)
  await expect(steps.first()).toHaveText(`Audit rail spacing step ${STEPS}`)
  await expect(steps.last()).toHaveText("Audit rail spacing step 51")
  await audit.getByRole("button", { name: "Load older steps" }).click()
  await expect(steps).toHaveCount(STEPS)
  await expect(steps.last()).toHaveText("Audit rail spacing step 1")
  await expect(audit.getByRole("button", { name: "Load older steps" })).toHaveCount(0)
})

test("steps that arrive after the inspector moved to another session never show there, and appear when the reader returns", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  let release: () => void = () => {}
  await page.routeWebSocket(/\/ws$/, (socket) => {
    const server = socket.connectToServer()
    const held: string[] = []
    let holding = true
    socket.onMessage((message) => {
      const text = typeof message === "string" ? message : message.toString()
      if (holding && text.includes('"subagentRun.getEntries"')) {
        held.push(text)
        return
      }
      server.send(message)
    })
    release = () => {
      holding = false
      for (const text of held.splice(0)) server.send(text)
    }
  })
  const inspector = await openActivity(page, OWNER_TITLE)
  const audit = runRow(inspector, "Audit rail spacing")
  await audit.getByRole("button", { name: "Show steps" }).click()
  await expect(audit.getByRole("status")).toHaveText("Loading steps…")
  await sessionPane(page, OWNER_TITLE).locator("[contenteditable='true']").first().click()
  await page.locator("[data-sidebar]").getByRole("button", { name: new RegExp(`^${OTHER_TITLE}`) }).first().click()
  await expect(inspector.locator("header")).toContainText(OTHER_TITLE)
  release()
  await expect(runRow(inspector, "Palette shortcut survey")).toBeVisible()
  await page.waitForTimeout(500)
  await expect(inspector).not.toContainText("Audit rail spacing step")
  await page.locator("[data-sidebar]").getByRole("button", { name: new RegExp(`^${OWNER_TITLE}`) }).first().click()
  await expect(inspector.locator("header")).toContainText(OWNER_TITLE)
  await expect(runRow(inspector, "Audit rail spacing").locator("ol > li").first()).toHaveText(`Audit rail spacing step ${STEPS}`)
})

test("Home never carries a run's step log", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(boot.baseUrl)
  await expect(page.getByText(OWNER_TITLE).first()).toBeVisible()
  await expect(page.locator("body")).not.toContainText("Audit rail spacing step")
})
