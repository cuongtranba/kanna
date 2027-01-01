import { open } from "node:fs/promises"
import { join } from "node:path"
import type { BrowserCommand } from "vite-plus/test/node"
import type { Frame, Locator, Page } from "playwright"
import { inspectLayout } from "#e2e/visual/layout-probe.ts"
import { DETAIL_CHAT, FIXTURE_CLOCK, FRAME_NAME, isDialogState, type DialogReport, type LayoutReport, type ReferenceDialog, type ReferenceView, type VisualCase, type VisualFixture, type Viewport } from "#e2e/visual/matrix.ts"

interface PlaywrightCommandContext {
  page: Page
  frame(): Promise<Frame>
  testPath: string | undefined
}

function isPlaywrightContext(context: object): context is PlaywrightCommandContext {
  return "page" in context && "frame" in context
}

function playwrightOf(context: object): PlaywrightCommandContext {
  if (!isPlaywrightContext(context)) throw new Error("the visual suite needs the Playwright provider")
  return context
}

async function visualFrame(context: PlaywrightCommandContext): Promise<Frame> {
  const tester = await context.frame()
  const element = await tester.waitForSelector("iframe[name='" + FRAME_NAME + "']", { state: "attached" })
  const frame = await element.contentFrame()
  if (!frame) throw new Error("the test did not mount the " + FRAME_NAME + " frame")
  return frame
}

async function settled(frame: Frame): Promise<void> {
  const quiet = await frame.evaluate(async () => {
    await document.fonts.ready
    const frames = () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
    const root = document.documentElement
    const drawerSpringRunning = () => root.classList.contains("kanna-drawer-dragging") || root.style.getPropertyValue("--kanna-drawer-progress") !== ""
    const finiteRunning = () => drawerSpringRunning() || document.getAnimations().some((a) => a.playState === "running" && a.effect?.getComputedTiming().iterations !== Infinity)
    let quietPairs = 0
    for (let round = 0; round < 150 && quietPairs < 2; round++) {
      await frames()
      quietPairs = finiteRunning() ? 0 : quietPairs + 1
    }
    return quietPairs >= 2
  })
  if (!quiet) throw new Error("animations or the drawer spring were still running after 150 frame pairs")
}

async function settle(context: PlaywrightCommandContext, frame: Frame, keepFocus = false): Promise<void> {
  if (!keepFocus) await frame.evaluate(() => { const active = document.activeElement; if (active instanceof HTMLElement) active.blur() })
  await frame.evaluate(() => document.fonts.ready)
  await context.page.mouse.move(0, 0)
  await settled(frame)
}

async function scrollToTop(frame: Frame): Promise<void> {
  await frame.evaluate(() => {
    for (const el of document.querySelectorAll("*")) {
      if (!(el instanceof HTMLElement)) continue
      const overflowY = getComputedStyle(el).overflowY
      if ((overflowY === "auto" || overflowY === "scroll") && el.scrollHeight > el.clientHeight + 1) el.scrollTop = 0
    }
    window.scrollTo(0, 0)
  })
}

async function untilTrue(check: () => Promise<boolean>, what: string): Promise<void> {
  const deadline = Date.now() + 15_000
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error("timed out waiting for " + what)
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
}

async function freshStorage(frame: Frame, baseUrl: string): Promise<void> {
  await frame.goto(baseUrl + "/projects")
  await frame.getByRole("heading", { level: 1 }).first().waitFor({ state: "visible" })
  await frame.evaluate(() => { const seen = localStorage.getItem("kanna:last-seen-version"); localStorage.clear(); sessionStorage.clear(); if (seen) localStorage.setItem("kanna:last-seen-version", seen) })
}

async function goHome(frame: Frame, baseUrl: string): Promise<void> {
  await freshStorage(frame, baseUrl)
  await frame.goto(baseUrl + "/")
  await frame.getByRole("heading", { level: 1 }).first().waitFor({ state: "visible" })
  await frame.getByRole("combobox", { name: "Project for the new session" }).first().selectOption({ label: "Kanna" })
}

