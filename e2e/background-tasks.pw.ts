import { test, expect, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "./boot"
import { BACKGROUND_MARK, STREAM_MARK, fixtureAgentProgressTicks } from "./fixture-agent"
import { fixtureSessions, seedWorkspace } from "./workspace-fixture"
import { wsCommand } from "./ws-command"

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
  await expect(page.getByRole("tab", { name: new RegExp(owner.title) })).toHaveAttribute("aria-selected", "true")
  await page.getByRole("region", { name: "Recent sessions" }).getByRole("button", { name: new RegExp(bystander.title) }).click()
  await expect(page.getByRole("tab")).toHaveCount(2)
  await page.getByRole("button", { name: "Split right" }).click()
  await expect(page.locator("[data-pane-id]")).toHaveCount(2)
  await expect(paneOf(page, bystander.title).getByText(`Fixture reply for: ${bystander.title}`)).toBeVisible()
  return { ownerPane: paneOf(page, owner.title), bystanderPane: paneOf(page, bystander.title) }
}

async function send(page: Page, title: string, text: string) {
  await paneOf(page, title).getByRole("textbox", { name: "Chat input" }).click()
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

test("a session streaming in one pane does not repaint the session in the other pane", async ({ page }) => {
  test.fail(true, "known: useKannaState returns { ...appGlobal } so every open chat tab re-renders on any global change; the other pane's composer re-renders on every stream tick (its hidden file input gets name and type rewritten)")
  if (!boot || !owner) throw new Error("boot failed")
  const { ownerPane, bystanderPane } = await openSideBySide(page)
  await ownerPane.getByRole("textbox", { name: "Chat input" }).click()
  await page.keyboard.insertText(`${STREAM_MARK} keep streaming beside the other session`)
  await page.waitForTimeout(500)
  await bystanderPane.evaluate((pane) => {
    const counter = { count: 0, samples: [] as string[] }
    Object.assign(window, { bystanderMutations: counter })
    new MutationObserver((records) => {
      for (const record of records) {
        counter.count += 1
        if (counter.samples.length < 4) counter.samples.push(`${record.type}:${record.attributeName ?? ""}:${record.target.nodeName}`)
      }
    }).observe(pane, { subtree: true, childList: true, characterData: true, attributes: true })
  })
  const ticks = await fixtureAgentProgressTicks(boot.kannaHome)
  await page.keyboard.press("Enter")
  await expect.poll(() => fixtureAgentProgressTicks(boot?.kannaHome ?? ""), { timeout: 15_000 }).toBeGreaterThan(ticks + 8)
  await expect(ownerPane.getByText(/Fixture progress \d+/).last()).toBeVisible()
  const repaints = await page.evaluate(() => Reflect.get(window, "bystanderMutations"))
  test.info().annotations.push({ type: "bystander-mutations", description: JSON.stringify(repaints) })
  expect(repaints).toEqual({ count: 0, samples: [] })
})
