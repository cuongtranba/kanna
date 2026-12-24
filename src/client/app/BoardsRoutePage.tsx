import { useCallback, useMemo } from "react"
import { useNavigate, useOutletContext } from "react-router-dom"
import { BoardsPage } from "#client/components/boards/BoardsPage.tsx"
import type { WorkspaceCrumb, WorkspaceNavigate } from "#client/components/workspace/WorkspaceHeader.tsx"
import { projectPath } from "#client/lib/paneTree/index.ts"
import { fileNameOfPath } from "#client/lib/pathUtils.ts"
import { projectsCrumb } from "#client/app/PageHeader.tsx"
import { WorkspacePageFrame } from "#client/app/WorkspacePageFrame.tsx"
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

  const go = useCallback<WorkspaceNavigate>(
    (path) => {
      navigate(path)
    },
    [navigate],
  )
  const crumbs = useMemo<readonly WorkspaceCrumb[]>(
    () => [
      projectsCrumb(go),
      { label: projectName, onSelect: () => go(projectPath(projectId)) },
      { label: "Boards" },
    ],
    [go, projectId, projectName],
  )

  return (
    <WorkspacePageFrame crumbs={crumbs}>
      <BoardsPage
        ownerKind="project"
        ownerId={projectId}
        ownerName={projectName}
        socket={state.socket}
        onOpenBoard={handleOpenBoard}
      />
    </WorkspacePageFrame>
  )
}
