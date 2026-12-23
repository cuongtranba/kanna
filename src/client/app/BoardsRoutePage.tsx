import { useCallback } from "react"
import { useNavigate, useOutletContext } from "react-router-dom"
import { BoardsPage } from "#client/components/boards/BoardsPage.tsx"
import type { WorkspaceCrumb, WorkspaceNavigate } from "#client/components/workspace/WorkspaceHeader.tsx"
import { projectPath } from "#client/lib/paneTree/index.ts"
import { fileNameOfPath } from "#client/lib/pathUtils.ts"
import { PageTopBar, projectsCrumb } from "#client/app/PageHeader.tsx"
import type { KannaState } from "#client/app/useKannaState.ts"
import { allProjectGroups } from "#shared/sidebar-data.ts"

export function BoardsRoutePage({ projectId }: { projectId: string }) {
  const state = useOutletContext<KannaState>()
  const navigate = useNavigate()

  const group = allProjectGroups(state.sidebarData).find((candidate) => candidate.groupKey === projectId)
  const projectName = group ? fileNameOfPath(group.localPath) : "Project"

  const handleOpenBoard = useCallback(
    (openedBoardId: string) => {
      navigate(`/boards/${projectId}/${openedBoardId}`)
    },
    [navigate, projectId],
  )

  const trail = (go: WorkspaceNavigate): readonly WorkspaceCrumb[] => [
    projectsCrumb(go),
    { label: projectName, onSelect: () => go(projectPath(projectId)) },
    { label: "Boards" },
  ]

  return (
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-background">
      <PageTopBar trail={trail} />
      <BoardsPage
        ownerKind="project"
        ownerId={projectId}
        ownerName={projectName}
        socket={state.socket}
        onOpenBoard={handleOpenBoard}
      />
    </div>
  )
}
