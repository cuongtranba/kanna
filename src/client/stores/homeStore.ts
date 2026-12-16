import { create } from "zustand"
import type { SessionFilter } from "../lib/sessionIndex"

interface HomeState {
  filter: SessionFilter
  projectId: string | null
  setFilter: (filter: SessionFilter) => void
  chooseProject: (projectId: string | null) => void
  reset: () => void
}

export const useHomeStore = create<HomeState>()((set) => ({
  filter: "all",
  projectId: null,
  setFilter: () => undefined,
  chooseProject: () => undefined,
  reset: () => set({ filter: "all", projectId: null }),
}))
