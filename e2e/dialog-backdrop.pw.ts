import { test, expect, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"

let boot: KannaBoot | undefined

test.beforeAll(async () => {
  boot = await bootKanna()
})

test.afterAll(async () => {
  await boot?.stop()
})

const solid = { backdrop: "none", filter: "none", alpha: 1 }

interface Blur {
  overlays: string[]
  shell: string | null
  panels: Array<{ backdrop: string; filter: string; alpha: number }>
}

async function blurState(page: Page): Promise<Blur> {
  return await page.evaluate(() => {
    const alpha = (color: string) => {
      const parts = color.match(/[\d.]+/g) ?? []
      return color.startsWith("rgba") || color.includes("/") ? Number(parts.at(-1) ?? 1) : 1
    }
    const shell = document.querySelector(".kanna-behind-modal")
    return {
      overlays: [...document.querySelectorAll(".kanna-dialog-overlay")].map((el) => getComputedStyle(el).backdropFilter),
      shell: shell ? getComputedStyle(shell).filter : null,
      panels: [...document.querySelectorAll(".kanna-dialog-content")].map((el) => {
        const style = getComputedStyle(el)
        return { backdrop: style.backdropFilter, filter: style.filter, alpha: alpha(style.backgroundColor) }
      }),
    }
  })
}

async function openInbox(page: Page, scheme: "light" | "dark"): Promise<void> {
  if (!boot) throw new Error("boot failed")
  await page.emulateMedia({ colorScheme: scheme })
  await page.goto(boot.baseUrl + "/inbox")
  await page.waitForSelector(".kanna-behind-modal")
  await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains("dark"))).toBe(scheme === "dark")
}

async function openProjects(page: Page, scheme: "light" | "dark", reducedMotion: "reduce" | "no-preference"): Promise<void> {
  if (!boot) throw new Error("boot failed")
  await page.emulateMedia({ colorScheme: scheme, reducedMotion })
  await page.goto(boot.baseUrl + "/projects")
  await page.waitForSelector(".kanna-behind-modal")
  await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains("dark"))).toBe(scheme === "dark")
}

async function stackSearchOverNewProject(page: Page): Promise<void> {
  await page.getByRole("button", { name: "New project" }).filter({ visible: true }).first().click()
  await expect(page.getByRole("dialog", { name: "New project" })).toBeVisible()
  await page.keyboard.press("Control+k")
  await expect(page.getByRole("dialog", { name: "Search sessions" })).toBeVisible()
  await expectTopLayerOwnsPointer(page)
}

async function expectTopLayerOwnsPointer(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll(".kanna-dialog-content")].map((el) => getComputedStyle(el).pointerEvents))).toEqual(["none", "auto"])
}

interface CloseFrames {
  frames: number
  maxBlurred: number
  minBlurredWhileDimmed: number
}