async function openChat(frame: Frame, fixture: VisualFixture, title: string): Promise<void> {
  await goHome(frame, fixture.baseUrl)
  await frame.goto(fixture.baseUrl + "/chat/" + (fixture.chats[title] ?? ""))
  await frame.getByRole("textbox", { name: "Session input" }).waitFor({ state: "visible" })
}

async function openDetail(frame: Frame, fixture: VisualFixture): Promise<void> {
  await openChat(frame, fixture, DETAIL_CHAT)
  await frame.getByRole("button", { name: "Approve", exact: true }).first().waitFor({ state: "attached" })
}

async function openPage(frame: Frame, fixture: VisualFixture, path: string): Promise<void> {
  await freshStorage(frame, fixture.baseUrl)
  await frame.goto(fixture.baseUrl + path)
  await frame.getByRole("heading", { level: 1 }).first().waitFor({ state: "visible" })
}

async function keyPress(target: Locator, key: string): Promise<void> {
  const control = target.filter({ visible: true }).first()
  await control.focus()
  await control.press(key)
}

async function keyboardOpen(target: Locator): Promise<void> {
  await keyPress(target, "Enter")
}

async function dialogShown(frame: Frame): Promise<void> {
  await frame.getByRole("dialog").last().waitFor({ state: "visible" })
}

const KANNA_PROJECT = "Kanna"
const RUNNING_CHAT = "Build the origami renderer"
const COMPLETED_CHAT = "Review MCP event delivery"
const CHANGED_FILES = ["Sidebar.tsx", "events.ts", "Search.tsx"]

const KANNA_SURFACES: Record<ReferenceView | ReferenceDialog, (frame: Frame, fixture: VisualFixture) => Promise<void>> = {
  "projects": async (frame, fixture) => { await openPage(frame, fixture, "/projects") },
  "project-overview": async (frame, fixture) => { await openPage(frame, fixture, "/projects/" + (fixture.projects[KANNA_PROJECT] ?? "")) },
  "project-sessions": async (frame, fixture) => { await openPage(frame, fixture, "/projects/" + (fixture.projects[KANNA_PROJECT] ?? "") + "/sessions") },
  "project-changes": async (frame, fixture) => {
    await openPage(frame, fixture, "/projects/" + (fixture.projects[KANNA_PROJECT] ?? "") + "/changes")
    for (const path of CHANGED_FILES) await frame.locator("[data-file-change='" + path + "'] code").first().waitFor({ state: "visible", timeout: 20_000 })
  },
  "detail-changes": async (frame, fixture) => { await openDetail(frame, fixture); await clickNamed(frame, "Changes") },
  "detail-activity": async (frame, fixture) => { await openDetail(frame, fixture); await clickNamed(frame, "Activity") },
  "detail-running": async (frame, fixture) => { await openChat(frame, fixture, RUNNING_CHAT) },
  "detail-completed": async (frame, fixture) => {
    await openChat(frame, fixture, COMPLETED_CHAT)
    await frame.locator("[data-turn-outcome='completed']").last().getByRole("button", { name: "View changes" }).waitFor({ state: "visible" })
  },
  "dialog-search": async (frame, fixture) => { await goHome(frame, fixture.baseUrl); await keyPress(frame.getByRole("combobox", { name: "Project for the new session" }), "ControlOrMeta+k"); await dialogShown(frame) },
  "dialog-queue": async (frame, fixture) => { await goHome(frame, fixture.baseUrl); await keyboardOpen(frame.getByRole("button", { name: "Attention queue" })); await dialogShown(frame) },
  "dialog-display": async (frame, fixture) => { await goHome(frame, fixture.baseUrl); await keyboardOpen(frame.getByRole("button", { name: "Display options" })); await dialogShown(frame) },
  "dialog-automations": async (frame, fixture) => {
    await goHome(frame, fixture.baseUrl)
    const menu = frame.getByRole("button", { name: "Open sidebar" }).filter({ visible: true })
    if (await menu.count()) await keyboardOpen(menu)
    await keyboardOpen(frame.getByRole("button", { name: /^Automations/ }))
    await frame.getByRole("dialog", { name: "Automations" }).waitFor({ state: "visible" })
  },
  "dialog-new-project": async (frame, fixture) => { await openPage(frame, fixture, "/projects"); await keyboardOpen(frame.getByRole("button", { name: "New project" })); await dialogShown(frame) },
}

