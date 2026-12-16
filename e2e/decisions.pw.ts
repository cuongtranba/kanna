import { test, expect, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "./boot"
import { ASK_MARK, fixtureAgentDecisions } from "./fixture-agent"
import { fixtureSessions, seedWorkspace } from "./workspace-fixture"
import { wsCommand } from "./ws-command"

let boot: KannaBoot | undefined
let chatId = ""

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) }, agent: "fixture" })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const [session] = fixtureSessions(0)
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: [session?.id] }))
  chatId = imported.result?.results?.[0]?.chatId ?? ""
  await page.close()
  if (!chatId) throw new Error(`import failed: ${JSON.stringify(imported)}`)
})

test.afterAll(async () => {
  await boot?.stop()
})

async function openChat(page: Page) {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(`${boot.baseUrl}/chat/${chatId}`)
  await page.getByRole("textbox", { name: "Chat input" }).waitFor()
}

function questionCard(page: Page) {
  return page.locator("body")
}

test("two windows answering the same pending question at once: exactly one answer reaches the agent and both windows show that answer", async ({ browser }) => {
  if (!boot) throw new Error("boot failed")
  const first = await browser.newPage()
  const second = await browser.newPage()
  await openChat(first)
  await openChat(second)
  const input = first.getByRole("textbox", { name: "Chat input" })
  await input.click()
  await first.keyboard.type(`${ASK_MARK} Pick a rail width`)
  await first.keyboard.press("Enter")
  for (const page of [first, second]) await expect(questionCard(page).getByRole("button", { name: "Submit" })).toBeVisible()

  await questionCard(first).getByRole("button", { name: /^Narrow/ }).click()
  await questionCard(second).getByRole("button", { name: /^Wide/ }).click()
  await Promise.all([
    questionCard(first).getByRole("button", { name: "Submit" }).click(),
    questionCard(second).getByRole("button", { name: "Submit" }).click(),
  ])

  await expect.poll(async () => (await fixtureAgentDecisions(boot?.kannaHome ?? "")).length).toBe(1)
  const [decision] = await fixtureAgentDecisions(boot.kannaHome)
  const sent = JSON.stringify(decision?.updatedInput?.answers ?? {})
  const winner = sent.includes("Narrow") ? first : second
  const loser = winner === first ? second : first
  const [winnerLabel, loserLabel] = winner === first ? ["Narrow", "Wide"] : ["Wide", "Narrow"]
  for (const page of [winner, loser]) {
    await expect(questionCard(page)).toContainText(winnerLabel)
    await expect(questionCard(page)).not.toContainText(loserLabel)
  }
  await expect(questionCard(loser).getByRole("button", { name: "Submit" })).toHaveCount(0)
  await expect(questionCard(winner).getByRole("button", { name: "Submit" })).toHaveCount(0)
  await expect(winner.getByText("Fixture agent got the answer")).toBeVisible()
  await expect(loser.getByText("Fixture agent got the answer")).toBeVisible()
  expect(await fixtureAgentDecisions(boot.kannaHome)).toHaveLength(1)
  await first.close()
  await second.close()
})
