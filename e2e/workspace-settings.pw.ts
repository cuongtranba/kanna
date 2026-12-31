import { test, expect } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { seedWorkspace } from "#e2e/workspace-fixture.ts"

const SECTIONS: ReadonlyArray<[group: string, id: string, label: string]> = [
  ["Workspace", "general", "General"],
  ["Workspace", "notifications", "Notifications"],
  ["Workspace", "keybindings", "Keybindings"],
  ["Agents", "providers", "Providers"],
  ["Agents", "models", "Models"],
  ["Agents", "subagents", "Subagents"],
  ["Agents", "memory", "Memory"],
  ["Authoring", "skills", "Skills"],
  ["Authoring", "snippets", "Text snippets"],
  ["Authoring", "instructions", "Instructions"],
  ["Extensions", "plugins", "Plugins"],
  ["Connections", "mcp-servers", "MCP servers"],
  ["Connections", "mcp-sources", "MCP sources"],
  ["Connections", "remote-mcp", "Remote MCP"],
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

test("every settings section opens from the keyboard alone: Tab reaches its group button with a visible ring, Enter opens and selects it, and Tab then reaches the section's own controls", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  for (const [group, id, label] of SECTIONS) {
    await page.goto(`${boot.baseUrl}/settings/general`)
    await expect(page.getByRole("heading", { level: 1, name: "General" })).toBeVisible()
    const target = page.getByRole("group", { name: group }).getByRole("button", { name: label, exact: true })
    await page.locator("body").evaluate((body) => { body.tabIndex = -1; body.focus(); body.removeAttribute("tabindex") })
    for (let step = 0; step < 200 && !(await target.evaluate((element) => element === document.activeElement)); step += 1) await page.keyboard.press("Tab")
    await expect(target).toBeFocused()
    expect(await target.evaluate((element) => element.matches(":focus-visible") && getComputedStyle(element).outlineStyle !== "none")).toBe(true)
    await page.keyboard.press("Enter")
    await expect(page).toHaveURL(`${boot.baseUrl}/settings/${id}`)
    await expect(target).toHaveAttribute("aria-current", "page")
    const heading = page.getByRole("heading", { level: 1, name: label, exact: true })
    await expect(heading).toBeVisible()
    const controls = await heading.evaluate((title) => {
      let scroller = title.parentElement
      while (scroller && getComputedStyle(scroller).overflowY !== "auto") scroller = scroller.parentElement
      if (!scroller) return 0
      return [...scroller.querySelectorAll<HTMLElement>("a[href], button, input, select, textarea, [tabindex]")].filter((element) => element.tabIndex >= 0 && !element.matches(":disabled") && element.getClientRects().length > 0).length
    })
    let reached = controls === 0
    for (let step = 0; step < 40 && !reached; step += 1) {
      await page.keyboard.press("Tab")
      reached = await heading.evaluate((title) => {
        let scroller = title.parentElement
        while (scroller && getComputedStyle(scroller).overflowY !== "auto") scroller = scroller.parentElement
        const active = document.activeElement
        return active instanceof HTMLElement && Boolean(scroller?.contains(active)) && active.getClientRects().length > 0 && active.matches(":focus-visible")
      })
    }
    expect(reached, `${label}: Tab reaches one of its ${controls} controls`).toBe(true)
  }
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

test("every settings section says its name once, in the page heading, and its content starts at the heading's left edge", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  for (const [, id, label] of SECTIONS) {
    await page.goto(`${boot.baseUrl}/settings/${id}`)
    const heading = page.getByRole("heading", { level: 1, name: label, exact: true })
    await expect(heading).toBeVisible()
    await expect(page.getByRole("heading", { name: label, exact: true }), `${label} is named twice`).toHaveCount(1)
    const offset = () => heading.evaluate((title) => {
      const section = title.closest(".kanna-settings-section-in")
      const body = section?.children[1]
      const first = body?.querySelector("h2, p, button, input, li, [role='group']")
      if (!first) return null
      let left = first.getBoundingClientRect().left
      for (let node = first.parentElement; node && node !== section; node = node.parentElement) left = Math.min(left, node.getBoundingClientRect().left)
      return Math.round(left - title.getBoundingClientRect().left)
    })
    await expect.poll(offset, `${label} content is inset from its heading`).toBe(0)
  }
})

test("in a narrow window with both rails docked, a keybinding keeps its name readable and its field inside the page", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  for (const width of [801, 1024]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto(`${boot.baseUrl}/settings/keybindings`)
    const field = page.getByRole("textbox", { name: "Toggle right sidebar", exact: true })
    await expect(field).toBeVisible()
    const name = page.getByRole("group", { name: "Toggle right sidebar", exact: true }).getByText("Toggle right sidebar", { exact: true })
    const nameBox = await name.boundingBox()
    const fieldBox = await field.boundingBox()
    expect(nameBox?.width ?? 0, `name width at ${width} px`).toBeGreaterThanOrEqual(160)
    expect((fieldBox?.x ?? 0) + (fieldBox?.width ?? width + 1), `field right edge at ${width} px`).toBeLessThanOrEqual(width)
  }
})

test("the Skills search field shows a focus outline when the keyboard reaches it", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.goto(`${boot.baseUrl}/settings/skills`)
  const search = page.getByRole("searchbox")
  await search.focus()
  await expect(search).toBeFocused()
  const outlined = await search.evaluate((field) => [field, field.parentElement].some((node) => node !== null && getComputedStyle(node).outlineStyle !== "none"))
  expect(outlined).toBe(true)
})
