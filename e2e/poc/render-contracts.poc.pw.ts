import { mkdir, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { test, expect, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { STREAM_MARK, fixtureAgentProgressTicks } from "#e2e/fixture-agent/index.ts"
import { LONG_SESSION_ID, seedLongSession } from "#e2e/perf/long-session-fixture.ts"
import { fixtureSessions, seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"
import { frames, installRegionProbe, regionCounts, watchRegions } from "#e2e/poc/render-regions-probe.ts"

let boot: KannaBoot | undefined
const chats = new Map<string, string>()
const [owner, , , , bystander] = fixtureSessions(0)
const baseline: Record<string, object> = {}
const SIDEBAR = "[data-sidebar]"
const NAVBAR = "[data-chat-navbar]"
const ROWS = "[data-transcript-row-id]"
const SCROLLER = "[data-transcript-scroller]"
const COMPOSER = "[data-poc-composer]"

test.describe.configure({ mode: "serial" })

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ agent: "fixture", seed: async (home) => { await seedWorkspace(home, 0); await seedLongSession(home, 60) } })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl)
  await page.waitForSelector(SIDEBAR, { state: "attached" })
  const sessionIds = [owner?.id ?? "", bystander?.id ?? "", LONG_SESSION_ID]
  const imported = JSON.parse(await wsCommand(page, "import", { type: "sessions.importClaudeSession", sessionIds }))
  for (const result of imported.result?.results ?? []) if (typeof result.chatId === "string") chats.set(String(result.sessionId), result.chatId)
  await page.close()
  if (chats.size !== 3) throw new Error(`import failed: ${JSON.stringify(imported)}`)
})

test.afterAll(async () => {
  await boot?.stop()
  const out = join(import.meta.dirname, "..", ".output", "render-baseline", `${process.env.RENDER_BASELINE_LABEL ?? "run"}.json`)
  await mkdir(dirname(out), { recursive: true })
  await writeFile(out, JSON.stringify(baseline, null, 1))
})

