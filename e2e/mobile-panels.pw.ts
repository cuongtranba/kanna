import { test, expect, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"

const PHONE = { width: 390, height: 844 }
const DRAWER_WIDTH = 250

let boot: KannaBoot | undefined

test.use({ viewport: PHONE, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })

test.beforeAll(async () => {
  boot = await bootKanna()
})

test.afterAll(async () => {
  await boot?.stop()
})

async function openHome(page: Page): Promise<void> {
  if (!boot) throw new Error("boot failed")
  await page.goto(boot.baseUrl)
  await page.waitForSelector(".kanna-sidebar-shell", { state: "attached" })
}

async function sampleShellRight(page: Page, durationMs: number): Promise<number[]> {
  return await page.evaluate(async (ms) => await new Promise<number[]>((resolve) => {
    const samples: number[] = []
    const until = performance.now() + ms
    const tick = () => {
      const shell = document.querySelector(".kanna-sidebar-shell")
      if (shell && getComputedStyle(shell).display !== "none") samples.push(Math.round(shell.getBoundingClientRect().right))
      if (performance.now() > until) return resolve(samples)
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }), durationMs)
}

test("a closed drawer being dragged is drawn at the finger, not hidden until release", async ({ page }) => {
  await openHome(page)

  const drawn = await page.evaluate(() => {
    document.documentElement.classList.add("kanna-drawer-dragging")
    document.documentElement.style.setProperty("--kanna-drawer-progress", "0.5")
    const shell = document.querySelector(".kanna-sidebar-shell")
    if (!shell || getComputedStyle(shell).display === "none") return null
    const box = shell.getBoundingClientRect()
    return { width: Math.round(box.width), right: Math.round(box.right) }
  })

  expect(drawn).toEqual({ width: DRAWER_WIDTH, right: DRAWER_WIDTH / 2 })
})

test("tapping the menu slides the drawer in rather than popping it open", async ({ page }) => {
  await openHome(page)
  const menu = page.getByRole("button", { name: "Open sidebar" })
  await expect(menu).toBeVisible()
  const samples = sampleShellRight(page, 700)
  await menu.click()
  const rights = await samples

  expect(rights.some((right) => right > 0 && right < DRAWER_WIDTH - 1)).toBe(true)
  await expect.poll(() => page.locator(".kanna-sidebar-shell").evaluate((shell) => Math.round(shell.getBoundingClientRect().right))).toBe(DRAWER_WIDTH)
})

test("a phone dialog opens at rest, centred on the screen as on desktop, with no entry animation and no rising bottom sheet", async ({ page }) => {
  await openHome(page)
  await page.keyboard.press("Control+k")
  const dialog = page.getByRole("dialog").last()
  await expect(dialog).toBeVisible()

  const placed = await dialog.evaluate((el) => {
    const box = el.getBoundingClientRect()
    const overlay = document.querySelector(".kanna-dialog-overlay")
    return {
      animation: getComputedStyle(el).animationName,
      transform: getComputedStyle(el).transform,
      overlayAnimation: overlay ? getComputedStyle(overlay).animationName : null,
      overlayState: overlay?.getAttribute("data-state") ?? null,
      centreX: Math.round((box.left + box.right) / 2),
      centreY: Math.round((box.top + box.bottom) / 2),
      inside: box.left >= 0 && box.right <= window.innerWidth && box.top >= 0 && box.bottom <= window.innerHeight,
    }
  })

  expect(placed).toEqual({ animation: "none", transform: "none", overlayAnimation: "none", overlayState: "open", centreX: PHONE.width / 2, centreY: PHONE.height / 2, inside: true })
})

async function dialogBlur(page: Page): Promise<{ overlay: string | null; shell: string | null }> {
  return await page.evaluate(() => {
    const overlay = document.querySelector(".kanna-dialog-overlay")
    const shell = document.querySelector(".kanna-behind-modal")
    return { overlay: overlay ? getComputedStyle(overlay).backdropFilter : null, shell: shell ? getComputedStyle(shell).filter : null }
  })
}

test("a light dialog blurs the app through its dim layer as the reference does, and closing it leaves the app unblurred", async ({ page }) => {
  await openHome(page)
  await page.keyboard.press("Control+k")
  await expect(page.getByRole("dialog").last()).toBeVisible()
  expect(await dialogBlur(page)).toEqual({ overlay: "blur(4px)", shell: "none" })

  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await expect.poll(() => dialogBlur(page)).toEqual({ overlay: null, shell: "none" })
})

test("a dark dialog keeps the blur on the app shell, outside the light reference, and removes it on close", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" })
  await openHome(page)
  await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains("dark"))).toBe(true)
  await page.keyboard.press("Control+k")
  await expect(page.getByRole("dialog").last()).toBeVisible()
  expect(await dialogBlur(page)).toEqual({ overlay: "none", shell: "blur(4px)" })

  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await expect.poll(() => dialogBlur(page)).toEqual({ overlay: null, shell: "none" })
})

test("closing the New project dialog returns focus to the New project button that opened it, not to the page body", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.goto(boot.baseUrl + "/projects")
  const opener = page.getByRole("button", { name: "New project" }).filter({ visible: true }).first()
  await opener.focus()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("dialog", { name: "New project" })).toBeVisible()

  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await expect(opener).toBeFocused()
})

test("with reduced motion the drawer opens without travelling", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await openHome(page)
  const menu = page.getByRole("button", { name: "Open sidebar" })
  await expect(menu).toBeVisible()
  const samples = sampleShellRight(page, 500)
  await menu.click()
  const rights = await samples

  expect(rights.length).toBeGreaterThan(0)
  expect(rights.every((right) => right === DRAWER_WIDTH)).toBe(true)
})

test("a desktop dialog opens at rest in one frame instead of scaling in or rising as a sheet", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await openHome(page)
  await page.keyboard.press("Control+k")
  const dialog = page.getByRole("dialog").last()
  await expect(dialog).toBeVisible()

  expect(await dialog.evaluate((el) => ({ animation: getComputedStyle(el).animationName, transform: getComputedStyle(el).transform }))).toEqual({ animation: "none", transform: "none" })
})