async function setHash(frame: Frame, hash: string): Promise<void> {
  await frame.evaluate((value) => { location.hash = value }, hash)
}

const REFERENCE_SURFACES: Record<ReferenceView | ReferenceDialog, (frame: Frame) => Promise<void>> = {
  "projects": async (frame) => { await setHash(frame, "#projects") },
  "project-overview": async (frame) => { await setHash(frame, "#projects/0/0") },
  "project-sessions": async (frame) => { await setHash(frame, "#projects/0/1") },
  "project-changes": async (frame) => { await setHash(frame, "#projects/0/2") },
  "detail-changes": async (frame) => { await frame.evaluate("go(0,-1,1)") },
  "detail-activity": async (frame) => { await frame.evaluate("go(0,-1,2)") },
  "detail-running": async (frame) => { await frame.evaluate("go(1)") },
  "detail-completed": async (frame) => { await frame.evaluate("go(4)") },
  "dialog-search": async (frame) => { await keyPress(frame.locator("textarea"), "ControlOrMeta+k") },
  "dialog-queue": async (frame) => { await keyboardOpen(frame.locator("[aria-label='Attention queue']")) },
  "dialog-display": async (frame) => { await keyboardOpen(frame.locator("[aria-label='Display options']")) },
  "dialog-automations": async (frame) => {
    const rail = frame.locator("aside button:has-text('Automations')").filter({ visible: true })
    if (await rail.count()) {
      await keyboardOpen(rail)
      return
    }
    await frame.locator("body").press("Shift")
    await frame.evaluate("autoMenu()")
  },
  "dialog-new-project": async (frame) => { await setHash(frame, "#projects"); await keyboardOpen(frame.locator("button:has-text('New project')")) },
}

async function clickNamed(frame: Frame, name: string): Promise<void> {
  for (const role of ["tab", "button", "link"] as const) {
    const target = frame.getByRole(role, { name, exact: true })
    if (await target.count()) {
      await target.first().click()
      return
    }
  }
  throw new Error("no control named " + name)
}

async function showState(context: PlaywrightCommandContext, frame: Frame, fixture: VisualFixture, visualCase: VisualCase): Promise<void> {
  if (visualCase.state === "home") {
    await goHome(frame, fixture.baseUrl)
    await settle(context, frame)
    return
  }
  if (visualCase.state === "drawer") {
    await goHome(frame, fixture.baseUrl)
    await frame.getByRole("button", { name: "Open sidebar" }).filter({ visible: true }).first().click()
    const drawer = frame.locator("aside[data-sidebar='open']")
    await drawer.waitFor({ state: "visible" })
    await untilTrue(async () => (await drawer.evaluate((e) => e.getBoundingClientRect().x)) === 0, "the drawer to reach x 0")
    await settle(context, frame)
    return
  }
  if (visualCase.state === "project-checkouts") {
    await KANNA_SURFACES["project-changes"](frame, fixture)
    await settle(context, frame)
    await frame.getByRole("heading", { name: "Other checkouts" }).evaluate((heading) => { heading.scrollIntoView({ block: "start" }) })
    await settled(frame)
    return
  }
  if (visualCase.state !== "detail" && visualCase.state !== "inspector") {
    await KANNA_SURFACES[visualCase.state](frame, fixture)
    const dialog = isDialogState(visualCase.state)
    await settle(context, frame, dialog)
    if (dialog) return
    await scrollToTop(frame)
    await settled(frame)
    return
  }
  await openDetail(frame, fixture)
  if (visualCase.state === "inspector") {
    await clickNamed(frame, "Changes")
    await frame.locator("header").getByRole("button", { name: "Open in Inspector" }).filter({ visible: true }).click()
    const tab = frame.getByRole("region", { name: "Inspector" }).getByRole("tab", { name: "Changes" })
    await untilTrue(async () => (await tab.getAttribute("aria-selected")) === "true", "the Inspector Changes tab")
    await settle(context, frame)
    return
  }
  await settle(context, frame)
  await scrollToTop(frame)
  await settled(frame)
}

