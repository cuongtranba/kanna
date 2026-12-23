import { test, expect, type Page } from "@playwright/test"
import { join } from "node:path"
import { bootKanna, type KannaBoot } from "#e2e/boot.ts"
import { seedWorkspace } from "#e2e/workspace-fixture.ts"
import { wsCommand } from "#e2e/ws-command.ts"

let boot: KannaBoot | undefined
let projectId = ""
let stackId = ""
let projectBoardId = ""
let stackBoardId = ""

async function command(page: Page, id: string, body: object): Promise<Record<string, unknown>> {
  const envelope = JSON.parse(await wsCommand(page, id, body))
  if (envelope.type !== "ack") throw new Error(`${id} failed: ${JSON.stringify(envelope)}`)
  return envelope.result ?? {}
}

async function seedBoard(page: Page, ownerKind: "project" | "stack", ownerId: string, title: string, cardTitle: string): Promise<string> {
  const board = await command(page, `board-${ownerKind}`, { type: "board.create", ownerKind, ownerId, title })
  const boardId = String(board.id ?? "")
  const todo = await command(page, `todo-${ownerKind}`, { type: "board.column.create", boardId, title: "To do" })
  await command(page, `doing-${ownerKind}`, { type: "board.column.create", boardId, title: "Doing", afterColumnId: todo.id })
  await command(page, `card-${ownerKind}`, { type: "board.card.create", boardId, columnId: todo.id, title: cardTitle })
  return boardId
}

test.beforeAll(async ({ browser }) => {
  boot = await bootKanna({ seed: async (home) => { await seedWorkspace(home, 0) } })
  const page = await browser.newPage()
  await page.goto(boot.baseUrl + "/projects")
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const open = async (relative: string) => String((await command(page, `open-${relative}`, { type: "project.open", localPath: join(boot!.kannaHome, relative) })).projectId ?? "")
  projectId = await open("work/alpha/kanna-app")
  const beta = await open("work/beta/kanna-app")
  stackId = String((await command(page, "stack", { type: "stack.create", title: "Fixture platform stack", projectIds: [projectId, beta] })).stackId ?? "")
  projectBoardId = await seedBoard(page, "project", projectId, "Alpha roadmap", "Rename the rail sections")
  stackBoardId = await seedBoard(page, "stack", stackId, "Platform release", "Ship the rail across both apps")
  await page.close()
})

test.afterAll(async () => {
  await boot?.stop()
})

test("a project board opens from its deep link with its columns and cards", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.goto(`${boot.baseUrl}/boards/${projectId}/${projectBoardId}`)
  await expect(page.getByText("Alpha roadmap").first()).toBeVisible()
  await expect(page.getByText("To do").first()).toBeVisible()
  await expect(page.getByText("Doing").first()).toBeVisible()
  await expect(page.getByText("Rename the rail sections")).toBeVisible()
  await expect(page.getByText("Ship the rail across both apps")).toHaveCount(0)
})

test("a stack board deep link opens the stack's board, never resolving the stack id as a project", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await page.goto(`${boot.baseUrl}/boards/stack/${stackId}`)
  await expect(page.getByText("Fixture platform stack").first()).toBeVisible()
  await expect(page.getByText("Platform release").first()).toBeVisible()
  await expect(page.getByText("Alpha roadmap")).toHaveCount(0)
  await page.goto(`${boot.baseUrl}/boards/stack/${stackId}/${stackBoardId}`)
  await expect(page.getByText("Ship the rail across both apps")).toBeVisible()
  await expect(page.getByText("Rename the rail sections")).toHaveCount(0)
  await expect(page.getByText(/project not found/i)).toHaveCount(0)
})

