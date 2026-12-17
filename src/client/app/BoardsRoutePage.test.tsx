import { beforeEach, describe, expect, test } from "vite-plus/test"
import { act } from "react"
import { createRoot } from "react-dom/client"
import "#client/lib/testing/setupHappyDom.ts"
import { MemoryRouter, Outlet, Route, Routes, useLocation } from "react-router-dom"
import { BoardsRoutePage } from "#client/app/BoardsRoutePage.tsx"
import { usePaneLayoutStore } from "#client/stores/paneLayoutStore.ts"
import { useBoardsStore } from "#client/stores/boardsStore.ts"
import { collectPanes, createDefaultLayout } from "#client/lib/paneTree/index.ts"
import type { KannaState } from "#client/app/useKannaState.ts"
import type { SidebarChatRow, SidebarProjectGroup } from "#shared/types.ts"
import type { JsonValue } from "#shared/json.ts"


const BOARD = {
  id: "board-1",
  title: "Sprint",
  description: null,
  columnCount: 2,
  cardCount: 0,
  updatedAt: 0,
}

function chatRow(chatId: string): SidebarChatRow {
  return { chatId, title: "Chat", updatedAt: 0 } as unknown as SidebarChatRow
}

function group(chats: SidebarChatRow[]): SidebarProjectGroup {
  return {
    groupKey: "proj-1",
    localPath: "/repo/kanna",
    chats,
    previewChats: [],
  } as unknown as SidebarProjectGroup
}

interface Harness {
  container: HTMLDivElement
  openedChats: string[]
  createdFor: string[]
  path: () => string
  unmount: () => void
}

async function mount(chats: SidebarChatRow[], entry = "/boards/proj-1"): Promise<Harness> {
  const openedChats: string[] = []
  const createdFor: string[] = []
  let path = entry

  const state = {
    socket: {
      subscribe: <TSnapshot,>(topic: JsonValue, onSnapshot: (snapshot: TSnapshot) => void) => {
        const type = (topic as { type: string }).type
        if (type === "boards") {
          onSnapshot({ ownerKind: "project", ownerId: "proj-1", boards: [BOARD] } as TSnapshot)
        }
        return () => undefined
      },
      command: (command: JsonValue) =>
        Promise.resolve((command as { type: string }).type === "board.templates.list" ? [] : undefined),
    },
    sidebarData: { starredProjectGroups: [], projectGroups: [group(chats)] },
    chatNavigator: { openChat: (chatId: string) => openedChats.push(chatId) },
    handleCreateChat: (projectId: string) => {
      createdFor.push(projectId)
      return Promise.resolve()
    },
  } as unknown as KannaState

  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/" element={<Outlet context={state} />}>
            <Route path="boards/:projectId" element={<BoardsRoutePage projectId="proj-1" />} />
          </Route>
        </Routes>
        <PathSpy onPath={(next) => { path = next }} />
      </MemoryRouter>,
    )
  })
  return {
    container,
    openedChats,
    createdFor,
    path: () => path,
    unmount: () => {
      act(() => root.unmount())
      container.remove()
    },
  }
}

function PathSpy({ onPath }: { onPath: (path: string) => void }) {
  onPath(useLocation().pathname)
  return null
}

function byText(container: HTMLElement, text: string): HTMLElement {
  const found = [...container.querySelectorAll("button")].find((node) =>
    (node.textContent ?? "").includes(text),
  )
  if (!found) throw new Error(`no "${text}" button in: ${container.textContent ?? ""}`)
  return found
}

function openTabTargets(): JsonValue[] {
  const layout = usePaneLayoutStore.getState().getLayout()
  return collectPanes(layout.root).flatMap((pane) => pane.tabs.map((tab) => tab.target))
}

beforeEach(() => {
  usePaneLayoutStore.setState({ layout: createDefaultLayout(), nodeSequence: 0 })
  useBoardsStore.setState({ boardsByOwner: {}, viewByBoard: {}, pageSizeByBoard: {} })
})

describe("BoardsRoutePage", () => {
  test("lists the project's boards", async () => {
    const harness = await mount([chatRow("chat-1")])
    expect(harness.container.textContent).toContain("Sprint")
    harness.unmount()
  })

  test("opening a board navigates to its address and creates nothing", async () => {
    const harness = await mount([])
    await act(async () => {
      byText(harness.container, "Sprint").click()
    })

    expect(harness.path()).toBe("/boards/proj-1/board-1")
    expect(harness.createdFor).toEqual([])
    expect(harness.openedChats).toEqual([])
    expect(openTabTargets()).toEqual([])
    harness.unmount()
  })
})