async function requireOverlayScrollbars(frame: Frame): Promise<void> {
  const [scrollbar, gutter] = await frame.evaluate(() => ["overflow:scroll", "overflow:auto;scrollbar-gutter:stable"].map((style) => {
    const probe = document.createElement("div")
    probe.style.cssText = "position:absolute;left:-200px;top:0;width:100px;height:100px;" + style
    document.body.append(probe)
    const width = probe.offsetWidth - probe.clientWidth
    probe.remove()
    return width
  }))
  if (scrollbar !== 0 || gutter !== 0) throw new Error("the browser lays out classic scrollbars, " + String(scrollbar) + "px wide with a " + String(gutter) + "px stable gutter; the baselines are rendered with overlay scrollbars, which overlay-scrollbars.sh asks of the macOS headless shell")
}

async function layoutOf(frame: Frame): Promise<LayoutReport> {
  return await frame.evaluate(inspectLayout)
}

const kannaShow: BrowserCommand<[VisualFixture, VisualCase], LayoutReport> = async (raw, fixture, visualCase) => {
  const context = playwrightOf(raw)
  await context.page.clock.setFixedTime(FIXTURE_CLOCK)
  const frame = await visualFrame(context)
  await showState(context, frame, fixture, visualCase)
  await requireOverlayScrollbars(frame)
  return await layoutOf(frame)
}

const referenceShow: BrowserCommand<[string, VisualCase], Viewport> = async (raw, referenceUrl, visualCase) => {
  const context = playwrightOf(raw)
  const frame = await visualFrame(context)
  await frame.goto(referenceUrl + "#home")
  await frame.evaluate(() => document.fonts.ready)
  if (visualCase.state === "detail") await frame.evaluate("go(0)")
  if (visualCase.state === "drawer") await frame.evaluate("toggle()")
  if (visualCase.state === "project-checkouts") throw new Error("the reference prototype has no view for the app extension " + visualCase.state)
  if (visualCase.state !== "home" && visualCase.state !== "detail" && visualCase.state !== "drawer" && visualCase.state !== "inspector") await REFERENCE_SURFACES[visualCase.state](frame)
  await context.page.mouse.move(0, 0)
  await settled(frame)
  await requireOverlayScrollbars(frame)
  return await frame.evaluate(() => ({ width: innerWidth, height: innerHeight }))
}

const baselineSize: BrowserCommand<[string], Viewport | null> = async (raw, name) => {
  const testPath = raw.testPath
  if (!testPath) return null
  const file = join(testPath, "..", "__screenshots__", testPath.split("/").at(-1) ?? "", name + "-chromium-" + process.platform + ".png")
  const handle = await open(file).catch(() => null)
  if (!handle) return null
  try {
    const header = Buffer.alloc(24)
    await handle.read(header, 0, 24, 0)
    return { width: header.readUInt32BE(16), height: header.readUInt32BE(20) }
  } finally {
    await handle.close()
  }
}


const RING_OUT = 6
const RING_IN = 3

