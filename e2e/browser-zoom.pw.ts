import { test, expect, chromium, type BrowserContext, type Page } from "@playwright/test"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

const EXTENSION = join(import.meta.dirname, "fixture-browser-zoom")
const SET_ACTIVE_TAB_ZOOM = `(async (factor) => {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true })
  await chrome.tabs.setZoom(tab.id, factor)
  return chrome.tabs.getZoom(tab.id)
})`

let boot: KannaBoot | undefined
let context: BrowserContext | undefined
let profile = ""

test.beforeAll(async () => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) } })
  profile = mkdtempSync(join(tmpdir(), "kanna-zoom-profile-"))
  context = await chromium.launchPersistentContext(profile, {
    channel: "chromium",
    viewport: null,
    args: [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`, "--window-size=1440,900"],
    proxy: { server: "http://127.0.0.1:9", bypass: "localhost,127.0.0.1,::1" },
  })
})

test.afterAll(async () => {
  await context?.close()
  if (profile) rmSync(profile, { recursive: true, force: true })
  await boot?.stop()
})

function viewport(page: Page) {
  return page.evaluate(() => ({ width: window.innerWidth, devicePixelRatio: window.devicePixelRatio, pinchScale: window.visualViewport?.scale ?? 1, windowWidth: window.outerWidth }))
}

function contentPastRightEdge(page: Page) {
  return page.evaluate(() => [...document.querySelectorAll("body *")]
    .filter((element) => {
      const box = element.getBoundingClientRect()
      return box.width > 0 && box.height > 0 && box.right > window.innerWidth + 1
    })
    .map((element) => element.tagName + " " + (element.textContent ?? "").trim().slice(0, 30)))
}

test("real 200% browser zoom halves the CSS viewport and doubles the pixel ratio, and the chat, navigation and Inspector reflow into it with nothing past the right edge", async () => {
  if (!boot || !context) throw new Error("boot failed")
  const page = context.pages()[0] ?? await context.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const sessions = fixtureSessions(0)
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: sessions.map((session) => session.id) }))
  const chatId = imported.result?.results?.[0]?.chatId
  await page.goto(`${boot.baseUrl}/chat/${chatId}`)
  await expect(page.getByRole("textbox", { name: "Session input" })).toBeVisible()
  expect(await viewport(page)).toEqual({ width: 1440, devicePixelRatio: 1, pinchScale: 1, windowWidth: 1440 })

  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker")
  expect(await worker.evaluate(`${SET_ACTIVE_TAB_ZOOM}(2)`)).toBe(2)
  await expect.poll(() => viewport(page)).toEqual({ width: 720, devicePixelRatio: 2, pinchScale: 1, windowWidth: 1440 })

  await expect(page.getByRole("button", { name: "Open sidebar" })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(720)
  expect(await contentPastRightEdge(page)).toEqual([])

  await page.getByRole("button", { name: "Open sidebar" }).click()
  for (const name of ["Home", "Projects", "Settings"]) {
    const destination = page.getByRole("button", { name, exact: true }).or(page.getByRole("link", { name, exact: true })).first()
    await destination.scrollIntoViewIfNeeded()
    await expect(destination).toBeInViewport({ ratio: 1 })
  }
  expect(await contentPastRightEdge(page)).toEqual([])
  await page.getByRole("button", { name: "Close sidebar" }).click()

  await page.getByRole("textbox", { name: "Session input" }).click()
  await page.keyboard.press("ControlOrMeta+b")
  await page.getByRole("button", { name: /^Switch tab/ }).click()
  await page.getByRole("navigation", { name: "Open tabs" }).getByRole("button", { name: "Inspector", exact: true }).click()
  const inspector = page.getByRole("region", { name: "Inspector" })
  for (const name of ["Overview", "Changes", "Terminal", "Activity", "Artifacts"]) await expect(inspector.getByRole("tab", { name })).toBeInViewport({ ratio: 1 })
  expect(await contentPastRightEdge(page)).toEqual([])
})

test("the Inspector toggle is named and says whether the Inspector is shown, and at real 200% zoom it opens and closes from the keyboard with focus moving into the Inspector and back to the composer", async () => {
  if (!boot || !context) throw new Error("boot failed")
  const page = await context.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const sessions = fixtureSessions(0)
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: sessions.map((session) => session.id) }))
  const betaIndex = sessions.findIndex((session) => session.title === "Review sidebar spacing on mobile")
  await page.goto(`${boot.baseUrl}/chat/${imported.result?.results?.[betaIndex]?.chatId}`)
  const composer = page.getByRole("textbox", { name: "Session input" }).filter({ visible: true })
  await expect(composer).toBeVisible()
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker")
  expect(await worker.evaluate(`${SET_ACTIVE_TAB_ZOOM}(1)`)).toBe(1)
  await expect.poll(() => viewport(page)).toEqual({ width: 1440, devicePixelRatio: 1, pinchScale: 1, windowWidth: 1440 })

  const toggle = page.getByRole("button", { name: /^Inspector\b/ })
  const inspector = page.getByRole("region", { name: "Inspector" })
  const selectedSection = inspector.locator('[role="tab"][aria-selected="true"]')
  await expect(toggle).toHaveAttribute("aria-pressed", "false")
  await toggle.click()
  await expect(inspector).toBeVisible()
  await expect(toggle).toHaveAttribute("aria-pressed", "true")
  await toggle.click()
  await expect(inspector).toHaveCount(0)
  await expect(toggle).toHaveAttribute("aria-pressed", "false")

  expect(await worker.evaluate(`${SET_ACTIVE_TAB_ZOOM}(2)`)).toBe(2)
  await expect.poll(() => viewport(page)).toEqual({ width: 720, devicePixelRatio: 2, pinchScale: 1, windowWidth: 1440 })
  await expect(toggle).toBeInViewport()
  await expect(toggle).toHaveAttribute("aria-pressed", "false")

  await toggle.focus()
  await page.keyboard.press("Enter")
  await expect(selectedSection).toBeFocused()
  await expect(selectedSection).toBeInViewport()
  for (const name of ["Overview", "Changes", "Terminal", "Activity", "Artifacts"]) await expect(inspector.getByRole("tab", { name })).toBeInViewport()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(720)
  expect(await contentPastRightEdge(page)).toEqual([])

  await page.keyboard.press("Shift+Tab")
  await expect(inspector.getByRole("button", { name: "Close inspector" })).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(inspector).toHaveCount(0)
  await expect(composer).toBeFocused()
  await expect(toggle).toHaveAttribute("aria-pressed", "false")

  await page.keyboard.press("ControlOrMeta+b")
  await expect(selectedSection).toBeFocused()
  await page.keyboard.press("ControlOrMeta+b")
  await expect(inspector).toHaveCount(0)
  await expect(composer).toBeFocused()
  await page.close()
})
