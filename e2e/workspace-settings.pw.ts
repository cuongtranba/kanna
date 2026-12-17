import { test, expect } from "@playwright/test"
import { bootKanna, type KannaBoot } from "./boot"
import { seedWorkspace } from "./workspace-fixture"

const SECTIONS: ReadonlyArray<[group: string, id: string, label: string]> = [
  ["Workspace", "general", "General"],
  ["Workspace", "keybindings", "Keybindings"],
  ["Agents", "providers", "Providers"],
  ["Agents", "models", "Models"],
  ["Agents", "subagents", "Subagents"],
  ["Authoring", "skills", "Skills"],
  ["Authoring", "snippets", "Text snippets"],
  ["Authoring", "instructions", "Instructions"],
  ["Extensions", "plugins", "Plugins"],
  ["Connections", "chatgpt", "ChatGPT"],
  ["Connections", "mcp-servers", "MCP servers"],
  ["Connections", "mcp-sources", "MCP sources"],
  ["Connections", "remote-mcp", "Remote MCP"],
  ["Connections", "service-bus", "Service bus"],
  ["Connections", "beacons", "Beacons"],
]

let boot: KannaBoot | undefined

test.beforeAll(async () => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) } })
})

test.afterAll(async () => {
  await boot?.stop()
})

test("every settings section opens at its own URL and from its group, and stays selected after a reload", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  for (const [group, id, label] of SECTIONS) {
    await page.goto(`${boot.baseUrl}/settings/${id}`)
    const nav = page.getByRole("group", { name: group })
    await expect(nav.getByRole("button", { name: label, exact: true })).toHaveAttribute("aria-current", "page")
  }
  await page.goto(`${boot.baseUrl}/settings/general`)
  await page.getByRole("group", { name: "Connections" }).getByRole("button", { name: "Beacons", exact: true }).click()
  await expect(page).toHaveURL(`${boot.baseUrl}/settings/beacons`)
  await page.reload()
  await expect(page.getByRole("group", { name: "Connections" }).getByRole("button", { name: "Beacons", exact: true })).toHaveAttribute("aria-current", "page")
})

test("on a phone, Home's one header holds the menu button that opens the workspace rail", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`${boot.baseUrl}/settings/general`)
  await page.getByRole("button", { name: "Open sidebar" }).first().click()
  await page.getByRole("navigation", { name: "Workspace" }).getByRole("button", { name: "Home" }).click()
  await expect(page.getByRole("navigation", { name: "Workspace" })).toBeHidden()
  const menu = page.getByRole("button", { name: "Open sidebar" })
  await expect(menu).toHaveCount(1)
  const header = page.locator("header").filter({ has: page.getByRole("navigation", { name: "Breadcrumb" }) })
  await expect(header).toHaveCount(1)
  await expect(page.locator("[data-pane-tab-strip]")).toHaveCount(0)
  await expect(header.getByRole("button", { name: "Open sidebar" })).toHaveCount(1)
  await expect(header.locator("[data-active-destination]")).toHaveText("Home")
  await menu.click()
  await expect(page.getByRole("navigation", { name: "Workspace" })).toBeVisible()
})
