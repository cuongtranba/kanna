import { test, expect, type Page, type WebSocketRoute } from "@playwright/test"
import { mkdirSync, realpathSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureAgentLog } from "#e2e/fixture-agent/index.ts"
import { fixtureEgressLog } from "#e2e/fixture-network/index.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

const CRON_TITLE = "Review sidebar layout for the session rail"
const WEBHOOK_TITLE = "Refine the command palette shortcuts"
const WORKFLOW_TITLE = "Investigate reconnect duplicate events"
const CRON_INSTRUCTION = "Fixture leap-day digest of the rail"
const LEAP_DAY_SCHEDULE = "0 0 29 2 *"
const WEBHOOK_NAME = "Fixture build alerts"
const RUN_ID = "wf_fixture_rail_audit"
const AGENT_ID = "a-fixture-1"
const BACKGROUND_CHECK_ORIGINS: ReadonlySet<string> = new Set(["https://kanna.sh", "https://registry.npmjs.org", "https://openrouter.ai"])

let boot: KannaBoot | undefined
const chats = new Map<string, string>()

async function command(page: Page, id: string, body: object): Promise<Record<string, unknown>> {
  const envelope = JSON.parse(await wsCommand(page, id, body))
  if (envelope.type !== "ack") throw new Error(`${id} failed: ${JSON.stringify(envelope)}`)
  return envelope.result ?? {}
}

function chatOf(title: string): string {
  const id = chats.get(title)
  if (!id) throw new Error(`fixture chat missing: ${title}`)
  return id
}

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ agent: "fixture", seed: async (home) => { await seedWorkspace(home, 0) } })
  const page = await browser.newPage()
  await page.goto(`${boot.baseUrl}/projects`)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const sessions = fixtureSessions(0)
  const imported = await command(page, "import", { type: "sessions.importClaudeSession", sessionIds: sessions.map((session) => session.id) })
  const results: Array<{ chatId?: string }> = Array.isArray(imported.results) ? imported.results : []
  sessions.forEach((session, index) => {
    const chatId = results[index]?.chatId
    if (chatId) chats.set(session.title, chatId)
  })
  await page.close()
})

test.afterAll(async () => {
  await boot?.stop()
})

