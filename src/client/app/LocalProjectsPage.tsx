import { useOutletContext } from "react-router-dom"
import { LocalDev } from "#client/components/LocalDev.tsx"
import type { KannaState } from "#client/app/useKannaState.ts"

export function LocalProjectsPage() {
  const state = useOutletContext<KannaState>()

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 relative">
      <LocalDev
        connectionStatus={state.connectionStatus}
        ready={state.localProjectsReady}
        snapshot={state.localProjects}
        startingLocalPath={state.startingLocalPath}
        commandError={state.commandError}
        newProjectOpen={state.addProjectModalOpen}
        onNewProjectOpenChange={(open) => {
          if (open) {
            state.openAddProjectModal()
            return
          }
          state.closeAddProjectModal()
        }}
        onOpenProject={state.handleOpenLocalProject}
        onCreateProject={state.handleCreateProject}
      />
    </div>
  )
}
