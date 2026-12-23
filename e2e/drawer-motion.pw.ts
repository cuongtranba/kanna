import { test, expect, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { seedWorkspace } from "#e2e/workspace-fixture.ts"

let boot: KannaBoot | undefined

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

test.beforeAll(async () => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) } })
})

test.afterAll(async () => {
  await boot?.stop()
})

function opener(page: Page) {
  return page.locator("header").filter({ has: page.getByRole("navigation", { name: "Breadcrumb" }) }).getByRole("button", { name: "Open sidebar" })
}

function workspaceNav(page: Page) {
  return page.getByRole("navigation", { name: "Workspace" })
}

async function recordDrawer(page: Page) {
  return page.evaluateHandle(() => {
    const recorder = {
      frames: [] as Array<{ t: number; left: number; moving: boolean; inert: boolean }>,
      tapAt: Number.NaN,
      tapWhileMoving: false,
      stop: false,
    }
    const tick = (t: number) => {
      const shell = document.querySelector("aside[data-sidebar]")
      recorder.frames.push({
        t,
        left: shell ? shell.getBoundingClientRect().left : Number.NaN,
        moving: document.documentElement.classList.contains("kanna-drawer-dragging"),
        inert: shell instanceof HTMLElement && shell.inert,
      })
      if (!recorder.stop) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
    const markInput = (event: Event) => {
      if (!Number.isNaN(recorder.tapAt)) return
      recorder.tapAt = event.timeStamp
      recorder.tapWhileMoving = document.documentElement.classList.contains("kanna-drawer-dragging")
    }
    window.addEventListener("pointerdown", markInput, { capture: true })
    window.addEventListener("keydown", markInput, { capture: true })
    window.addEventListener("touchstart", markInput, { capture: true })
    return recorder
  })
}

async function drawerAtRest(page: Page) {
  await page.waitForFunction(() => !document.documentElement.classList.contains("kanna-drawer-dragging"), undefined, { polling: "raf" })
}

async function restingCenter(page: Page, name: string) {
  await opener(page).click()
  await drawerAtRest(page)
  const box = await workspaceNav(page).getByRole("button", { name }).boundingBox()
  if (!box) throw new Error(`${name} has no box in the open drawer`)
  await page.keyboard.press("Escape")
  await drawerAtRest(page)
  await expect(workspaceNav(page)).toBeHidden()
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

async function untilMovingAndUnder(page: Page, point: { x: number; y: number }, name: string) {
  await page.waitForFunction(({ x, y, label }) => {
    if (!document.documentElement.classList.contains("kanna-drawer-dragging")) return false
    const hit = document.elementFromPoint(x, y)?.closest("button")
    return hit?.textContent?.includes(label) === true
  }, { x: point.x, y: point.y, label: name }, { polling: "raf" })
}

test("on a phone, Automations tapped while the drawer is still opening turns the drawer back at once; the drawer takes no tap or focus, the dialog gets focus, and Escape returns focus to the visible opener", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.goto(boot.baseUrl)
  const target = await restingCenter(page, "Automations")

  await opener(page).tap()
  await untilMovingAndUnder(page, target, "Automations")
  const recorder = await recordDrawer(page)
  await page.touchscreen.tap(target.x, target.y)

  const dialog = page.getByRole("dialog", { name: "Automations" })
  await expect(dialog).toBeVisible()
  await drawerAtRest(page)
  await expect(workspaceNav(page)).toBeHidden()
  const run = await recorder.evaluate((r) => { r.stop = true; return { frames: r.frames, tapAt: r.tapAt, tapWhileMoving: r.tapWhileMoving } })
  expect(run.tapWhileMoving).toBe(true)
  const after = run.frames.filter((frame) => frame.t > run.tapAt && frame.moving)
  expect(after.length).toBeGreaterThan(0)
  expect(Math.max(...after.map((frame) => frame.left))).toBeLessThan(-1)
  expect(after.at(-1)?.left ?? 0).toBeLessThan(-200)
  expect(after.slice(2).every((frame) => frame.inert)).toBe(true)
  expect(await dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true)

  await page.keyboard.press("Escape")
  await expect(dialog).toBeHidden()
  await expect(opener(page)).toBeFocused()
})

test("on a phone, Escape while the drawer opens turns it back, and the opener tapped while it closes opens it again, ending open and usable", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.goto(boot.baseUrl)
  const target = await restingCenter(page, "Automations")
  const openerBox = await opener(page).boundingBox()
  if (!openerBox) throw new Error("the opener has no box")

  await opener(page).tap()
  await untilMovingAndUnder(page, target, "Automations")
  const closing = await recordDrawer(page)
  await page.keyboard.press("Escape")
  await page.waitForFunction(() => {
    const shell = document.querySelector("aside[data-sidebar]")
    return document.documentElement.classList.contains("kanna-drawer-dragging") && shell !== null && shell.getBoundingClientRect().left < -150
  }, undefined, { polling: "raf", timeout: 5000 })
  const turned = await closing.evaluate((r) => { r.stop = true; return { frames: r.frames, tapAt: r.tapAt } })
  const afterEscape = turned.frames.filter((frame) => frame.t > turned.tapAt && frame.moving)
  expect(Math.max(...afterEscape.map((frame) => frame.left))).toBeLessThan(-1)

  await page.touchscreen.tap(openerBox.x + openerBox.width / 2, openerBox.y + openerBox.height / 2)
  await drawerAtRest(page)
  await expect(workspaceNav(page)).toBeVisible()
  const shell = page.locator("aside[data-sidebar]")
  expect(await shell.evaluate((node) => Math.round(node.getBoundingClientRect().left))).toBe(0)
  expect(await shell.evaluate((node) => node instanceof HTMLElement && node.inert)).toBe(false)
  await workspaceNav(page).getByRole("button", { name: "Automations" }).tap()
  await expect(page.getByRole("dialog", { name: "Automations" })).toBeVisible()
})

test("on a phone, a finger that catches the drawer while it opens moves it, and a swipe left closes it", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.goto(boot.baseUrl)
  const target = await restingCenter(page, "Automations")
  const cdp = await page.context().newCDPSession(page)

  await opener(page).tap()
  await untilMovingAndUnder(page, target, "Automations")
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 200, y: 400 }] })
  for (const x of [170, 130, 90, 60]) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: 400 }] })
  }
  const held = await page.evaluate(() => new Promise<number>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => {
      resolve(document.querySelector("aside[data-sidebar]")?.getBoundingClientRect().left ?? Number.NaN)
    })))
  }))
  expect(Math.abs(held + 140)).toBeLessThan(3)

  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] })
  await drawerAtRest(page)
  await expect(workspaceNav(page)).toBeHidden()
  await opener(page).tap()
  await drawerAtRest(page)
  await expect(workspaceNav(page)).toBeVisible()
})

test("on a phone with reduced motion, the drawer opens and gives way to Automations without any motion, and focus returns to the opener", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.goto(boot.baseUrl)
  const recorder = await recordDrawer(page)

  await opener(page).tap()
  await expect(workspaceNav(page)).toBeVisible()
  await workspaceNav(page).getByRole("button", { name: "Automations" }).tap()
  const dialog = page.getByRole("dialog", { name: "Automations" })
  await expect(dialog).toBeVisible()
  await expect(workspaceNav(page)).toBeHidden()
  expect(await dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true)
  const frames = await recorder.evaluate((r) => { r.stop = true; return r.frames })
  expect(frames.some((frame) => frame.moving)).toBe(false)

  await page.keyboard.press("Escape")
  await expect(dialog).toBeHidden()
  await expect(opener(page)).toBeFocused()
})
