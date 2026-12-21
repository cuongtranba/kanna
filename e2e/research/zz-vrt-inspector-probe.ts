import { chromium } from "playwright"
import { startVisualFixture } from "../visual/fixture"
import { DETAIL_CHAT, FIXTURE_CLOCK } from "../visual/matrix"

const running = await startVisualFixture()
const browser = await chromium.launch({ headless: true, args: ["--force-color-profile=srgb", "--disable-gpu", "--disable-partial-raster", "--disable-skia-runtime-opts"] })
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme: "light", locale: "en-US", timezoneId: "UTC" })
  const page = await context.newPage()
  await page.clock.setFixedTime(FIXTURE_CLOCK)
  const base = running.fixture.baseUrl
  await page.goto(base + "/projects")
  await page.getByRole("heading", { level: 1 }).first().waitFor({ state: "visible" })
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear() })
  await page.goto(base + "/chat/" + (running.fixture.chats[DETAIL_CHAT] ?? ""))
  await page.getByRole("textbox", { name: "Chat input" }).waitFor({ state: "visible" })
  await page.getByRole("button", { name: "Approve", exact: true }).first().waitFor({ state: "attached" })
  for (const role of ["tab", "button", "link"] as const) {
    const target = page.getByRole(role, { name: "Changes", exact: true })
    if (await target.count()) {
      await target.first().click()
      break
    }
  }
  await page.locator("header").getByRole("button", { name: "Open in Inspector" }).filter({ visible: true }).click()
  await page.getByRole("region", { name: "Inspector" }).getByRole("tab", { name: "Changes", selected: true }).waitFor()
  await page.waitForTimeout(1500)
  const report = await page.evaluate(() => {
    const gutters = [...document.querySelectorAll("*")].filter((el) => getComputedStyle(el).scrollbarGutter.includes("stable")).map((el) => {
      const h = el as HTMLElement
      const r = h.getBoundingClientRect()
      return { tag: h.tagName, cls: h.className.slice(0, 80), x: r.x, w: r.width, reserve: h.offsetWidth - h.clientWidth, sh: h.scrollHeight, ch: h.clientHeight, sw: getComputedStyle(h).scrollbarWidth }
    })
    const probe = document.createElement("div")
    probe.style.cssText = "position:absolute;left:-200px;top:0;width:100px;height:100px;overflow:scroll"
    document.body.append(probe)
    const overlay = probe.offsetWidth - probe.clientWidth
    probe.style.cssText += ";scrollbar-gutter:stable;overflow:auto"
    const thinStable = probe.offsetWidth - probe.clientWidth
    probe.remove()
    const row = [...document.querySelectorAll("*")].find((el) => el.textContent === "Sidebar.tsx" && el.closest("[role=region]"))
    return { ua: navigator.userAgent, overlay, thinStable, gutters, row: row?.getBoundingClientRect().toJSON() }
  })
  console.log(JSON.stringify(report, null, 1))
  await page.screenshot({ path: "/tmp/r14zl/v6/vrt/probe-inspector.png" })
} finally {
  await browser.close()
  await running.stop()
}
