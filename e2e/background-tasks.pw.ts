import { test, expect, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { BACKGROUND_MARK, STREAM_MARK, fixtureAgentProgressTicks } from "#e2e/fixture-agent/index.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"
import { commitCount, installRenderProbe, paneCounts, watchPane } from "#e2e/react-render-probe.ts"

let boot: KannaBoot | undefined
const chatIds: string[] = []
const [owner, , , , bystander] = fixtureSessions(0)

test.describe.configure({ mode: "serial" })

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ agent: "fixture", seed: async (home) => { await seedWorkspace(home, 0) } })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: [owner?.id, bystander?.id] }))
  for (const result of imported.result?.results ?? []) if (typeof result.chatId === "string") chatIds.push(result.chatId)
  await page.close()
  if (chatIds.length !== 2) throw new Error(`import failed: ${JSON.stringify(imported)}`)
})

test.afterAll(async () => {
  await boot?.stop()
})

function paneOf(page: Page, title: string) {
  return page.locator("[data-pane-id]").filter({ has: page.locator('[role="tab"][aria-selected="true"]').filter({ hasText: title }) })
}

async function openSideBySide(page: Page) {
  if (!boot || !owner || !bystander) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${chatIds[0]}`)
  await expect(page.locator("[data-pane-id]")).toHaveCount(1)
  await expect(page.locator("[data-pane-tab-strip]")).toHaveCount(0)
  await expect(page.locator("[data-pane-id]").getByRole("heading", { level: 2, name: owner.title })).toBeVisible()
  await page.getByRole("region", { name: "Recent sessions" }).getByRole("button", { name: new RegExp(`^${bystander.title}`) }).click()
  await expect(page.getByRole("tab")).toHaveCount(2)
  await page.getByRole("button", { name: "Split right" }).click()
  await expect(page.locator("[data-pane-id]")).toHaveCount(2)
  await expect(paneOf(page, bystander.title).getByText(`Fixture reply for: ${bystander.title}`)).toBeVisible()
  return { ownerPane: paneOf(page, owner.title), bystanderPane: paneOf(page, bystander.title) }
}

async function send(page: Page, title: string, text: string) {
  await paneOf(page, title).getByRole("textbox", { name: "Session input" }).click()
  await page.keyboard.insertText(text)
  await page.keyboard.press("Enter")
}

test("a background task's output opens from the session and keeps growing", async ({ page }) => {
  if (!owner) throw new Error("boot failed")
  const { ownerPane } = await openSideBySide(page)
  await send(page, owner.title, `${BACKGROUND_MARK} watch the rail build`)
  const tasks = ownerPane.locator("div.rounded-2xl").filter({ hasText: "Background tasks" })
  await expect(tasks).toContainText("Watch the rail build")
  await expect(tasks).toContainText("1 running")
  await tasks.getByRole("button", { name: "Show output" }).click()
  await expect(tasks).toContainText("build line 3")
  await expect(tasks).toContainText(/build line (1\d|[2-9]\d)/, { timeout: 15_000 })
  await tasks.getByRole("button", { name: "Hide output" }).click()
  await expect(tasks).not.toContainText("build line 3")
})

test("a session streaming in one pane neither renders nor writes the idle session in the other pane, while the idle session's own update still renders", async ({ page }) => {
  if (!boot || !owner || !bystander) throw new Error("boot failed")
  await installRenderProbe(page)
  const { ownerPane, bystanderPane } = await openSideBySide(page)
  const ownerInput = ownerPane.getByRole("textbox", { name: "Session input" })
  await ownerInput.click()
  await page.keyboard.insertText(`${STREAM_MARK} keep streaming beside the other session`)
  await expect(ownerInput).toHaveText(`${STREAM_MARK} keep streaming beside the other session`)
  await expect(bystanderPane.getByRole("textbox", { name: "Session input" })).toBeVisible()
  const bystanderId = await bystanderPane.getAttribute("data-pane-id")

  await page.keyboard.press("Enter")
  await expect(ownerInput).toHaveText("")
  await expect(ownerPane.getByText(/Fixture progress \d+/).last()).toBeVisible({ timeout: 15_000 })
  await watchPane(page, `[data-pane-id="${bystanderId}"]`)
  const commitsBefore = await commitCount(page)
  const ticks = await fixtureAgentProgressTicks(boot.kannaHome)
  await expect.poll(() => fixtureAgentProgressTicks(boot?.kannaHome ?? ""), { timeout: 15_000 }).toBeGreaterThan(ticks + 8)
  await expect(ownerPane.getByText(/Fixture progress \d+/).last()).toBeVisible()
  expect(await commitCount(page)).toBeGreaterThan(commitsBefore + 8)
  const duringStream = await paneCounts(page)
  test.info().annotations.push({ type: "bystander-during-stream", description: JSON.stringify(duringStream) })
  expect({ renders: duringStream.renders, mutations: duringStream.mutations }).toEqual({ renders: 0, mutations: 0 })

  await bystanderPane.getByRole("textbox", { name: "Session input" }).click()
  await page.keyboard.insertText("x")
  await expect.poll(async () => (await paneCounts(page)).renders).toBeGreaterThan(0)
  await expect.poll(async () => (await paneCounts(page)).mutations).toBeGreaterThan(0)
})
