import { test, expect, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

const SESSION = fixtureSessions(0)[0]!
const WHITE_PAGE = [255, 255, 255]
const CONTEXT_LOSS_WAIT = { timeout: 15_000 }

test.use({ launchOptions: { args: ["--enable-unsafe-swiftshader"] } })

let boot: KannaBoot | undefined
let chatId = ""

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) } })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  await wsCommand(page, "setting", { type: "settings.writeAppSettingsPatch", patch: { rendering: { terminalWebgl: true } } })
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds: [SESSION.id] }))
  chatId = String(imported.result?.results?.[0]?.chatId)
  await page.close()
})

test.afterAll(async () => {
  await boot?.stop()
})

async function openTerminal(page: Page) {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot.baseUrl}/chat/${chatId}`)
  await page.locator("[contenteditable='true']").filter({ visible: true }).first().click()
  const inspector = page.getByRole("region", { name: "Inspector" })
  if (!(await inspector.isVisible())) await page.keyboard.press("ControlOrMeta+b")
  await inspector.getByRole("tab", { name: "Terminal" }).click()
  await inspector.getByRole("button", { name: "New terminal" }).click()
  return page.locator(".kanna-terminal")
}

async function drawn(page: Page) {
  const picture = (await page.locator(".kanna-terminal .xterm-screen").screenshot()).toString("base64")
  return page.evaluate(async (data) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob())
    const context = new OffscreenCanvas(image.width, image.height).getContext("2d")
    if (!context) throw new Error("no 2D canvas to read the picture with")
    context.drawImage(image, 0, 0)
    const pixels = context.getImageData(0, 0, image.width, image.height).data
    const isDark = (offset: number) => (pixels[offset] ?? 0) < 128
    return {
      hasDarkText: Array.from({ length: pixels.length / 4 }, (_, index) => index * 4).some(isDark),
      emptyCorner: [...pixels.slice(-4, -1)],
    }
  }, picture)
}

test("the shown terminal holds a WebGL context only while it is shown, and it is readable in the light theme, and losing the context keeps its text and its keyboard", async ({ page }) => {
  const terminal = await openTerminal(page)
  const canvases = terminal.locator("canvas")
  const pageRows = terminal.locator(".xterm-rows")
  await expect(canvases).not.toHaveCount(0)
  await expect(pageRows).toHaveCount(0)
  await expect.poll(() => drawn(page)).toEqual({ hasDarkText: true, emptyCorner: WHITE_PAGE })
  await terminal.click()
  await page.keyboard.type("echo DRAWN_$((40+2))")
  await page.keyboard.press("Enter")

  await page.locator('[role="tab"]').filter({ hasText: SESSION.title }).click()
  await expect(canvases).toHaveCount(0)
  await expect(pageRows).toContainText("DRAWN_42")
  await page.locator('[role="tab"]').filter({ hasText: /^Terminal / }).click()
  await expect(canvases).not.toHaveCount(0)
  await expect(pageRows).toHaveCount(0)

  await terminal.evaluate((element) => {
    for (const canvas of element.querySelectorAll("canvas")) canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext()
  })
  await expect(pageRows).toContainText("DRAWN_42", CONTEXT_LOSS_WAIT)
  await terminal.click()
  await page.keyboard.type("echo AFTER_$((40+2))")
  await page.keyboard.press("Enter")
  await expect(pageRows).toContainText("AFTER_42")
})
