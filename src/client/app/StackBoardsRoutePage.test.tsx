import { beforeEach, describe, expect, test } from "vite-plus/test"
import { buttonNamed, clickOn, mountElement } from "#client/lib/testing/mountView.tsx"
import { MemoryRouter, Outlet, Route, Routes, useLocation } from "react-router-dom"
import { StackBoardsRoutePage } from "#client/app/StackBoardsRoutePage.tsx"
import { usePaneLayoutStore } from "#client/stores/paneLayoutStore.ts"
import { useBoardsStore } from "#client/stores/boardsStore.ts"
import { collectPanes, createDefaultLayout } from "#client/lib/paneTree/index.ts"
import type { KannaState } from "#client/app/useKannaState.ts"
import type { StackSummary } from "#shared/types.ts"
import type { JsonValue } from "#shared/json.ts"


const BOARD = {
  id: "board-1",
  title: "Sprint",
  description: null,
  columnCount: 2,
  cardCount: 0,
  updatedAt: 0,
}

const STACK: StackSummary = {
  id: "stack-1",
  title: "Kanna + ccom",
  projectIds: ["proj-1", "proj-2"],
  memberCount: 2,
  createdAt: 0,
  updatedAt: 0,
}

async function mount(stacks: StackSummary[], entry = "/boards/stack/stack-1") {
  let path = entry

  const state = {
    socket: {
      subscribe: <TSnapshot,>(topic: JsonValue, onSnapshot: (snapshot: TSnapshot) => void) => {
        const type = (topic as { type: string }).type
        if (type === "boards") {
          onSnapshot({ ownerKind: "stack", ownerId: "stack-1", boards: [BOARD] } as TSnapshot)
        }
        return () => undefined
      },
      command: (command: JsonValue) =>
        Promise.resolve((command as { type: string }).type === "board.templates.list" ? [] : undefined),
    },
    sidebarData: { stacks, starredProjectGroups: [], projectGroups: [] },
  } as unknown as KannaState

  const { container } = await mountElement(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/" element={<Outlet context={state} />}>
          <Route path="boards/stack/:stackId" element={<StackBoardsRoutePage stackId="stack-1" />} />
        </Route>
      </Routes>
      <PathSpy onPath={(next) => { path = next }} />
    </MemoryRouter>,
  )
  return { container, path: () => path }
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

describe("StackBoardsRoutePage", () => {
  test("renders the Stack's own title, not a project's", async () => {
    const harness = await mount([STACK])
    expect(harness.container.textContent).toContain("Kanna + ccom")
  })

  test("opening a board navigates to /boards/stack/:stackId/:boardId and creates nothing", async () => {
    const harness = await mount([STACK])
    await clickOn(buttonNamed(harness.container, "Sprint"))

    expect(harness.path()).toBe("/boards/stack/stack-1/board-1")
    expect(openTabTargets()).toEqual([])
  })
})
