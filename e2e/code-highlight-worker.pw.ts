import { test, expect } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { seedWorkspace, type FixtureSession } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

const CODE_SESSION: FixtureSession = {
  id: "5e5510aa-0000-4000-8000-00000000c0de",
  project: "work/rallium",
  title: "Show the answer\n\n```ts\nconst answer: number = 42\nexport default answer\n```",
  ageMs: 60_000,
}

let boot: KannaBoot | undefined

test.beforeAll(async () => {
  boot = await bootKanna({ agent: "fixture", seed: async (home) => { await seedWorkspace(home, 0, Date.now(), [CODE_SESSION]) } })
})

test.afterAll(async () => {
  await boot?.stop()
})

test("with background coloring on, a code block in the served app is colored by a worker and keeps its text", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  await wsCommand(page, "setting", { type: "settings.writeAppSettingsPatch", patch: { rendering: { highlightInWorker: true } } })
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: [CODE_SESSION.id] }))
  const chatId = String(imported.result?.results?.[0]?.chatId)
  const warnings: string[] = []
  page.on("console", (message) => { if (message.type() === "warning") warnings.push(message.text()) })

  await page.goto(`${boot.baseUrl}/chat/${chatId}`)
  const block = page.locator("[data-transcript-scroller] code.shiki-highlighted").last()
  await expect(block).toHaveText("const answer: number = 42\nexport default answer")
  await expect(block.locator(".line")).toHaveCount(2)
  expect(page.workers().map((worker) => worker.url())).toEqual([expect.stringContaining("highlightSource")])
  expect(warnings.filter((text) => text.includes("highlight"))).toEqual([])
})
