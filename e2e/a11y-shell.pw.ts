import { test, expect, type Page } from "@playwright/test"
import AxeBuilder from "@axe-core/playwright"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "./boot"
import { fixtureSessions, seedWorkspace } from "./workspace-fixture"
import { wsCommand } from "./ws-command"

const WCAG_AA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]
const RULES_FAILING_ON_MAIN = ["meta-viewport", "nested-interactive"]
const ELEMENTS_FAILING_ON_MAIN = [".kanna-sidebar-shell [role=separator]"]

let boot: KannaBoot | undefined
let projectId = ""
let stackId = ""

test.describe.configure({ mode: "serial" })

async function openProject(page: Page, home: string, relative: string): Promise<string> {
  const opened = JSON.parse(await wsCommand(page, `open-${relative}`, { type: "project.open", localPath: join(home, relative) }))
  return opened.result?.projectId ?? ""
}

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) } })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: fixtureSessions(0).map((session) => session.id) })
  projectId = await openProject(page, boot.kannaHome, "work/alpha/kanna-app")
  const beta = await openProject(page, boot.kannaHome, "work/beta/kanna-app")
  const created = JSON.parse(await wsCommand(page, "stack", { type: "stack.create", title: "Fixture platform stack", projectIds: [projectId, beta] }))
  stackId = created.result?.stackId ?? ""
  await page.close()
  if (!projectId || !stackId) throw new Error("fixture setup failed")
})

test.afterAll(async () => {
  await boot?.stop()
})

function pages(): Array<[name: string, path: string]> {
  return [["Home", "/"], ["Projects", "/projects"], ["Automations", "/automations"], ["Project", `/projects/${projectId}`], ["Stack", `/stacks/${stackId}`]]
}

for (const scheme of ["light", "dark"] as const) {
  for (const width of [1440, 390]) {
    test(`the workspace pages pass WCAG 2.1 AA checks at ${width} px in ${scheme} mode`, async ({ page }) => {
      if (!boot) throw new Error("boot failed")
      await page.emulateMedia({ colorScheme: scheme })
      await page.setViewportSize({ width, height: 900 })
      await page.goto(`${boot.baseUrl}/projects`)
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
      expect(await page.locator("html").evaluate((root) => root.classList.contains("dark"))).toBe(scheme === "dark")
      const failures: string[] = []
      for (const [name, path] of pages()) {
        await page.goto(`${boot.baseUrl}${path}`)
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
        const builder = new AxeBuilder({ page }).withTags(WCAG_AA).disableRules(RULES_FAILING_ON_MAIN)
        for (const selector of ELEMENTS_FAILING_ON_MAIN) builder.exclude(selector)
        const { violations } = await builder.analyze()
        for (const violation of violations) failures.push(`${name}: ${violation.id} on ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`)
      }
      expect(failures).toEqual([])
    })
  }
}

test("767 px is a phone: one header, drawer closes on Escape and gives focus back; 768 px is a desktop tab strip", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 767, height: 900 })
  await page.goto(`${boot.baseUrl}/projects`)
  const menu = page.locator("[data-pane-tab-strip]").getByRole("button", { name: "Open sidebar" })
  await expect(page.locator("[data-active-destination]")).toHaveText("Projects")
  await expect(page.getByRole("tablist", { name: "Open tabs" })).toHaveCount(0)
  for (const control of [menu, page.getByRole("button", { name: /^Switch tab, \d+ open$/ })]) {
    const box = await control.boundingBox()
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44)
  }
  await menu.click()
  const workspace = page.getByRole("navigation", { name: "Workspace" })
  await expect(workspace).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(workspace).toBeHidden()
  await expect(menu).toBeFocused()

  await page.setViewportSize({ width: 768, height: 900 })
  await expect(page.getByRole("tablist", { name: "Open tabs" })).toBeVisible()
  await expect(page.locator("[data-active-destination]")).toHaveCount(0)
  await expect(page.getByRole("navigation", { name: "Workspace" })).toBeVisible()
})
