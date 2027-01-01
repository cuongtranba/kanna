import { test, expect, type Page } from "@playwright/test"
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"

const PROJECT_ID = "e2e-harness-project"
const PROJECT_TITLE = "harness-demo"

let boot: KannaBoot | undefined

test.beforeAll(async () => {
  boot = await bootKanna({
    seed: async (kannaHome) => {
      const projectPath = join(kannaHome, PROJECT_TITLE)
      await mkdir(projectPath, { recursive: true })
      await mkdir(join(kannaHome, ".kanna", "data"), { recursive: true })
      const opened = { v: 3, type: "project_opened", timestamp: 1, projectId: PROJECT_ID, localPath: projectPath, title: PROJECT_TITLE }
      const harness = {
        v: 3,
        type: "project_harness_set",
        timestamp: 2,
        projectId: PROJECT_ID,
        harness: {
          boundary: "workspace",
          network: "open",
          allowedDomains: [],
          sections: { genui: true, mermaid: true, workflow: true },
          identity: "coding",
          defaults: {},
        },
      }
      await writeFile(join(kannaHome, ".kanna", "data", "projects.jsonl"), `${JSON.stringify(opened)}\n${JSON.stringify(harness)}\n`)
    },
  })
})

test.afterAll(async () => {
  await boot?.stop()
})

async function openHarnessDialog(page: Page): Promise<void> {
  await page.getByRole("group", { name: "Sidebar view" }).getByRole("button", { name: "By project" }).click()
  await page.getByText(PROJECT_TITLE, { exact: true }).first().hover()
  await page.getByRole("button", { name: "Project options" }).first().click()
  await page.getByRole("menuitem", { name: "Harness" }).click()
  await expect(page.getByRole("dialog")).toContainText("Harness")
}

test("a project's boundary is saved from the sidebar menu and survives a reload", async ({ page }) => {
  if (!boot) throw new Error("boot was not initialized")
  await page.goto(boot.baseUrl)
  await expect(page.locator("[data-sidebar]")).toBeVisible({ timeout: 30_000 })

  await openHarnessDialog(page)
  await expect(page.getByRole("dialog").getByRole("button", { name: "Workspace", exact: true })).toHaveAttribute("aria-pressed", "true")
  await page.getByRole("dialog").getByRole("button", { name: "Full access", exact: true }).click()
  await expect(page.getByRole("dialog")).toContainText("write anywhere on this machine, including files outside the project")
  await page.getByRole("button", { name: "Save", exact: true }).click()
  await expect(page.getByRole("dialog")).toBeHidden()

  await page.reload()
  await expect(page.locator("[data-sidebar]")).toBeVisible({ timeout: 30_000 })
  await openHarnessDialog(page)
  await expect(page.getByRole("dialog").getByRole("button", { name: "Full access", exact: true })).toHaveAttribute("aria-pressed", "true")
})
