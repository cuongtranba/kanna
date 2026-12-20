import { create } from "zustand"

interface ProjectsDirectoryState {
  query: string
  stacksFocusPending: boolean
  setQuery: (query: string) => void
  revealStacks: () => void
  stacksFocused: () => void
}

export const useProjectsDirectoryStore = create<ProjectsDirectoryState>()((set) => ({
  query: "",
  stacksFocusPending: false,
  setQuery: (query) => set({ query }),
  revealStacks: () => set({ query: "", stacksFocusPending: true }),
  stacksFocused: () => set({ stacksFocusPending: false }),
}))
