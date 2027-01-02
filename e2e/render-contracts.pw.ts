import { test, expect, type Locator, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { LIVE_MARK, STREAM_MARK, fixtureAgentLiveTicks, fixtureAgentProgressTicks } from "#e2e/fixture-agent/index.ts"
import { LONG_SESSION_ID, seedLongSession } from "#e2e/perf/long-session-fixture.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"
import { frames, installRenderProbe, renderCounts, watchRegions, type RenderCounts } from "#e2e/react-render-probe.ts"

let boot: KannaBoot | undefined
const chats = new Map<string, string>()
const [owner, live, , , bystander] = fixtureSessions(0)
const SIDEBAR = "[data-sidebar]"
const NAVBAR = "[data-chat-navbar]"
const ROWS = "[data-transcript-row-id]"
const SCROLLER = "[data-transcript-scroller]"
const COMPOSER = "[data-render-composer]"
const UNRELATED = { sidebar: SIDEBAR, navbar: NAVBAR, earlierRows: ROWS }
const UNTOUCHED = { renders: 0, mutations: 0 }
const COMPOSER_RENDERS_PER_20_KEYS = 1872
const SIDEBAR_RENDERS_PER_SWITCH = 808
const APP_RENDERS_PER_SWITCH = 2692

test.describe.configure({ mode: "serial" })

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ agent: "fixture", seed: async (home) => { await seedWorkspace(home, 0); await seedLongSession(home, 60) } })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector(SIDEBAR, { state: "attached" })
  const sessionIds = [owner?.id, live?.id, bystander?.id, LONG_SESSION_ID]
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds }))
  for (const result of imported.result?.results ?? []) if (typeof result.chatId === "string") chats.set(String(result.sessionId), result.chatId)
  await page.close()
  if (chats.size !== sessionIds.length) throw new Error(`import failed: ${JSON.stringify(imported)}`)
})

test.afterAll(async () => {
  await boot?.stop()
})