test("a cron job armed in a chat shows its schedule and owning chat on the Cron page, pauses and resumes across a reload, and leads back to its session", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  const chatId = chatOf(CRON_TITLE)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${chatId}`)
  await command(page, "arm", { type: "chat.send", chatId, content: `/cron ${CRON_INSTRUCTION} inline ${LEAP_DAY_SCHEDULE}`, provider: "claude" })

  await page.goto(`${boot.baseUrl}/automations`)
  await page.getByRole("button", { name: /^Cron jobs/ }).click()
  await expect(page).toHaveURL(`${boot.baseUrl}/cron`)
  await expect(page.getByText(CRON_INSTRUCTION).filter({ visible: true }).first()).toBeVisible()
  const pause = page.getByRole("button", { name: /^Pause cron job / }).filter({ visible: true })
  await expect(pause).toHaveCount(1)
  const jobId = (await pause.getAttribute("aria-label"))?.replace("Pause cron job ", "") ?? ""
  expect(jobId).toMatch(/^cron-/)
  await expect(page.getByRole("link", { name: CRON_TITLE })).toHaveAttribute("href", `/chat/${chatId}`)

  await page.getByRole("button", { name: `Pause cron job ${jobId}` }).click()
  await expect(page.getByRole("button", { name: `Resume cron job ${jobId}` })).toBeVisible()
  await page.reload()
  await expect(page.getByRole("button", { name: `Resume cron job ${jobId}` })).toBeVisible()
  await page.getByRole("button", { name: `Resume cron job ${jobId}` }).click()
  await expect(page.getByRole("button", { name: `Pause cron job ${jobId}` })).toBeVisible()

  await page.getByRole("link", { name: CRON_TITLE }).click()
  await expect(page).toHaveURL(`${boot.baseUrl}/chat/${chatId}`)
})

test("after a reconnect the Automations dialog keeps Pause blocked until Kanna re-sends the schedules, then pauses the job of the same chat", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  const chatId = chatOf(WORKFLOW_TITLE)
  const instruction = "Fixture reconnect digest of the rail"
  const routes: WebSocketRoute[] = []
  const held: string[] = []
  let holding = false
  await page.routeWebSocket(/\/ws$/, (socket) => {
    const server = socket.connectToServer()
    server.onMessage((message) => {
      const text = typeof message === "string" ? message : message.toString()
      if (holding && text.includes('"snapshot":{"type":"cron-jobs"')) held.push(text)
      else socket.send(message)
    })
    routes.push(socket)
  })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${chatId}`)
  await command(page, "arm-reconnect", { type: "chat.send", chatId, content: `/cron ${instruction} inline ${LEAP_DAY_SCHEDULE}`, provider: "claude" })
  await page.getByRole("navigation", { name: "Workspace" }).getByRole("button", { name: "Automations" }).click()
  const dialog = page.getByRole("dialog", { name: "Automations" })
  const row = dialog.locator(`[data-chat-id="${chatId}"]`).filter({ hasText: instruction })
  const pause = row.getByRole("button", { name: new RegExp(`^Pause “${instruction}” in `) })
  const checking = dialog.getByText("Checking these schedules with Kanna.", { exact: false })
  await expect(pause).toBeEnabled()

  holding = true
  const opened = routes.length
  await routes[opened - 1]?.close()
  await expect.poll(() => routes.length).toBeGreaterThan(opened)
  await expect.poll(() => held.length).toBeGreaterThan(0)
  await expect(checking).toBeVisible()
  await expect(pause).toBeDisabled()

  holding = false
  for (const message of held.splice(0)) routes.at(-1)?.send(message)
  await expect(checking).toHaveCount(0)
  await expect(pause).toBeEnabled()
  await pause.click()
  await expect(row.getByRole("button", { name: new RegExp(`^Resume “${instruction}” in `) })).toBeEnabled()
})

