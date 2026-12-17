import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "./boot"
import { fixtureSessions, seedWorkspace } from "./workspace-fixture"
import { wsCommand } from "./ws-command"

let boot: KannaBoot | undefined
const projectIds = new Map<string, string>()

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) } })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: fixtureSessions(0).map((session) => session.id) })
  await page.goto(`${boot.baseUrl}/projects`)
  const saved = page.getByRole("region", { name: "Saved" })
  for (const name of ["alpha", "beta"]) {
    const id = (await saved.getByRole("button", { name: new RegExp(`kanna-app · ${name}`) }).getAttribute("data-directory-result"))?.replace("project:", "")
    if (!id) throw new Error(`fixture project missing: ${name}`)
    projectIds.set(name, id)
  }
  await page.close()
})

test.afterAll(async () => {
  await boot?.stop()
})

function projectUrl(name: string, section = ""): string {
  if (!boot) throw new Error("boot failed")
  return `${boot.baseUrl}/projects/${projectIds.get(name)}${section}`
}

function composer(page: Page) {
  return page.getByRole("textbox", { name: "What should the session do?" })
}

async function openProject(page: Page, name: string) {
  await page.goto(projectUrl(name))
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`kanna-app · ${name}`)
  await expect(composer(page)).toBeVisible()
}

async function twoTabs(browser: Browser): Promise<{ context: BrowserContext; first: Page; second: Page }> {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  return { context, first: await context.newPage(), second: await context.newPage() }
}

test("a start draft typed in one tab survives a reload after another tab, opened earlier, changes a filter", async ({ browser }) => {
  const { context, first, second } = await twoTabs(browser)
  await openProject(first, "alpha")
  await openProject(second, "alpha")
  await composer(first).fill("alpha draft from the first tab")
  await second.getByRole("navigation", { name: "Project sections" }).getByRole("button", { name: "Sessions" }).click()
  await second.locator("[data-session-filters]").getByRole("button", { name: /Idle/ }).click()
  await first.reload()
  await expect(composer(first)).toHaveValue("alpha draft from the first tab")
  await second.reload()
  await expect(second.locator("[data-session-filters]").getByRole("button", { name: /Idle/ })).toHaveAttribute("aria-pressed", "true")
  await context.close()
})

test("a start draft typed in one tab survives a reload after another tab writes a draft for the same-named project", async ({ browser }) => {
  const { context, first, second } = await twoTabs(browser)
  await openProject(first, "alpha")
  await openProject(second, "beta")
  await composer(first).fill("alpha draft only")
  await composer(second).fill("beta draft only")
  await first.reload()
  await expect(composer(first)).toHaveValue("alpha draft only")
  await second.reload()
  await expect(composer(second)).toHaveValue("beta draft only")
  await first.goto(projectUrl("beta"))
  await expect(first.getByRole("heading", { level: 1 })).toHaveText("kanna-app · beta")
  await expect(composer(first)).toHaveValue("")
  await first.goBack()
  await expect(composer(first)).toHaveValue("alpha draft only")
  await context.close()
})
