import { test, expect, type Page } from "@playwright/test"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { INBOX_THREADS, seedInbox } from "#e2e/inbox-fixture.ts"
import { seedWorkspace } from "#e2e/workspace-fixture.ts"

let boot: KannaBoot | undefined

test.beforeEach(async () => {
  boot = await bootKanna({
    seed: async (home) => {
      await seedWorkspace(home, 0)
      await seedInbox(home)
    },
  })
})

test.afterEach(async () => {
  await boot?.stop()
})

function quickFilter(page: Page, label: string) {
  return page.getByRole("group", { name: "Quick filter" }).getByRole("button", { name: new RegExp(`^${label} \\d+$`) })
}

function rowFor(page: Page, sender: string) {
  return page.getByRole("checkbox", { name: `Select thread from ${sender}` })
}

async function listedSenders(page: Page): Promise<string[]> {
  const labels = await page.getByRole("checkbox", { name: /^Select thread from / }).evaluateAll((boxes) => boxes.map((box) => box.getAttribute("aria-label") ?? ""))
  return labels.map((label) => label.replace("Select thread from ", "")).sort()
}

function openThread(page: Page, sender: string) {
  return page.getByRole("button", { name: new RegExp(`^(Unread\\. )?${sender} · `) }).click()
}

const railInbox = (page: Page) => page.getByRole("navigation", { name: "Workspace" }).getByRole("button", { name: /^Inbox/ })

test("quick filters split needs-you, FYI, unread and snoozed threads, and reading a needs-you thread never answers it", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(`${boot.baseUrl}/inbox`)
  const { build, deploy, quota, reply } = INBOX_THREADS
  await expect(quickFilter(page, "Needs you")).toHaveText("Needs you 2")
  await expect(quickFilter(page, "Snoozed")).toHaveText("Snoozed 1")
  await quickFilter(page, "Needs you").click()
  await expect.poll(() => listedSenders(page)).toEqual([build.sender, reply.sender].sort())
  await quickFilter(page, "FYI").click()
  await expect.poll(() => listedSenders(page)).toEqual([deploy.sender])
  await quickFilter(page, "Snoozed").click()
  await expect.poll(() => listedSenders(page)).toEqual([quota.sender])
  await quickFilter(page, "Unread").click()
  await expect.poll(() => listedSenders(page)).toEqual([build.sender, reply.sender].sort())
  await expect(railInbox(page)).toHaveAccessibleName(/2 unread/)

  await openThread(page, build.sender)
  await expect(page).toHaveURL(new RegExp(`/inbox/${build.id}$`))
  await expect(page.getByText(build.summary).first()).toBeVisible()
  await expect(quickFilter(page, "Unread")).toHaveText("Unread 1")
  await expect(railInbox(page)).toHaveAccessibleName(/1 unread/)
  await expect(quickFilter(page, "Needs you")).toHaveText("Needs you 2")
  await quickFilter(page, "Needs you").click()
  await expect(rowFor(page, build.sender)).toHaveCount(1)
})

test("a deep-linked thread keeps its own reply draft across thread switches, retrying a reply its source cannot carry says why without sending a duplicate, and bulk unread matches the unread count", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 1280, height: 800 })
  const { build, reply } = INBOX_THREADS
  await page.goto(`${boot.baseUrl}/inbox/${build.id}`)
  await expect(page.getByText(build.summary).first()).toBeVisible()
  const replyBox = page.getByRole("textbox", { name: "Reply to the sender" })
  await replyBox.fill("Reverting the merge now")

  await openThread(page, reply.sender)
  await expect(page).toHaveURL(new RegExp(`/inbox/${reply.id}$`))
  await expect(replyBox).toHaveValue("")
  const failed = page.locator("li").filter({ hasText: "Sending the invoice copy now." })
  await expect(failed).toHaveCount(1)
  await expect(failed).toContainText("Failed: Fixture hook has no reply route")
  await failed.getByRole("button", { name: "Retry", exact: true }).click()
  await expect(page.getByText("This thread's source has no reply target")).toBeVisible()
  await expect(failed).toHaveCount(1)

  await openThread(page, build.sender)
  await expect(page).toHaveURL(new RegExp(`/inbox/${build.id}$`))
  await expect(replyBox).toHaveValue("Reverting the merge now")

  await expect(quickFilter(page, "Unread")).toHaveText("Unread 0")
  await rowFor(page, build.sender).check()
  await rowFor(page, reply.sender).check()
  const bulk = page.getByRole("toolbar", { name: "Bulk actions" })
  await expect(bulk.getByRole("status")).toHaveText("2 selected")
  await bulk.getByRole("button", { name: "Mark unread" }).click()
  await expect(quickFilter(page, "Unread")).toHaveText("Unread 2")
  await expect(railInbox(page)).toHaveAccessibleName(/2 unread/)
})

test("on a phone, the five quick filters fit the screen in one row, each count beside its label", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`${boot.baseUrl}/inbox`)
  const filters = page.getByRole("group", { name: "Quick filter" }).getByRole("button")
  await expect(filters).toHaveCount(5)
  const lineCounts = await filters.evaluateAll((buttons) => buttons.map((button) => {
    const texts = document.createTreeWalker(button, NodeFilter.SHOW_TEXT)
    const lines: DOMRect[] = []
    for (let text = texts.nextNode(); text; text = texts.nextNode()) {
      const range = document.createRange()
      range.selectNodeContents(text)
      for (const rect of range.getClientRects()) {
        const middle = rect.top + rect.height / 2
        if (!lines.some((line) => middle > line.top && middle < line.bottom)) lines.push(rect)
      }
    }
    return lines.length
  }))
  expect(lineCounts).toEqual([1, 1, 1, 1, 1])
  const rightEdges = await filters.evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().right))
  expect(Math.max(...rightEdges)).toBeLessThanOrEqual(390)
})
