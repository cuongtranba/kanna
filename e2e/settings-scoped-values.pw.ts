import { test, expect, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "./boot"
import { seedWorkspace } from "./workspace-fixture"

const ENV_VALUE = "fixture-env-value-not-real-0000"
const HEADER_VALUE = "fixture-header-value-not-real-0000"
const SAVED_INSTRUCTIONS = "Fixture instructions that were saved."
const UNSAVED_INSTRUCTIONS = "Fixture instructions that were never saved."

let boot: KannaBoot | undefined

test.beforeAll(async () => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) } })
})

test.afterAll(async () => {
  await boot?.stop()
})

function started(): KannaBoot {
  if (!boot) throw new Error("boot failed")
  return boot
}

async function openSection(page: Page, id: string) {
  await page.goto(`${started().baseUrl}/settings/${id}`)
  await expect(page.locator("[aria-current=page]").first()).toBeVisible()
}

function fieldUnder(page: Page, label: string) {
  return page.locator("div.grid", { has: page.getByText(label, { exact: true }) }).locator("textarea")
}

async function addServer(page: Page, name: string, fill: () => Promise<void>) {
  await page.getByRole("button", { name: "Add server" }).first().click()
  await expect(page.getByRole("heading", { name: "Add MCP server" })).toBeVisible()
  await page.getByPlaceholder("fs").fill(name)
  await fill()
  await page.getByRole("button", { name: "Add server" }).last().click()
  await expect(page.getByRole("listitem").filter({ hasText: name })).toBeVisible()
}

async function expectListHidesSecrets(page: Page) {
  await expect(page.getByRole("heading", { name: "Custom MCP servers" })).toBeVisible()
  const text = await page.locator("body").innerText()
  expect(text).not.toContain(ENV_VALUE)
  expect(text).not.toContain(HEADER_VALUE)
  expect(await page.content()).not.toContain(ENV_VALUE)
  expect(await page.content()).not.toContain(HEADER_VALUE)
}

test("synthetic MCP env and header values stay with their own server: the server list never renders them, each server's editor holds only its own, and a reload keeps both", async ({ page }) => {
  await openSection(page, "mcp-servers")
  await addServer(page, "fixture-env", async () => {
    await page.getByPlaceholder("/usr/local/bin/mcp-filesystem").fill("/usr/bin/false")
    await fieldUnder(page, "Env (KEY=value, one per line)").fill(`FIXTURE_ENV=${ENV_VALUE}`)
  })
  await addServer(page, "fixture-header", async () => {
    await page.getByRole("combobox").first().click()
    await page.getByRole("option", { name: "http (Streamable HTTP)" }).click()
    await page.getByPlaceholder("https://example.com/mcp").fill("http://127.0.0.1:9/mcp")
    await fieldUnder(page, "Headers (Key: value, one per line)").fill(`X-Fixture: ${HEADER_VALUE}`)
  })
  await expectListHidesSecrets(page)
  await page.reload()
  await expectListHidesSecrets(page)

  await page.getByRole("button", { name: "Edit fixture-env" }).click()
  await expect(fieldUnder(page, "Env (KEY=value, one per line)")).toHaveValue(`FIXTURE_ENV=${ENV_VALUE}`)
  expect(await page.content()).not.toContain(HEADER_VALUE)
  await page.getByRole("button", { name: "Cancel" }).click()

  await page.getByRole("button", { name: "Edit fixture-header" }).click()
  await expect(fieldUnder(page, "Headers (Key: value, one per line)")).toHaveValue(`X-Fixture: ${HEADER_VALUE}`)
  expect(await page.content()).not.toContain(ENV_VALUE)
  await fieldUnder(page, "Headers (Key: value, one per line)").fill("X-Fixture: changed-then-cancelled")
  await page.getByRole("button", { name: "Cancel" }).click()
  await page.reload()
  await page.getByRole("button", { name: "Edit fixture-header" }).click()
  await expect(fieldUnder(page, "Headers (Key: value, one per line)")).toHaveValue(`X-Fixture: ${HEADER_VALUE}`)
})

test("an unsaved Global instructions edit is dropped by a reload while the saved text stays", async ({ page }) => {
  await openSection(page, "instructions")
  const field = page.getByRole("textbox", { name: "Global instructions" })
  await field.fill(SAVED_INSTRUCTIONS)
  await page.getByRole("button", { name: "Save" }).click()
  await expect(page.getByRole("button", { name: "Saved" })).toBeVisible()
  await field.fill(UNSAVED_INSTRUCTIONS)
  await page.reload()
  await expect(page.getByRole("textbox", { name: "Global instructions" })).toHaveValue(SAVED_INSTRUCTIONS)
})
