import { useCallback } from "react"
import { useNavigate, useOutletContext } from "react-router-dom"
import { BoardsPage } from "../components/boards/BoardsPage"
import type { WorkspaceCrumb, WorkspaceNavigate } from "../components/workspace/WorkspaceHeader"
import { stackPath } from "../lib/paneTree"
import { PageTopBar, projectsCrumb } from "./PageHeader"
import type { KannaState } from "./useKannaState"

export function StackBoardsRoutePage({ stackId }: { stackId: string }) {
  const state = useOutletContext<KannaState>()
  const navigate = useNavigate()

  const stack = state.sidebarData.stacks.find((candidate) => candidate.id === stackId)
  const stackName = stack ? stack.title : "Stack"

  const handleOpenBoard = useCallback(
    (openedBoardId: string) => {
      navigate(`/boards/stack/${stackId}/${openedBoardId}`)
    },
    [navigate, stackId],
  )

  const trail = (go: WorkspaceNavigate): readonly WorkspaceCrumb[] => [
    projectsCrumb(go),
    { label: stackName, onSelect: () => go(stackPath(stackId)) },
    { label: "Boards" },
  ]

  return (
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-background">
      <PageTopBar trail={trail} />
      <BoardsPage
        ownerKind="stack"
        ownerId={stackId}
        ownerName={stackName}
        socket={state.socket}
        onOpenBoard={handleOpenBoard}
      />
    </div>
  )
}
