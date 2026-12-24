import { beforeEach, describe, expect, test } from "vite-plus/test"
import { act } from "react"
import { buttonNamed, clickOn, mountElement, typeInto } from "#client/lib/testing/mountView.tsx"
import { BoardPane, type BoardPaneSocket } from "#client/components/boards/BoardPane.tsx"
import { useBoardsStore } from "#client/stores/boardsStore.ts"
import type { BoardSnapshot, ClientCommand, SubscriptionTopic } from "#shared/protocol.ts"
import type { BoardViewSnapshot } from "#shared/boards/types.ts"


const VIEW: BoardViewSnapshot = {
  board: {
    id: "board-1",
    ownerKind: "project",
    ownerId: "p1",
    title: "Untitled board",
    description: null,
    templateId: null,
    cardFields: [],
    createdAt: 0,
    updatedAt: 0,
    archivedAt: null,
  },
  columns: [],
  counts: {},
  cards: {},
  cursors: {},
  chatLinksByCard: {},
  newSince: null,
}

async function mount(): Promise<{ container: HTMLElement; commands: ClientCommand[] }> {
  const commands: ClientCommand[] = []
  const socket: BoardPaneSocket = {
    subscribe: (_topic: SubscriptionTopic, onSnapshot: (snapshot: BoardSnapshot) => void) => {
      onSnapshot({ boardId: "board-1", view: VIEW })
      return () => undefined
    },
    command: <TResult,>(command: ClientCommand) => {
      commands.push(command)
      return Promise.resolve(undefined as TResult)
    },
  }
  const { container } = await mountElement(<BoardPane boardId="board-1" socket={socket} />)
  return { container, commands }
}

function titleInput(container: HTMLElement): HTMLInputElement {
  const input = container.querySelector<HTMLInputElement>("input[aria-label='Board name']")
  if (!input) throw new Error("title is not being edited")
  return input
}

function press(input: HTMLInputElement, key: string) {
  act(() => {
    input.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }))
  })
}

function boardUpdates(commands: ClientCommand[]) {
  return commands.filter((c) => (c as { type: string }).type === "board.update")
}

beforeEach(() => {
  useBoardsStore.setState({ boardsByOwner: {}, viewByBoard: {}, pageSizeByBoard: {} })
})

describe("renaming a board from its header", () => {
  test("clicking the title opens an editor seeded with it", async () => {
    const harness = await mount()
    await clickOn(buttonNamed(harness.container, "Untitled board"))
    expect(titleInput(harness.container).value).toBe("Untitled board")
  })

  test("Enter commits the new name", async () => {
    const harness = await mount()
    await clickOn(buttonNamed(harness.container, "Untitled board"))
    await typeInto(titleInput(harness.container), "Sprint 12")
    press(titleInput(harness.container), "Enter")

    expect(boardUpdates(harness.commands)).toEqual([
      { type: "board.update", boardId: "board-1", title: "Sprint 12" },
    ])
  })

  test("Escape discards without sending anything", async () => {
    const harness = await mount()
    await clickOn(buttonNamed(harness.container, "Untitled board"))
    await typeInto(titleInput(harness.container), "Discard me")
    press(titleInput(harness.container), "Escape")

    expect(boardUpdates(harness.commands)).toEqual([])
    expect(harness.container.textContent).toContain("Untitled board")
  })

  test("an empty or unchanged name sends nothing", async () => {
    const harness = await mount()
    await clickOn(buttonNamed(harness.container, "Untitled board"))
    await typeInto(titleInput(harness.container), "   ")
    press(titleInput(harness.container), "Enter")
    expect(boardUpdates(harness.commands)).toEqual([])

    await clickOn(buttonNamed(harness.container, "Untitled board"))
    await typeInto(titleInput(harness.container), "Untitled board")
    press(titleInput(harness.container), "Enter")
    expect(boardUpdates(harness.commands)).toEqual([])
  })
})
