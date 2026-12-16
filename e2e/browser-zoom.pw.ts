import { test, expect, chromium, type BrowserContext, type Page } from "@playwright/test"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "./boot"
import { fixtureSessions, seedWorkspace } from "./workspace-fixture"
import { wsCommand } from "./ws-command"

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
  await expect(page.getByRole("textbox", { name: "Chat input" })).toBeVisible()
  expect(await viewport(page)).toEqual({ width: 1440, devicePixelRatio: 1, pinchScale: 1, windowWidth: 1440 })

  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker")
  expect(await worker.evaluate(`${SET_ACTIVE_TAB_ZOOM}(2)`)).toBe(2)
  await expect.poll(() => viewport(page)).toEqual({ width: 720, devicePixelRatio: 2, pinchScale: 1, windowWidth: 1440 })

  await expect(page.getByRole("button", { name: "Open sidebar" })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(720)
  expect(await contentPastRightEdge(page)).toEqual([])

  await page.getByRole("button", { name: "Open sidebar" }).click()
  for (const name of ["Home", "Projects", "Settings"]) await expect(page.getByRole("button", { name, exact: true }).or(page.getByRole("link", { name, exact: true })).first()).toBeInViewport()
  expect(await contentPastRightEdge(page)).toEqual([])
  await page.getByRole("button", { name: "Close sidebar" }).click()

  await page.getByRole("textbox", { name: "Chat input" }).click()
  await page.keyboard.press("ControlOrMeta+b")
  await page.getByRole("button", { name: /^Switch tab/ }).click()
  await page.getByRole("navigation", { name: "Open tabs" }).getByRole("button", { name: "Inspector", exact: true }).click()
  const inspector = page.getByRole("region", { name: "Inspector" })
  for (const name of ["Changes", "Terminal", "Activity", "Artifacts", "Context"]) await expect(inspector.getByRole("tab", { name })).toBeInViewport({ ratio: 1 })
  expect(await contentPastRightEdge(page)).toEqual([])
})