async function openSession(page: Page, sessionId: string | undefined, text: string): Promise<Locator> {
  await installRenderProbe(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot?.baseUrl ?? ""}/chat/${chats.get(sessionId ?? "") ?? ""}`)
  await expect(page.locator(SCROLLER).getByText(text).first()).toBeVisible()
  const input = page.getByRole("textbox", { name: "Session input" })
  await expect(input).toBeVisible()
  await input.evaluate((node, scroller) => {
    let region: Element = node
    while (region.parentElement && !region.parentElement.querySelector(scroller)) region = region.parentElement
    region.setAttribute("data-render-composer", "")
  }, SCROLLER)
  await frames(page, 30)
  return input
}

async function during(page: Page, regions: Readonly<Record<string, string>>, act: () => Promise<void>): Promise<RenderCounts> {
  await watchRegions(page, regions)
  await act()
  await frames(page, 10)
  const counts = await renderCounts(page)
  test.info().annotations.push({ type: "render-counts", description: JSON.stringify(counts) })
  return counts
}

function quieter(region: string, first: RenderCounts, second: RenderCounts) {
  return (first.regions[region]?.renders ?? 1) <= (second.regions[region]?.renders ?? 1) ? first.regions[region] : second.regions[region]
}

function expectUnrelatedUntouched(first: RenderCounts, second: RenderCounts) {
  for (const counts of [first, second]) expect(counts.regions.earlierRows).toEqual(UNTOUCHED)
  expect(quieter("navbar", first, second)).toEqual(UNTOUCHED)
  expect(quieter("sidebar", first, second)).toEqual(UNTOUCHED)
}

async function untilTicks(read: (home: string) => Promise<number>, more: number) {
  const home = boot?.kannaHome ?? ""
  const from = await read(home)
  await expect.poll(() => read(home), { timeout: 20_000 }).toBeGreaterThanOrEqual(from + more)
}

test("typing in the composer renders neither the sidebar, the header nor an earlier message, and the composer stays inside its render budget", async ({ page }) => {
  const input = await openSession(page, owner?.id, `Fixture reply for: ${owner?.title ?? ""}`)
  await input.click()
  await page.keyboard.type("warm")
  const regions = { ...UNRELATED, composer: COMPOSER }
  const first = await during(page, regions, () => page.keyboard.type("ten keys a"))
  const second = await during(page, regions, () => page.keyboard.type("nd ten mor"))
  await expect(input).toHaveText("warmten keys and ten mor")
  expectUnrelatedUntouched(first, second)
  const composerRenders = (first.regions.composer?.renders ?? 0) + (second.regions.composer?.renders ?? 0)
  expect(first.regions.composer?.mutations).toBeGreaterThan(0)
  expect(composerRenders).toBeLessThanOrEqual(COMPOSER_RENDERS_PER_20_KEYS)
})

test("an idle session and a click that does nothing change no DOM", async ({ page }) => {
  await openSession(page, owner?.id, `Fixture reply for: ${owner?.title ?? ""}`)
  const idle = await during(page, { app: "#root" }, () => frames(page, 120))
  const click = await during(page, { app: "#root" }, () => page.locator(SCROLLER).getByText(`Fixture reply for: ${owner?.title ?? ""}`).first().click())
  expect(idle.regions.app?.mutations).toBe(0)
  expect(click.regions.app?.mutations).toBe(0)
})

test("switching between two open sessions stays inside its render budget", async ({ page }) => {
  await openSession(page, owner?.id, `Fixture reply for: ${owner?.title ?? ""}`)
  await page.getByRole("region", { name: "Recent sessions" }).getByRole("button", { name: new RegExp(`^${bystander?.title ?? ""}`) }).click()
  await expect(page.getByRole("tab")).toHaveCount(2)
  await expect(page.locator(SCROLLER).getByText(`Fixture reply for: ${bystander?.title ?? ""}`).first()).toBeVisible()
  await frames(page, 30)
  const switched = await during(page, { sidebar: SIDEBAR, app: "#root" }, async () => {
    await page.getByRole("tab").filter({ hasText: owner?.title ?? "" }).click()
    await expect(page.locator(SCROLLER).getByText(`Fixture reply for: ${owner?.title ?? ""}`).first()).toBeVisible()
  })
  expect(switched.regions.app?.mutations).toBeGreaterThan(0)
  expect(switched.regions.sidebar?.renders).toBeLessThanOrEqual(SIDEBAR_RENDERS_PER_SWITCH)
  expect(switched.regions.app?.renders).toBeLessThanOrEqual(APP_RENDERS_PER_SWITCH)
})

test("scrolling a long session renders neither the sidebar nor the header", async ({ page }) => {
  await openSession(page, LONG_SESSION_ID, "Turn 59")
  const scroller = page.locator(SCROLLER).first()
  await scroller.hover()
  const regions = { sidebar: SIDEBAR, navbar: NAVBAR, scroller: SCROLLER }
  const wheelUp = async () => {
    const before = await scroller.evaluate((node) => node.scrollTop)
    for (let step = 0; step < 10; step += 1) await page.mouse.wheel(0, -400)
    await expect.poll(() => scroller.evaluate((node) => node.scrollTop)).toBeLessThan(before - 1000)
  }
  const first = await during(page, regions, wheelUp)
  const second = await during(page, regions, wheelUp)
  expect(first.regions.scroller?.mutations).toBeGreaterThan(0)
  expect(quieter("navbar", first, second)).toEqual(UNTOUCHED)
  expect(quieter("sidebar", first, second)).toEqual(UNTOUCHED)
})

test("a session that streams entries renders neither the sidebar, the header nor an earlier message, and writes nothing in the composer", async ({ page }) => {
  const input = await openSession(page, owner?.id, `Fixture reply for: ${owner?.title ?? ""}`)
  await input.click()
  await page.keyboard.insertText(`${STREAM_MARK} stream entries for the render contract`)
  const started = await during(page, { earlierRows: ROWS }, async () => {
    await page.keyboard.press("Enter")
    await expect(page.locator(SCROLLER).getByText(/Fixture progress \d+/).last()).toBeVisible({ timeout: 15_000 })
  })
  expect(started.regions.earlierRows).toEqual(UNTOUCHED)
  const regions = { ...UNRELATED, scroller: SCROLLER, composer: COMPOSER }
  const first = await during(page, regions, () => untilTicks(fixtureAgentProgressTicks, 6))
  const second = await during(page, regions, () => untilTicks(fixtureAgentProgressTicks, 6))
  expect(first.regions.scroller?.mutations).toBeGreaterThan(0)
  expectUnrelatedUntouched(first, second)
  expect(first.regions.composer?.mutations).toBe(0)
  expect(second.regions.composer?.mutations).toBe(0)
})

test("a reply typing out live renders neither the sidebar, the header, an earlier message nor the composer", async ({ page }) => {
  const input = await openSession(page, live?.id, `Fixture reply for: ${live?.title ?? ""}`)
  await input.click()
  await page.keyboard.insertText(`${LIVE_MARK} type out a live reply`)
  await page.keyboard.press("Enter")
  await expect(page.locator(SCROLLER).getByText(/live word \d+/).last()).toBeVisible({ timeout: 15_000 })
  await untilTicks(fixtureAgentLiveTicks, 15)
  const regions = { ...UNRELATED, scroller: SCROLLER, composer: COMPOSER }
  const first = await during(page, regions, () => untilTicks(fixtureAgentLiveTicks, 20))
  const second = await during(page, regions, () => untilTicks(fixtureAgentLiveTicks, 20))
  expect(first.regions.scroller?.mutations).toBeGreaterThan(0)
  expectUnrelatedUntouched(first, second)
  expect(quieter("composer", first, second)).toEqual(UNTOUCHED)
})

test("another session's stream renders nothing in the open session", async ({ page }) => {
  await openSession(page, bystander?.id, `Fixture reply for: ${bystander?.title ?? ""}`)
  const regions = { ...UNRELATED, composer: COMPOSER, scroller: SCROLLER }
  const first = await during(page, regions, () => untilTicks(fixtureAgentProgressTicks, 6))
  const second = await during(page, regions, () => untilTicks(fixtureAgentProgressTicks, 6))
  expectUnrelatedUntouched(first, second)
  for (const counts of [first, second]) {
    expect(counts.regions.composer).toEqual(UNTOUCHED)
    expect(counts.regions.scroller).toEqual(UNTOUCHED)
  }
})