test("a webhook shows its local URL and only the last four characters of its secret, a cancelled rotate keeps the secret, and nothing is sent anywhere", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  const egressBefore = fixtureEgressLog(boot.egressLog).length
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/webhooks`)
  await page.getByRole("button", { name: /New webhook/ }).first().click()
  const dialog = page.getByRole("dialog", { name: /New webhook/ })
  await dialog.getByLabel("Name").fill(WEBHOOK_NAME)
  await expect(dialog.getByRole("button", { name: "Create" })).toBeDisabled()
  await dialog.getByRole("button", { name: "Cancel" }).click()
  await expect(page.getByText(WEBHOOK_NAME)).toHaveCount(0)

  const created = await command(page, "hook", { type: "webhooks.create", input: { name: WEBHOOK_NAME, mode: "notify", template: "Build {{status}}", chatId: chatOf(WEBHOOK_TITLE) } })
  const secret = String(created.secret ?? "")
  const hook = created.hook
  const hookId = hook && typeof hook === "object" && "id" in hook ? String(hook.id) : ""
  expect(secret.length).toBeGreaterThan(8)
  await page.reload()
  const main = page.locator("body")
  await expect(page.locator("code").filter({ hasText: `/hooks/${hookId}` })).toHaveText(`${boot.baseUrl}/hooks/${hookId}`)
  await expect(main).toContainText(`secret ending ${secret.slice(-4)}`)
  await expect(main).toContainText("No deliveries since the server started")
  const hookRow = page.locator("code").filter({ hasText: `/hooks/${hookId}` }).locator("xpath=../..")
  await expect(hookRow).toContainText(WEBHOOK_NAME)
  await expect(hookRow).toContainText(WEBHOOK_TITLE)
  await expect(hookRow).not.toContainText("Session no longer available")
  expect(await page.locator("body").innerText()).not.toContain(secret)

  await page.getByRole("button", { name: `Rotate secret for ${WEBHOOK_NAME}` }).click()
  await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click()
  await expect(main).toContainText(`secret ending ${secret.slice(-4)}`)

  await page.getByRole("button", { name: "Disable", exact: true }).click()
  await expect(page.getByRole("button", { name: "Enable", exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByRole("button", { name: "Enable", exact: true })).toBeVisible()
  expect(fixtureEgressLog(boot.egressLog).slice(egressBefore).filter((entry) => entry.outcome !== "blocked" || !BACKGROUND_CHECK_ORIGINS.has(new URL(entry.url).origin))).toEqual([])
})

test("a workflow run opens from its chat's Workflows page, shows the agent transcript, and Back to session restores the source session", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  const chatId = chatOf(WORKFLOW_TITLE)
  const session = fixtureSessions(0).find((entry) => entry.title === WORKFLOW_TITLE)
  if (!session) throw new Error("fixture session missing")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${chatId}`)
  await command(page, "wake", { type: "chat.send", chatId, content: "Start the rail audit workflow", provider: "claude" })
  await expect(page.getByText("Fixture agent reply: Start the rail audit workflow").first()).toBeVisible()

  const sessionId = (await fixtureAgentLog(boot.kannaHome)).find((entry) => entry.prompt === "Start the rail audit workflow")?.session ?? ""
  expect(sessionId).not.toBe("")
  const cwd = realpathSync(join(boot.kannaHome, session.project))
  const sessionDir = join(realpathSync(boot.kannaHome), ".claude", "projects", cwd.replace(/[^a-zA-Z0-9]/g, "-"), sessionId)
  mkdirSync(join(sessionDir, "workflows"), { recursive: true })
  mkdirSync(join(sessionDir, "subagents", "workflows", RUN_ID), { recursive: true })
  writeFileSync(join(sessionDir, "subagents", "workflows", RUN_ID, `agent-${AGENT_ID}.jsonl`), `${JSON.stringify({ type: "assistant", message: { id: "wf-m1", type: "message", role: "assistant", model: "claude-opus-5-5", content: [{ type: "text", text: "Fixture auditor checked the rail headings." }], stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } }, parent_tool_use_id: null, uuid: "wf-u1", session_id: sessionId })}\n`)
  writeFileSync(join(sessionDir, "workflows", `${RUN_ID}.json`), JSON.stringify({
    runId: RUN_ID,
    workflowName: "fixture-rail-audit",
    status: "completed",
    startTime: Date.now() - 60_000,
    durationMs: 42_000,
    agentCount: 1,
    phases: [{ title: "Audit" }],
    workflowProgress: [{ type: "workflow_agent", index: 1, label: "Rail auditor", agentId: AGENT_ID, state: "completed", promptPreview: "Audit the rail headings" }],
    result: "Fixture audit finished",
    summary: "Fixture audit finished",
  }))

  await page.goto(`${boot.baseUrl}/automations`)
  await page.getByRole("region", { name: "Workflows" }).getByRole("button", { name: new RegExp(WORKFLOW_TITLE) }).click()
  await expect(page).toHaveURL(`${boot.baseUrl}/workflows/${chatId}`)
  await page.getByTestId(`workflow-row:${RUN_ID}`).filter({ visible: true }).click()
  await expect(page.getByText("Rail auditor").filter({ visible: true }).first()).toBeVisible()
  await page.getByTestId(`workflow-agent-transcript:${AGENT_ID}`).filter({ visible: true }).click()
  await expect(page.getByText("Fixture auditor checked the rail headings.")).toBeVisible()
  await page.getByRole("button", { name: "Back to run" }).click()
  await expect(page.getByText("Fixture auditor checked the rail headings.")).toHaveCount(0)
  await page.getByRole("button", { name: "Back to session" }).click()
  await expect(page).toHaveURL(`${boot.baseUrl}/chat/${chatId}`)
  await expect(page.getByText("Fixture agent reply: Start the rail audit workflow").first()).toBeVisible()
})