async function focusRingGaps(context: PlaywrightCommandContext, frame: Frame): Promise<string[]> {
  const focused = await frame.evaluateHandle(() => document.activeElement)
  const box = await frame.evaluate(() => {
    const active = document.activeElement
    if (!(active instanceof HTMLElement) || active === document.body) return null
    const rect = active.getBoundingClientRect()
    const style = getComputedStyle(active)
    const radius = Math.max(...["border-top-left-radius", "border-top-right-radius", "border-bottom-right-radius", "border-bottom-left-radius"].map((name) => Number.parseFloat(style.getPropertyValue(name)) || 0))
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, radius }
  })
  const host = await (await frame.frameElement()).boundingBox()
  const viewport = context.page.viewportSize()
  if (!box || !host || !viewport) {
    await focused.dispose()
    return ["no focused control"]
  }
  const left = Math.max(0, Math.floor(host.x + box.x - RING_OUT))
  const top = Math.max(0, Math.floor(host.y + box.y - RING_OUT))
  const clip = { x: left, y: top, width: Math.min(viewport.width, Math.ceil(host.x + box.x + box.width + RING_OUT)) - left, height: Math.min(viewport.height, Math.ceil(host.y + box.y + box.height + RING_OUT)) - top }
  const shot = async () => (await context.page.screenshot({ clip, caret: "hide", animations: "disabled" })).toString("base64")
  const withRing = await shot()
  await frame.evaluate(async () => {
    const active = document.activeElement
    if (active instanceof HTMLElement) active.blur()
    await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
  })
  const withoutRing = await shot()
  await focused.evaluate((el) => {
    if (el instanceof HTMLElement) el.focus()
  })
  await focused.dispose()
  const edges = { left: host.x + box.x - left, top: host.y + box.y - top, right: host.x + box.x + box.width - left, bottom: host.y + box.y + box.height - top, radius: box.radius, out: RING_OUT, inset: RING_IN }
  return await frame.evaluate(async ({ a, b, edges }) => {
    const pixels = async (data: string) => {
      const bitmap = await createImageBitmap(await (await fetch("data:image/png;base64," + data)).blob())
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
      const context2d = canvas.getContext("2d")
      if (!context2d) throw new Error("no 2d context")
      context2d.drawImage(bitmap, 0, 0)
      return context2d.getImageData(0, 0, bitmap.width, bitmap.height)
    }
    const [one, two] = await Promise.all([pixels(a), pixels(b)])
    const luminance = (data: Uint8ClampedArray, i: number) => {
      const channel = (value: number) => {
        const c = value / 255
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
      }
      return 0.2126 * channel(data[i] ?? 0) + 0.7152 * channel(data[i + 1] ?? 0) + 0.0722 * channel(data[i + 2] ?? 0)
    }
    const differs = (x: number, y: number) => {
      if (x < 0 || y < 0 || x >= one.width || y >= one.height) return false
      const i = (y * one.width + x) * 4
      const a = luminance(one.data, i)
      const b = luminance(two.data, i)
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 3
    }
    const along = (from: number, to: number) => {
      const start = Math.ceil(from + edges.radius)
      const end = Math.floor(to - edges.radius)
      if (end <= start) return [Math.round((from + to) / 2)]
      return Array.from({ length: end - start }, (_, k) => start + k)
    }
    const band = (edge: number, inward: number) => {
      const lo = Math.floor(inward > 0 ? edge - edges.out : edge - edges.inset)
      const hi = Math.ceil(inward > 0 ? edge + edges.inset : edge + edges.out)
      return Array.from({ length: hi - lo }, (_, k) => lo + k)
    }
    const sides = [
      { name: "top", positions: along(edges.left, edges.right), cross: band(edges.top, 1), horizontal: true },
      { name: "bottom", positions: along(edges.left, edges.right), cross: band(edges.bottom, -1), horizontal: true },
      { name: "left", positions: along(edges.top, edges.bottom), cross: band(edges.left, 1), horizontal: false },
      { name: "right", positions: along(edges.top, edges.bottom), cross: band(edges.right, -1), horizontal: false },
    ]
    return sides.flatMap((side) => {
      const painted = side.positions.filter((p) => side.cross.some((q) => (side.horizontal ? differs(p, q) : differs(q, p)))).length
      return painted === side.positions.length ? [] : [side.name + " " + String(painted) + "/" + String(side.positions.length)]
    })
  }, { a: withRing, b: withoutRing, edges })
}

const focusRingPaint: BrowserCommand<[], string[]> = async (raw) => {
  const context = playwrightOf(raw)
  return await focusRingGaps(context, await context.frame())
}

