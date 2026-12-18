import { open } from "node:fs/promises"
import { join } from "node:path"
import type { BrowserCommand } from "vite-plus/test/node"
import type { Frame, Page } from "playwright"
import { inspectLayout } from "./layout-probe"
import { DETAIL_CHAT, FIXTURE_CLOCK, FRAME_NAME, type LayoutReport, type VisualCase, type VisualFixture, type Viewport } from "./matrix"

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

async function settle(context: PlaywrightCommandContext, frame: Frame): Promise<void> {
  await frame.evaluate(() => { const active = document.activeElement; if (active instanceof HTMLElement) active.blur() })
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

async function goHome(frame: Frame, baseUrl: string): Promise<void> {
  await frame.goto(baseUrl + "/projects")
  await frame.getByRole("heading", { level: 1 }).first().waitFor({ state: "visible" })
  await frame.evaluate(() => { const seen = localStorage.getItem("kanna:last-seen-version"); localStorage.clear(); sessionStorage.clear(); if (seen) localStorage.setItem("kanna:last-seen-version", seen) })
  await frame.goto(baseUrl + "/")
  await frame.getByRole("heading", { level: 1 }).first().waitFor({ state: "visible" })
  await frame.getByRole("combobox", { name: "Project for the new session" }).first().selectOption({ label: "Kanna" })
}

async function openDetail(frame: Frame, fixture: VisualFixture): Promise<void> {
  await goHome(frame, fixture.baseUrl)
  await frame.goto(fixture.baseUrl + "/chat/" + (fixture.chats[DETAIL_CHAT] ?? ""))
  await frame.getByRole("textbox", { name: "Chat input" }).waitFor({ state: "visible" })
  await frame.getByRole("button", { name: "Approve", exact: true }).first().waitFor({ state: "attached" })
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
  const thickness = await frame.evaluate(() => {
    const probe = document.createElement("div")
    probe.style.cssText = "position:absolute;left:-200px;top:0;width:100px;height:100px;overflow:scroll"
    document.body.append(probe)
    const width = probe.offsetWidth - probe.clientWidth
    probe.remove()
    return width
  })
  if (thickness !== 0) throw new Error("the host shows classic scrollbars " + String(thickness) + "px wide; the baselines are rendered with overlay scrollbars, so run where System Settings shows scroll bars automatically with a trackpad or only when scrolling")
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

export const visualCommands = { kannaShow, referenceShow, baselineSize }
