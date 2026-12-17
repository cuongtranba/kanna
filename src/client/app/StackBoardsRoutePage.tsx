import { useCallback } from "react"
import { useNavigate, useOutletContext } from "react-router-dom"
import { BoardsPage } from "#client/components/boards/BoardsPage.tsx"
import type { KannaState } from "#client/app/useKannaState.ts"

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

  return (
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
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