const kannaCoveredFocusRing: BrowserCommand<[], { focused: string; clean: string[]; covered: string[]; coveredElsewhere: string[] }> = async (raw) => {
  const context = playwrightOf(raw)
  const frame = await visualFrame(context)
  const cover = (over: "focused" | "close") => frame.evaluate(({ over, out }) => {
    const dialog = [...document.querySelectorAll("[role=dialog]")].filter((el) => el.closest("[aria-hidden='true'],[inert]") === null).at(-1)
    const target = over === "focused" ? document.activeElement : [...(dialog?.querySelectorAll("button") ?? [])].find((button) => button.textContent?.trim() === "Close")
    if (!dialog || !(target instanceof HTMLElement)) return false
    const box = target.getBoundingClientRect()
    const sheet = document.createElement("div")
    sheet.id = "kanna-visual-cover"
    sheet.style.cssText = "position:fixed;z-index:2147483647;pointer-events:none;background:" + getComputedStyle(dialog).backgroundColor + ";left:" + String(box.left - out) + "px;top:" + String(box.top - out) + "px;width:" + String(box.width + 2 * out) + "px;height:" + String(box.height + 2 * out) + "px"
    dialog.append(sheet)
    return true
  }, { over, out: RING_OUT })
  const uncover = () => frame.evaluate(() => document.getElementById("kanna-visual-cover")?.remove())
  const focused = await frame.evaluate(() => document.activeElement?.tagName.toLowerCase() ?? "none")
  const clean = await focusRingGaps(context, frame)
  const covered = (await cover("focused")) ? await focusRingGaps(context, frame) : ["no cover"]
  await uncover()
  const coveredElsewhere = (await cover("close")) ? await focusRingGaps(context, frame) : ["no cover"]
  await uncover()
  return { focused, clean, covered, coveredElsewhere }
}

