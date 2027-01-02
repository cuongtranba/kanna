import { test, expect, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { ASK_MARK, PLAN_MARK, fixtureAgentDecisions, fixtureAgentToolDecisions } from "#e2e/fixture-agent/index.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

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
  await page.getByRole("textbox", { name: "Session input" }).waitFor()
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
  const input = first.getByRole("textbox", { name: "Session input" })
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

async function send(page: Page, text: string) {
  const input = page.getByRole("textbox", { name: "Session input" })
  await input.click()
  await page.keyboard.type(text)
  await page.keyboard.press("Enter")
}

test("a keyboard answer racing a mouse answer in another window still sends exactly one answer, and both windows show it", async ({ browser }) => {
  if (!boot) throw new Error("boot failed")
  const home = boot.kannaHome
  const before = (await fixtureAgentToolDecisions(home, "AskUserQuestion")).length
  const keyboard = await browser.newPage()
  const mouse = await browser.newPage()
  await openChat(keyboard)
  await openChat(mouse)
  await send(keyboard, `${ASK_MARK} Pick again`)
  const submit = (page: Page) => page.getByRole("button", { name: "Submit" })
  for (const page of [keyboard, mouse]) await expect(submit(page)).toBeVisible()

  await keyboard.getByRole("button", { name: /^Wide/ }).focus()
  await keyboard.keyboard.press("Enter")
  await mouse.getByRole("button", { name: /^Narrow/ }).click()
  await submit(keyboard).focus()
  const clickSubmitIfStillThere = () => mouse.evaluate(() => {
    for (const button of document.querySelectorAll("button")) if (button.textContent?.trim() === "Submit") button.click()
  })
  await Promise.all([keyboard.keyboard.press("Enter"), clickSubmitIfStillThere()])

  await expect.poll(async () => (await fixtureAgentToolDecisions(home, "AskUserQuestion")).length).toBe(before + 1)
  const sent = JSON.stringify((await fixtureAgentToolDecisions(home, "AskUserQuestion")).at(-1)?.updatedInput?.answers ?? {})
  const winner = sent.includes("Wide") ? "Wide" : "Narrow"
  for (const page of [keyboard, mouse]) {
    await expect(submit(page)).toHaveCount(0)
    await expect(page.getByText("Fixture agent got the answer").last()).toBeVisible()
  }
  expect(sent).toContain(winner)
  expect(await fixtureAgentToolDecisions(home, "AskUserQuestion")).toHaveLength(before + 1)
  await keyboard.close()
  await mouse.close()
})

test("a plan can be sent back with suggested edits, an abandoned edit sends nothing, and a later plan is approved from the keyboard in one window and shown approved in the other", async ({ browser }) => {
  if (!boot) throw new Error("boot failed")
  const home = boot.kannaHome
  const first = await browser.newPage()
  const second = await browser.newPage()
  await openChat(first)
  await openChat(second)
  await send(first, `${PLAN_MARK} Plan the rail change`)
  for (const page of [first, second]) await expect(page.getByText("Narrow the session rail to 240 px").last()).toBeVisible()

  await first.getByRole("button", { name: "Suggest Edits" }).click()
  await first.getByPlaceholder("Describe what you'd like to change...").fill("Never mind")
  await first.getByRole("button", { name: "Cancel" }).click()
  await expect(first.getByRole("button", { name: "Suggest Edits" })).toBeVisible()
  expect(await fixtureAgentToolDecisions(home, "ExitPlanMode")).toHaveLength(0)

  await first.getByRole("button", { name: "Suggest Edits" }).click()
  await first.getByPlaceholder("Describe what you'd like to change...").fill("Keep the rail at 320 px")
  await first.getByRole("button", { name: "Adjust Plan" }).click()
  await expect.poll(async () => (await fixtureAgentToolDecisions(home, "ExitPlanMode")).length).toBe(1)
  const [adjusted] = await fixtureAgentToolDecisions(home, "ExitPlanMode")
  expect(adjusted?.behavior).toBe("deny")
  expect(JSON.stringify(adjusted)).toContain("Keep the rail at 320 px")
  for (const page of [first, second]) {
    await expect(page.getByText("Fixture agent got the plan decision").last()).toBeVisible()
    await expect(page.getByRole("button", { name: "Suggest Edits" })).toHaveCount(0)
  }

  await send(second, `${PLAN_MARK} Plan it again`)
  for (const page of [first, second]) await expect(page.getByRole("button", { name: "Approve", exact: true })).toHaveCount(1)
  await first.getByRole("button", { name: "Approve", exact: true }).focus()
  await first.keyboard.press("Enter")
  await expect.poll(async () => (await fixtureAgentToolDecisions(home, "ExitPlanMode")).length).toBe(2)
  expect((await fixtureAgentToolDecisions(home, "ExitPlanMode")).at(-1)?.behavior).toBe("allow")
  for (const page of [first, second]) await expect(page.getByRole("button", { name: "Approve", exact: true })).toHaveCount(0)
  expect(await fixtureAgentToolDecisions(home, "ExitPlanMode")).toHaveLength(2)
  await first.close()
  await second.close()
})
