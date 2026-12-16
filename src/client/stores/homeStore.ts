import { create } from "zustand"
import type { SessionFilter } from "../lib/sessionIndex"

export const HOME_PAGE_SIZE = 150

interface HomeState {
  filter: SessionFilter
  projectId: string | null
  visibleLimit: number
  startRequested: boolean
  setFilter: (filter: SessionFilter) => void
  chooseProject: (projectId: string | null) => void
  showMore: () => void
  requestStart: () => void
  reset: () => void
}

const INITIAL = { filter: "all", projectId: null, visibleLimit: HOME_PAGE_SIZE, startRequested: false } as const

export const useHomeStore = create<HomeState>()((set) => ({
  ...INITIAL,
  setFilter: (filter) => set({ filter, visibleLimit: HOME_PAGE_SIZE }),
  chooseProject: (projectId) => set({ projectId, startRequested: false }),
  showMore: () => set((state) => ({ visibleLimit: state.visibleLimit + HOME_PAGE_SIZE })),
  requestStart: () => set({ startRequested: true }),
  reset: () => set({ ...INITIAL }),
}))