async function moveCardByKeyboard(page: Page, url: string, cardName: RegExp) {
  await page.goto(url)
  const card = page.getByRole("group", { name: "To do" }).getByRole("button", { name: cardName })
  await expect(card).toBeVisible()
  await page.getByRole("group", { name: "To do" }).getByText("To do", { exact: true }).click()
  for (let step = 0; step < 10; step += 1) {
    if (await card.evaluate((element) => element === document.activeElement)) break
    await page.keyboard.press("Tab")
  }
  await expect(card).toBeFocused()

  await page.keyboard.press("Shift+F10")
  const moveItem = page.getByRole("menuitem", { name: "Move to Doing" })
  await expect(moveItem).toBeVisible()
  await expect(page.getByRole("menuitem", { name: "Move to To do" })).toHaveCount(0)
  for (let step = 0; step < 6; step += 1) {
    if (await moveItem.evaluate((element) => element === document.activeElement)) break
    await page.keyboard.press("ArrowDown")
  }
  await expect(moveItem).toBeFocused()
  await page.keyboard.press("Enter")

  const doing = page.getByRole("group", { name: "Doing" })
  await expect(doing.getByRole("button", { name: cardName })).toBeVisible()
  await expect(page.getByRole("group", { name: "To do" }).getByRole("button", { name: cardName })).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole("group", { name: "Doing" }).getByRole("button", { name: cardName })).toBeVisible()
}

test("a board card moves to another column from the keyboard alone, and stays there after a reload", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await moveCardByKeyboard(page, `${boot.baseUrl}/boards/${projectId}/${projectBoardId}`, /Rename the rail sections/)
})

test("a stack board card moves to another column from the keyboard alone, and stays there after a reload", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  await moveCardByKeyboard(page, `${boot.baseUrl}/boards/stack/${stackId}/${stackBoardId}`, /Ship the rail across both apps/)
  await expect(page.getByText(/project not found/i)).toHaveCount(0)
})

test("a card's issue link opens the issue in a new tab and leaves the board where it was, with the request held inside the test", async ({ page }) => {
  if (!boot) throw new Error("boot failed")
  const issueUrl = "https://github.com/kanna-fixtures/rail/issues/412"
  const intercepted: string[] = []
  await page.context().route("https://github.com/**", async (route) => {
    intercepted.push(route.request().url())
    await route.fulfill({ status: 200, contentType: "text/html", body: "<title>Intercepted issue</title>" })
  })
  await page.goto(`${boot.baseUrl}/projects`)
  await page.waitForSelector("[data-sidebar]", { state: "attached" })
  const board = await command(page, "issue-board", { type: "board.create", ownerKind: "project", ownerId: projectId, title: "Issue triage" })
  const boardId = String(board.id ?? "")
  const column = await command(page, "issue-column", { type: "board.column.create", boardId, title: "To do" })
  await command(page, "issue-fields", { type: "board.update", boardId, cardFields: [{ id: "externalUrl", label: "Source", kind: "url" }] })
  const card = await command(page, "issue-card", { type: "board.card.create", boardId, columnId: column.id, title: "Fix the reconnect toast" })
  await command(page, "issue-link", { type: "board.card.update", cardId: card.id, content: { externalUrl: { kind: "url", value: issueUrl } } })

  const boardUrl = `${boot.baseUrl}/boards/${projectId}/${boardId}`
  await page.goto(boardUrl)
  await page.getByRole("button", { name: /Fix the reconnect toast/ }).first().click()
  const drawer = page.locator('[aria-label="Card detail"]')
  await expect(drawer.getByRole("heading", { name: "Fix the reconnect toast" })).toBeVisible()
  await expect(drawer).toContainText("Start work needs a git checkout")
  const link = drawer.getByRole("link", { name: "github.com/kanna-fixtures/rail/issues/412" })
  await expect(link).toHaveAttribute("href", issueUrl)
  await expect(link).toHaveAttribute("target", "_blank")
  await expect(link).toHaveAttribute("rel", /noreferrer/)

  const popupOpened = page.waitForEvent("popup")
  await link.click()
  const popup = await popupOpened
  await expect(popup).toHaveTitle("Intercepted issue")
  expect(popup.url()).toBe(issueUrl)
  expect(intercepted).toEqual([issueUrl])
  await expect(page).toHaveURL(boardUrl)
  await expect(drawer).toBeVisible()
  await popup.close()
})
