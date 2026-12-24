import { beforeEach, describe, expect, test } from "vite-plus/test"
import { buttonNamed, clickOn, mountElement } from "#client/lib/testing/mountView.tsx"
import { MemoryRouter, Outlet, Route, Routes, useLocation } from "react-router-dom"
import { BoardsRoutePage } from "#client/app/BoardsRoutePage.tsx"
import { usePaneLayoutStore } from "#client/stores/paneLayoutStore.ts"
import { useBoardsStore } from "#client/stores/boardsStore.ts"
import { collectPanes, createDefaultLayout } from "#client/lib/paneTree/index.ts"
import type { KannaState } from "#client/app/useKannaState.ts"
import type { SidebarProjectGroup } from "#shared/types.ts"
import type { JsonValue } from "#shared/json.ts"


const BOARD = {
  id: "board-1",
  title: "Sprint",
  description: null,
  columnCount: 2,
  cardCount: 0,
  updatedAt: 0,
}

const PROJECT_GROUP: SidebarProjectGroup = {
  groupKey: "proj-1",
  localPath: "/repo/kanna",
  chats: [],
  previewChats: [],
  olderChats: [],
  defaultCollapsed: false,
}

async function mount(entry = "/boards/proj-1") {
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
    sidebarData: { starredProjectGroups: [], projectGroups: [PROJECT_GROUP] },
    chatNavigator: { openChat: (chatId: string) => openedChats.push(chatId) },
    handleCreateChat: (projectId: string) => {
      createdFor.push(projectId)
      return Promise.resolve()
    },
  } as unknown as KannaState

  const { container } = await mountElement(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/" element={<Outlet context={state} />}>
          <Route path="boards/:projectId" element={<BoardsRoutePage projectId="proj-1" />} />
        </Route>
      </Routes>
      <PathSpy onPath={(next) => { path = next }} />
    </MemoryRouter>,
  )
  return { container, openedChats, createdFor, path: () => path }
}

function PathSpy({ onPath }: { onPath: (path: string) => void }) {
  onPath(useLocation().pathname)
  return null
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
  test("opening a board navigates to its address and creates nothing", async () => {
    const harness = await mount()
    await clickOn(buttonNamed(harness.container, "Sprint"))

    expect(harness.path()).toBe("/boards/proj-1/board-1")
    expect(harness.createdFor).toEqual([])
    expect(harness.openedChats).toEqual([])
    expect(openTabTargets()).toEqual([])
  })
})
