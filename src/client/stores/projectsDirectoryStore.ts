import { create } from "zustand"

interface ProjectsDirectoryState {
  query: string
  setQuery: (query: string) => void
}

export const useProjectsDirectoryStore = create<ProjectsDirectoryState>()((set) => ({
  query: "",
  setQuery: (query) => set({ query }),
}))
