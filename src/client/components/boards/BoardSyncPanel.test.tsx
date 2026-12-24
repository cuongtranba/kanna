import { describe, expect, test } from "vite-plus/test"
import { buttonNamed, clickOn, mountElement, typeInto } from "#client/lib/testing/mountView.tsx"
import { BoardSyncPanel, type BoardSyncPanelSocket } from "#client/components/boards/BoardSyncPanel.tsx"
import type { BoardSyncStatus } from "#shared/boards/sync-types.ts"
import type { SyncBinding, SyncConflict } from "#shared/boards/types.ts"
import type { ClientCommand } from "#shared/protocol.ts"

const BINDING: SyncBinding = {
  id: "bind-1",
  boardId: "board-1",
  providerId: "github-issues",
  projectId: null,
  sourceRef: { provider: "github-issues", owner: "acme", repo: "widgets" },
  direction: "both",
  allowAgentPush: true,
  cursor: null,
  lastPulledAt: null,
}

const CONFLICT: SyncConflict = {
  id: "conf-1",
  cardId: "card-9",
  bindingId: "bind-1",
  field: "title",
  localValue: null,
  remoteValue: null,
  resolvedAs: "remote",
  detectedAt: 0,
}

function status(overrides: Partial<BoardSyncStatus> = {}): BoardSyncStatus {
  return {
    bindings: [],
    conflicts: [],
    suggestedRepos: [{ projectId: "p1", projectName: "kanna", repo: { owner: "cuongtranba", repo: "kanna" }, boundTo: null }],
    routing: { open: { id: "c1", title: "Todo" }, closed: { id: "c3", title: "Done" } },
    ...overrides,
  }
}

async function mount(value: BoardSyncStatus) {
  const commands: ClientCommand[] = []
  const socket: BoardSyncPanelSocket = {
    command: <TResult,>(command: ClientCommand) => {
      commands.push(command)
      const type = (command as { type: string }).type
      if (type === "board.sync.status") return Promise.resolve(value as TResult)
      return Promise.resolve(undefined as TResult)
    },
  }
  const { container, unmount } = await mountElement(
    <BoardSyncPanel boardId="board-1" socket={socket} onClose={() => undefined} />,
  )
  return { container, commands, unmount }
}

function repoInput(container: HTMLElement): HTMLInputElement {
  const input = container.querySelector<HTMLInputElement>("#board-sync-repo")
  if (!input) throw new Error("no repo input")
  return input
}

function saveButton(container: HTMLElement): HTMLButtonElement {
  const button = repoInput(container).parentElement?.querySelector("button")
  if (!button) throw new Error(`no save button in: ${container.textContent ?? ""}`)
  return button
}

function suggestionButton(container: HTMLElement, projectName: string): HTMLButtonElement {
  const row = [...container.querySelectorAll("li")].find((candidate) =>
    candidate.textContent?.includes(projectName),
  )
  const button = [...(row?.querySelectorAll("button") ?? [])].find((candidate) =>
    /Connect|Move here|Confirm move/u.test(candidate.textContent ?? ""),
  )
  if (!button) throw new Error(`no suggestion button for ${projectName} in: ${container.textContent ?? ""}`)
  return button
}

