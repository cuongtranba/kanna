import { createScopedStore } from "#client/lib/createScopedStore.tsx"

interface WorkflowsPageViewState {
  selectedAgentId: string | null

  setSelectedAgentId: (agentId: string | null) => void
}

export const WorkflowsPageViewStore = createScopedStore<void, WorkflowsPageViewState>(
  "WorkflowsPageView",
  () => (set) => ({
    selectedAgentId: null,

    setSelectedAgentId: (agentId) => set({ selectedAgentId: agentId }),
  }),
)
