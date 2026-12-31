import { useOutletContext } from "react-router-dom"
import { LocalDev } from "#client/components/LocalDev.tsx"
import { useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import type { KannaState } from "#client/app/useKannaState.ts"

export function LocalProjectsPage() {
  const state = useOutletContext<KannaState>()
  const addProjectModalOpen = useKannaStateStore((store) => store.addProjectModalOpen)
  const setAddProjectModalOpen = useKannaStateStore((store) => store.setAddProjectModalOpen)

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 relative">
      <LocalDev
        connectionStatus={state.connectionStatus}
        ready={state.localProjectsReady}
        snapshot={state.localProjects}
        startingLocalPath={state.startingLocalPath}
        commandError={state.commandError}
        newProjectOpen={addProjectModalOpen}
        onNewProjectOpenChange={setAddProjectModalOpen}
        onOpenProject={state.handleOpenLocalProject}
        onCreateProject={state.handleCreateProject}
      />
    </div>
  )
}