describe("BoardSyncPanel", () => {
  test("every project in the workspace is offered as its own row", async () => {
    const harness = await mount(status())
    expect(harness.container.textContent).toContain("cuongtranba/kanna")
    expect(suggestionButton(harness.container, "kanna").textContent).toBe("Connect")
    expect(repoInput(harness.container).value).toBe("")
  })

  test("a bound board lists what it is connected to and still offers the unbound repos", async () => {
    const harness = await mount(status({ bindings: [BINDING] }))
    expect(harness.container.textContent).toContain("acme/widgets")
    expect(suggestionButton(harness.container, "kanna").textContent).toBe("Connect")
  })

  test("a repo already bound is not offered again", async () => {
    const harness = await mount(
      status({
        bindings: [BINDING],
        suggestedRepos: [
          { projectId: "p1", projectName: "widgets", repo: { owner: "acme", repo: "widgets" }, boundTo: null },
        ],
      }),
    )
    expect(() => suggestionButton(harness.container, "widgets")).toThrow()
  })

  test("a project with no remote is listed without a connect button", async () => {
    const harness = await mount(
      status({ suggestedRepos: [{ projectId: "p1", projectName: "scratch", repo: null, boundTo: null }] }),
    )
    expect(harness.container.textContent).toContain("No remote configured")
    expect(() => suggestionButton(harness.container, "scratch")).toThrow()
  })

  test("connecting a suggestion binds it with its project, so Start work finds the checkout", async () => {
    const harness = await mount(status())
    await clickOn(suggestionButton(harness.container, "kanna"))
    expect(harness.commands).toContainEqual({
      type: "board.sync.bind",
      boardId: "board-1",
      owner: "cuongtranba",
      repo: "kanna",
      direction: "pull",
      allowAgentPush: false,
      projectId: "p1",
      detachFromBoardId: null,
    })
  })

  test("each connected repo can be disconnected on its own", async () => {
    const harness = await mount(status({ bindings: [BINDING, { ...BINDING, id: "bind-2" }] }))
    await clickOn(buttonNamed(harness.container, "Disconnect bind-2"))
    expect(harness.commands.filter((command) => command.type === "board.sync.unbind")).toEqual([
      { type: "board.sync.unbind", boardId: "board-1", bindingId: "bind-2" },
    ])
  })

  test("routing is shown, not offered", async () => {
    const harness = await mount(status())
    expect(harness.container.textContent).toContain("Todo")
    expect(harness.container.textContent).toContain("Done")
    expect(harness.container.querySelector("select")).toBeNull()
  })

  test("a board marking no columns warns instead of blocking", async () => {
    const harness = await mount(status({ routing: { open: null, closed: null } }))
    expect(harness.container.textContent).toContain("marks no column as start or done")
    expect(suggestionButton(harness.container, "kanna").disabled).toBe(false)
  })

  test("binds the typed repo", async () => {
    const harness = await mount(status())
    await typeInto(repoInput(harness.container), "https://github.com/acme/widgets")
    await clickOn(saveButton(harness.container))
    expect(harness.commands).toContainEqual({
      type: "board.sync.bind",
      boardId: "board-1",
      owner: "acme",
      repo: "widgets",
      direction: "pull",
      allowAgentPush: false,
      projectId: null,
      detachFromBoardId: null,
    })
  })

  test("a typed repo that matches a project carries that project", async () => {
    const harness = await mount(status())
    await typeInto(repoInput(harness.container), "cuongtranba/kanna")
    await clickOn(saveButton(harness.container))
    expect(harness.commands).toContainEqual({
      type: "board.sync.bind",
      boardId: "board-1",
      owner: "cuongtranba",
      repo: "kanna",
      direction: "pull",
      allowAgentPush: false,
      projectId: "p1",
      detachFromBoardId: null,
    })
  })

  test("the typed field cannot be submitted empty", async () => {
    const harness = await mount(status())
    expect(saveButton(harness.container).disabled).toBe(true)
  })

  test("refuses something that is not a repository, without sending anything", async () => {
    const harness = await mount(status())
    await typeInto(repoInput(harness.container), "kanna")
    await clickOn(saveButton(harness.container))
    expect(harness.container.textContent).toContain("not a repository")
    expect(harness.commands.some((c) => (c as { type: string }).type === "board.sync.bind")).toBe(false)
  })

  test("moving a repo off another board takes two clicks, and only the second sends", async () => {
    const harness = await mount(
      status({
        suggestedRepos: [
          {
            projectId: "p1",
            projectName: "kanna",
            repo: { owner: "cuongtranba", repo: "kanna" },
            boundTo: { boardId: "board-9", boardTitle: "Old board", cardCount: 12 },
          },
        ],
      }),
    )
    expect(harness.container.textContent).toContain('Already connected to board "Old board"')
    expect(suggestionButton(harness.container, "kanna").textContent).toBe("Move here")

    await clickOn(suggestionButton(harness.container, "kanna"))
    expect(harness.commands.some((c) => (c as { type: string }).type === "board.sync.bind")).toBe(false)
    expect(harness.container.textContent).toContain("will detach it from")
    expect(harness.container.textContent).toContain("12 cards stay on that board")

    await clickOn(suggestionButton(harness.container, "kanna"))
    expect(harness.commands).toContainEqual({
      type: "board.sync.bind",
      boardId: "board-1",
      owner: "cuongtranba",
      repo: "kanna",
      direction: "pull",
      allowAgentPush: false,
      projectId: "p1",
      detachFromBoardId: "board-9",
    })
  })

  test("cancelling the move sends nothing and restores the offer", async () => {
    const harness = await mount(
      status({
        suggestedRepos: [
          {
            projectId: "p1",
            projectName: "kanna",
            repo: { owner: "cuongtranba", repo: "kanna" },
            boundTo: { boardId: "board-9", boardTitle: "Old board", cardCount: 1 },
          },
        ],
      }),
    )
    await clickOn(suggestionButton(harness.container, "kanna"))
    await clickOn(buttonNamed(harness.container, "Cancel"))
    expect(harness.commands.some((c) => (c as { type: string }).type === "board.sync.bind")).toBe(false)
    expect(suggestionButton(harness.container, "kanna").textContent).toBe("Move here")
  })

  test("a Stack connects every unbound project at once", async () => {
    const harness = await mount(
      status({
        suggestedRepos: [
          { projectId: "p1", projectName: "api", repo: { owner: "acme", repo: "api" }, boundTo: null },
          { projectId: "p2", projectName: "web", repo: { owner: "acme", repo: "web" }, boundTo: null },
        ],
      }),
    )
    const connectAll = buttonNamed(harness.container, "Connect all")
    expect(connectAll.textContent).toBe("Connect all 2")
    await clickOn(connectAll)
    const bound = harness.commands.filter((c) => (c as { type: string }).type === "board.sync.bind")
    expect(bound.map((c) => (c as { repo: string }).repo).sort()).toEqual(["api", "web"])
  })

  test("Connect all skips a repo that belongs to another board", async () => {
    const harness = await mount(
      status({
        suggestedRepos: [
          { projectId: "p1", projectName: "api", repo: { owner: "acme", repo: "api" }, boundTo: null },
          { projectId: "p2", projectName: "web", repo: { owner: "acme", repo: "web" }, boundTo: null },
          {
            projectId: "p3",
            projectName: "docs",
            repo: { owner: "acme", repo: "docs" },
            boundTo: { boardId: "board-9", boardTitle: "Old board", cardCount: 3 },
          },
        ],
      }),
    )
    const connectAll = buttonNamed(harness.container, "Connect all")
    expect(connectAll.textContent).toBe("Connect all 2")
    await clickOn(connectAll)
    const bound = harness.commands.filter((c) => (c as { type: string }).type === "board.sync.bind")
    expect(bound.map((c) => (c as { repo: string }).repo).sort()).toEqual(["api", "web"])
  })

  test("a row follows the board's direction until it overrides it", async () => {
    const harness = await mount(status())
    await clickOn(buttonNamed(harness.container, "Push"))
    await clickOn(suggestionButton(harness.container, "kanna"))
    expect(harness.commands).toContainEqual({
      type: "board.sync.bind",
      boardId: "board-1",
      owner: "cuongtranba",
      repo: "kanna",
      direction: "push",
      allowAgentPush: false,
      projectId: "p1",
      detachFromBoardId: null,
    })
  })

  test("shows the conflict log, and says so when it is empty", async () => {
    const empty = await mount(status())
    expect(empty.container.textContent).toContain("Nothing has changed in both places.")
    empty.unmount()

    const withConflict = await mount(status({ conflicts: [CONFLICT] }))
    expect(withConflict.container.textContent).toContain("title changed in both places")
    expect(withConflict.container.textContent).toContain("took theirs")
  })
})
