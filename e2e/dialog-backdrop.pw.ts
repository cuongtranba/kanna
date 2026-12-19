import { test, expect, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "./boot"

let boot: KannaBoot | undefined

test.beforeAll(async () => {
  boot = await bootKanna()
})

test.afterAll(async () => {
  await boot?.stop()
})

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

async function stackFixture(page: Page, blurs: Array<"dim-layer" | null>): Promise<void> {
  await page.evaluate((layers) => {
    for (const blur of layers) {
      const portal = document.createElement("div")
      portal.dataset.testFixture = "stacked-dialog"
      const overlay = document.createElement("div")
      overlay.className = "kanna-dialog-overlay fixed inset-0 z-50 bg-backdrop"
      overlay.dataset.state = "open"
      if (blur) overlay.dataset.backdropBlur = blur
      const panel = document.createElement("div")
      panel.className = "kanna-dialog-content fixed inset-0 z-50 m-auto h-fit w-[94vw] bg-card"
      panel.dataset.state = "open"
      portal.append(overlay, panel)
      document.body.append(portal)
    }
  }, blurs)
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

test("stacked dialogs blur the page behind them once in light and dark, whichever kind is on top", async ({ page }) => {
  const solid = { backdrop: "none", filter: "none", alpha: 1 }
  const cases: Array<{ scheme: "light" | "dark"; layers: Array<"dim-layer" | null>; expected: Blur }> = [
    { scheme: "light", layers: ["dim-layer", "dim-layer"], expected: { overlays: ["blur(4px)", "none"], shell: "none", panels: [solid, solid] } },
    { scheme: "light", layers: ["dim-layer", null], expected: { overlays: ["none", "none"], shell: "blur(4px)", panels: [solid, solid] } },
    { scheme: "light", layers: [null, "dim-layer"], expected: { overlays: ["none", "none"], shell: "blur(4px)", panels: [solid, solid] } },
    { scheme: "light", layers: [null, null], expected: { overlays: ["none", "none"], shell: "blur(4px)", panels: [solid, solid] } },
    { scheme: "dark", layers: ["dim-layer", "dim-layer"], expected: { overlays: ["none", "none"], shell: "blur(4px)", panels: [solid, solid] } },
    { scheme: "dark", layers: ["dim-layer", null], expected: { overlays: ["none", "none"], shell: "blur(4px)", panels: [solid, solid] } },
  ]
  for (const stack of cases) {
    await openInbox(page, stack.scheme)
    await stackFixture(page, stack.layers)
    expect({ scheme: stack.scheme, layers: stack.layers, ...(await blurState(page)) }).toEqual({ scheme: stack.scheme, layers: stack.layers, ...stack.expected })
  }
})