async function framesWhile(page: Page, remaining: number, act: () => Promise<void>): Promise<CloseFrames> {
  const sampling = page.evaluate((target) => new Promise<CloseFrames>((resolve) => {
    let frames = 0
    let maxBlurred = 0
    let minBlurredWhileDimmed = Number.POSITIVE_INFINITY
    const sample = () => {
      const overlays = [...document.querySelectorAll(".kanna-dialog-overlay")]
      const blurred = overlays.filter((el) => getComputedStyle(el).backdropFilter !== "none").length
      frames += 1
      maxBlurred = Math.max(maxBlurred, blurred)
      if (overlays.length > 0) minBlurredWhileDimmed = Math.min(minBlurredWhileDimmed, blurred)
      if ((overlays.length === target && frames > 2) || frames > 600) resolve({ frames, maxBlurred, minBlurredWhileDimmed })
      else requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
  }), remaining)
  await act()
  return await sampling
}

test("a light dialog outside the reference set keeps the blur on the app shell and leaves its dim layer and panel unblurred", async ({ page }) => {
  await openInbox(page, "light")
  await page.getByRole("button", { name: "Keyboard shortcuts" }).click()
  await expect(page.getByRole("dialog", { name: "Inbox shortcuts" })).toBeVisible()
  expect(await blurState(page)).toEqual({ overlays: ["none"], shell: "blur(4px)", panels: [{ backdrop: "none", filter: "none", alpha: 1 }] })

  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await expect.poll(() => blurState(page)).toEqual({ overlays: [], shell: "none", panels: [] })
})

test("a dark dialog outside the reference set blurs only the app shell", async ({ page }) => {
  await openInbox(page, "dark")
  await page.getByRole("button", { name: "Keyboard shortcuts" }).click()
  await expect(page.getByRole("dialog", { name: "Inbox shortcuts" })).toBeVisible()
  expect(await blurState(page)).toEqual({ overlays: ["none"], shell: "blur(4px)", panels: [{ backdrop: "none", filter: "none", alpha: 1 }] })
})

test("a light reference dialog blurs through its dim layer and leaves the app shell and panel unblurred", async ({ page }) => {
  await openInbox(page, "light")
  await page.keyboard.press("Control+k")
  await expect(page.getByRole("dialog", { name: "Search sessions" })).toBeVisible()
  expect(await blurState(page)).toEqual({ overlays: ["blur(4px)"], shell: "none", panels: [{ backdrop: "none", filter: "none", alpha: 1 }] })
})

test("two stacked reference dialogs in light blur the page once, through the lower dim layer, while open and while the top one closes", async ({ page }) => {
  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    await openProjects(page, "light", reducedMotion)
    await stackSearchOverNewProject(page)
    const open = await page.evaluate(() => [...document.querySelectorAll(".kanna-dialog-overlay")].map((el) => el.parentElement === document.body))
    expect({ reducedMotion, overlaysAreBodyChildren: open }).toEqual({ reducedMotion, overlaysAreBodyChildren: [true, true] })
    expect({ reducedMotion, ...(await blurState(page)) }).toEqual({ reducedMotion, overlays: ["blur(4px)", "none"], shell: "none", panels: [solid, solid] })

    const closing = await framesWhile(page, 1, () => page.keyboard.press("Escape"))
    expect({ reducedMotion, maxBlurred: closing.maxBlurred, minBlurredWhileDimmed: closing.minBlurredWhileDimmed }).toEqual({ reducedMotion, maxBlurred: 1, minBlurredWhileDimmed: 1 })
    await expect(page.getByRole("dialog", { name: "New project" })).toBeVisible()
    await expect.poll(() => blurState(page)).toEqual({ overlays: ["blur(4px)"], shell: "none", panels: [solid] })

    await page.keyboard.press("Escape")
    await expect(page.getByRole("dialog")).toHaveCount(0)
    await expect.poll(() => blurState(page)).toEqual({ overlays: [], shell: "none", panels: [] })
  }
})

test("choosing a Search result over New project closes both without a frame of double blur", async ({ page }) => {
  await openProjects(page, "light", "no-preference")
  await stackSearchOverNewProject(page)
  await page.keyboard.type("Webhooks")
  await expect(page.getByRole("option", { name: "Open Webhooks" })).toBeVisible()
  const closing = await framesWhile(page, 0, () => page.keyboard.press("Enter"))
  expect({ frames: closing.frames < 600, maxBlurred: closing.maxBlurred, minBlurredWhileDimmed: closing.minBlurredWhileDimmed }).toEqual({ frames: true, maxBlurred: 1, minBlurredWhileDimmed: 1 })
  await expect(page).toHaveURL(/\/webhooks$/)
  await expect.poll(() => blurState(page)).toEqual({ overlays: [], shell: "none", panels: [] })
})

test("two stacked reference dialogs in dark blur only the app shell", async ({ page }) => {
  await openProjects(page, "dark", "no-preference")
  await stackSearchOverNewProject(page)
  expect(await blurState(page)).toEqual({ overlays: ["none", "none"], shell: "blur(4px)", panels: [solid, solid] })
})

test("a reference dialog stacked over a non-reference dialog moves the blur to the app shell and back to none on close", async ({ page }) => {
  await openInbox(page, "light")
  await page.getByRole("button", { name: "Keyboard shortcuts" }).click()
  await expect(page.getByRole("dialog", { name: "Inbox shortcuts" })).toBeVisible()
  await page.keyboard.press("Control+k")
  await expect(page.getByRole("dialog", { name: "Search sessions" })).toBeVisible()
  await expectTopLayerOwnsPointer(page)
  expect(await blurState(page)).toEqual({ overlays: ["none", "none"], shell: "blur(4px)", panels: [solid, solid] })

  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog", { name: "Search sessions" })).toHaveCount(0)
  await expect.poll(() => blurState(page)).toEqual({ overlays: ["none"], shell: "blur(4px)", panels: [solid] })
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await expect.poll(() => blurState(page)).toEqual({ overlays: [], shell: "none", panels: [] })
})
