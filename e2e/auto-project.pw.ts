import { test, expect, type Page } from "@playwright/test"
import { bootKanna } from "#e2e/boot.ts"
import { fixtureAgentLog, HOLD_MARK } from "#e2e/fixture-agent/index.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

function composer(page: Page) {
  return page.getByRole("region", { name: "Start a session" })
}

test("a message sent from Home without a project starts in the project it names with its attached file while the page stays on Home, and Wrong project? stops it and restarts the same message in the project the user picks", async ({ page }) => {
  test.setTimeout(120_000)
  const kanna = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) }, agent: "fixture" })
  try {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(kanna.baseUrl)
    await page.waitForSelector("[data-sidebar]", { state: "attached" })
    const sessions = fixtureSessions(0)
    const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: sessions.map((session) => session.id) }))
    expect(imported.result?.results ?? []).toHaveLength(sessions.length)
    await page.goto(kanna.baseUrl)

    const message = `Fix the flaky assembly contact test in rallium ${HOLD_MARK}`
    const field = composer(page).getByRole("textbox", { name: "What should the session do?" })
    await expect(composer(page).getByRole("combobox", { name: "Project for the new session" })).toHaveValue("")
    await field.fill(message)
    await composer(page).locator('input[type="file"]').setInputFiles({ name: "contact-trace.log", mimeType: "text/plain", buffer: Buffer.from("contact lost at step 41") })
    await expect(composer(page).getByText("contact-trace.log")).toBeVisible()
    await field.press("Enter")
    const openSession = composer(page).getByRole("button", { name: "Open session" })
    await expect(openSession).toBeVisible()
    await expect(field).toHaveText("")
    await expect(field).toBeFocused()
    await expect(page).toHaveURL(`${kanna.baseUrl}/`)
    await openSession.click()
    await expect(page).toHaveURL(/\/chat\//)
    const wrongUrl = page.url()
    const foldersPrompted = async () => (await fixtureAgentLog(kanna.kannaHome)).flatMap((entry) => (entry.kind === "prompt" && entry.prompt?.includes("flaky assembly contact") && entry.prompt.includes("contact-trace.log") ? entry.cwd?.split("/work/")[1] ?? [] : []))
    await expect.poll(foldersPrompted).toEqual(["rallium"])

    await page.getByRole("button", { name: "Wrong project?" }).click()
    await expect(field).toHaveText(message)
    const choices = composer(page).getByRole("group", { name: "Which project is this for?" })
    await expect(choices).toBeVisible()
    await choices.getByRole("button", { name: "~/work/beta/kanna-app" }).click()
    await openSession.click()
    await expect(page).toHaveURL(/\/chat\//)
    expect(page.url()).not.toBe(wrongUrl)
    await expect.poll(foldersPrompted).toEqual(["rallium", "beta/kanna-app"])
    await expect(page.getByRole("button", { name: "Wrong project?" })).toHaveCount(0)
  } finally {
    await kanna.stop()
  }
})