const kannaDialog: BrowserCommand<[], DialogReport | null> = async (raw) => {
  const context = playwrightOf(raw)
  const frame = await visualFrame(context)
  const layout = await layoutOf(frame)
  const opened = await frame.evaluate(() => {
    const dialog = [...document.querySelectorAll("[role=dialog]")].filter((el) => el.closest("[aria-hidden='true'],[inert]") === null).at(-1)
    if (!dialog) return null
    const active = document.activeElement
    const box = dialog.getBoundingClientRect()
    const scroller = [dialog, ...dialog.querySelectorAll("*")].find((el) => el.scrollHeight > el.clientHeight + 1 && ["auto", "scroll"].includes(getComputedStyle(el).overflowY))
    const style = active ? getComputedStyle(active) : null
    const opaque = (color: string) => !/rgba\([^)]*,\s*0\)$/.test(color) && color !== "transparent"
    const outlined = style !== null && style.outlineStyle !== "none" && Number.parseFloat(style.outlineWidth) > 0 && opaque(style.outlineColor)
    const ringed = style !== null && style.boxShadow !== "none" && style.boxShadow.split(/,(?![^(]*\))/).some((shadow) => {
      const color = shadow.match(/rgba?\([^)]*\)/)?.[0] ?? ""
      const lengths = shadow.replace(/rgba?\([^)]*\)/, "").trim().split(/\s+/).map(Number.parseFloat)
      return opaque(color) && !shadow.includes("inset") && (lengths[2] ?? 0) + (lengths[3] ?? 0) > 0
    })
    return {
      title: document.getElementById(dialog.getAttribute("aria-labelledby") ?? "")?.textContent ?? null,
      focusInside: active !== null && dialog.contains(active),
      focusVisible: active instanceof HTMLElement && active.matches(":focus-visible"),
      focusRing: outlined || ringed,
      scrollTop: scroller ? scroller.scrollTop : 0,
      insideViewport: box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight,
    }
  })
  if (!opened) return null
  const initial = await frame.evaluateHandle(() => document.activeElement)
  const scrolls = await frame.evaluateHandle(() => [document.documentElement, ...document.querySelectorAll("*")].filter((el) => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1).map((el) => ({ el, top: el.scrollTop, left: el.scrollLeft })))
  const ringGaps = await focusRingGaps(context, frame)
  const tabbable = await frame.evaluateHandle(() => {
    const dialog = [...document.querySelectorAll("[role=dialog]")].filter((el) => el.closest("[aria-hidden='true'],[inert]") === null).at(-1)
    return dialog ? [...dialog.querySelectorAll("*")].filter((el) => el instanceof HTMLElement && el.tabIndex >= 0 && !el.matches(":disabled") && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden") : []
  })
  const focusStep = () =>
    tabbable.evaluate((list) => {
      const dialog = [...document.querySelectorAll("[role=dialog]")].filter((el) => el.closest("[aria-hidden='true'],[inert]") === null).at(-1)
      const active = document.activeElement
      const label = (el: Element | null) => (el ? el.tagName.toLowerCase() + "[" + (el.getAttribute("aria-label") ?? (el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 40)) + "]" : "none")
      return { inside: dialog !== undefined && active !== null && dialog.contains(active), index: active ? list.indexOf(active) : -1, label: label(active), all: list.map(label) }
    })
  const start = await focusStep()
  const tabEscapes: string[] = []
  const tabStrangers: string[] = []
  const reached = new Set<number>()
  for (const key of ["Tab", "Shift+Tab"]) {
    for (let step = 0; step < start.all.length + 2; step++) {
      await context.page.keyboard.press(key)
      const now = await focusStep()
      if (!now.inside) tabEscapes.push(key + " " + now.label)
      else if (now.index < 0) tabStrangers.push(key + " " + now.label)
      if (now.index >= 0) reached.add(now.index)
    }
  }
  await tabbable.dispose()
  const background = await frame.evaluate(() => {
    const dialog = [...document.querySelectorAll("[role=dialog]")].filter((el) => el.closest("[aria-hidden='true'],[inert]") === null).at(-1)
    const shell = document.querySelector(".kanna-behind-modal")
    if (!dialog || !shell) return { hits: ["no shell"], focusable: ["no shell"], hidden: false }
    const label = (el: Element) => el.tagName.toLowerCase() + "[" + (el.getAttribute("aria-label") ?? (el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 40)) + "]"
    const box = dialog.getBoundingClientRect()
    const controls = [...shell.querySelectorAll("a[href],button,input,textarea,select,[tabindex]")].filter((el) => el.getClientRects().length > 0)
    const hits = controls.filter((el) => {
      const r = el.getBoundingClientRect()
      const x = r.left + r.width / 2
      const y = r.top + r.height / 2
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight || (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom)) return false
      const top = document.elementFromPoint(x, y)
      return top !== null && shell.contains(top)
    })
    const focusable = controls.filter((el) => {
      if (!(el instanceof HTMLElement)) return false
      el.focus()
      return document.activeElement === el
    })
    return { hits: hits.map(label), focusable: focusable.map(label), hidden: controls.every((el) => el.closest("[aria-hidden='true'],[inert]") !== null) }
  })
  await initial.evaluate((el) => {
    if (el instanceof HTMLElement) el.focus()
  })
  await scrolls.evaluate((list) => {
    for (const entry of list) {
      entry.el.scrollTop = entry.top
      entry.el.scrollLeft = entry.left
    }
  })
  const restored = await initial.evaluate((el, list) => document.activeElement === el && list.every((entry) => entry.el.scrollTop === entry.top && entry.el.scrollLeft === entry.left), scrolls)
  await initial.dispose()
  await scrolls.dispose()
  return {
    ...opened,
    ringGaps,
    tabStrangers,
    restored,
    scope: layout.modalScope,
    tabStops: start.all.length,
    unreachableControls: layout.unreachableControls,
    tabEscapes,
    tabMissed: start.all.filter((_, index) => !reached.has(index)),
    backgroundHits: background.hits,
    backgroundFocusable: background.focusable,
    shellHidden: background.hidden,
  }
}

export const visualCommands = { kannaShow, referenceShow, baselineSize, kannaDialog, focusRingPaint, kannaCoveredFocusRing }