async function openChat(page: Page, sessionId: string, text: string) {
  await installRegionProbe(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${boot?.baseUrl ?? ""}/chat/${chats.get(sessionId) ?? ""}`)
  await expect(page.locator(SCROLLER).getByText(text).first()).toBeVisible()
  const input = page.getByRole("textbox", { name: "Session input" })
  await expect(input).toBeVisible()
  await input.evaluate((node, scroller) => {
    let region: Element = node
    while (region.parentElement && !region.parentElement.querySelector(scroller)) region = region.parentElement
    region.setAttribute("data-poc-composer", "")
  }, SCROLLER)
  return input
}

test("typing in the composer", async ({ page }) => {
  if (!owner) throw new Error("boot failed")
  const input = await openChat(page, owner.id, `Fixture reply for: ${owner.title}`)
  await input.click()
  await page.keyboard.type("warm")
  await frames(page, 30)
  await watchRegions(page, { sidebar: SIDEBAR, navbar: NAVBAR, previousRows: ROWS, composer: COMPOSER })
  await page.keyboard.type("twenty keystrokes ok")
  await expect(input).toHaveText("warmtwenty keystrokes ok")
  await frames(page, 30)
  baseline.typing20 = await regionCounts(page)
})

test("idle for 300 frames, then a no-op click on the open session", async ({ page }) => {
  if (!owner) throw new Error("boot failed")
  await openChat(page, owner.id, `Fixture reply for: ${owner.title}`)
  await frames(page, 60)
  await watchRegions(page, { sidebar: SIDEBAR, navbar: NAVBAR, previousRows: ROWS, composer: COMPOSER, app: "#root" })
  await frames(page, 300)
  baseline.idle300frames = await regionCounts(page)
  await watchRegions(page, { sidebar: SIDEBAR, navbar: NAVBAR, previousRows: ROWS, composer: COMPOSER, app: "#root" })
  await page.locator(SCROLLER).getByText(`Fixture reply for: ${owner.title}`).first().click()
  await frames(page, 30)
  baseline.noopClickOnTranscript = await regionCounts(page)
})

test("switching between two open sessions", async ({ page }) => {
  if (!owner || !bystander) throw new Error("boot failed")
  await openChat(page, owner.id, `Fixture reply for: ${owner.title}`)
  await page.getByRole("region", { name: "Recent sessions" }).getByRole("button", { name: new RegExp(`^${bystander.title}`) }).click()
  await expect(page.getByRole("tab")).toHaveCount(2)
  await expect(page.locator(SCROLLER).getByText(`Fixture reply for: ${bystander.title}`).first()).toBeVisible()
  await frames(page, 30)
  await watchRegions(page, { sidebar: SIDEBAR, app: "#root" })
  await page.getByRole("tab").filter({ hasText: owner.title }).click()
  await expect(page.locator(SCROLLER).getByText(`Fixture reply for: ${owner.title}`).first()).toBeVisible()
  await frames(page, 30)
  baseline.switchSession = await regionCounts(page)
})

test("scrolling a long chat", async ({ page }) => {
  await openChat(page, LONG_SESSION_ID, "Turn 59")
  await frames(page, 60)
  const scroller = page.locator(SCROLLER).first()
  await scroller.hover()
  await watchRegions(page, { sidebar: SIDEBAR, navbar: NAVBAR, composer: COMPOSER, scroller: SCROLLER })
  const before = await scroller.evaluate((node) => node.scrollTop)
  for (let step = 0; step < 20; step += 1) await page.mouse.wheel(0, -400)
  await expect.poll(async () => await scroller.evaluate((node) => node.scrollTop)).toBeLessThan(before - 4000)
  await frames(page, 30)
  const after = await scroller.evaluate((node) => node.scrollTop)
  baseline.scroll20wheels = { scrolledPx: before - after, mountedRows: await page.locator(ROWS).count(), ...(await regionCounts(page)) }
})

test("a turn starting and then streaming entries", async ({ page }) => {
  if (!boot || !owner) throw new Error("boot failed")
  const input = await openChat(page, owner.id, `Fixture reply for: ${owner.title}`)
  await input.click()
  await page.keyboard.insertText(`${STREAM_MARK} stream for the render baseline`)
  await frames(page, 30)
  await watchRegions(page, { sidebar: SIDEBAR, navbar: NAVBAR, previousRows: ROWS, composer: COMPOSER })
  await page.keyboard.press("Enter")
  await expect(page.locator(SCROLLER).getByText(/Fixture progress \d+/).last()).toBeVisible({ timeout: 15_000 })
  baseline.turnStart = await regionCounts(page)
  await watchRegions(page, { sidebar: SIDEBAR, navbar: NAVBAR, previousRows: ROWS, composer: COMPOSER, scroller: SCROLLER })
  const ticks = await fixtureAgentProgressTicks(boot.kannaHome)
  await expect.poll(() => fixtureAgentProgressTicks(boot?.kannaHome ?? ""), { timeout: 20_000 }).toBeGreaterThanOrEqual(ticks + 12)
  const counts = await regionCounts(page)
  baseline.streaming = { ticks: (await fixtureAgentProgressTicks(boot.kannaHome)) - ticks, ...counts }
})

test("another session streams while this one is open", async ({ page }) => {
  if (!boot || !bystander) throw new Error("boot failed")
  await openChat(page, bystander.id, `Fixture reply for: ${bystander.title}`)
  await frames(page, 60)
  await watchRegions(page, { sidebar: SIDEBAR, navbar: NAVBAR, previousRows: ROWS, composer: COMPOSER, scroller: SCROLLER })
  const ticks = await fixtureAgentProgressTicks(boot.kannaHome)
  await expect.poll(() => fixtureAgentProgressTicks(boot?.kannaHome ?? ""), { timeout: 20_000 }).toBeGreaterThanOrEqual(ticks + 12)
  const counts = await regionCounts(page)
  baseline.otherSessionStreams = { ticks: (await fixtureAgentProgressTicks(boot.kannaHome)) - ticks, ...counts }
})
