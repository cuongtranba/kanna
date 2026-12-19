import { create } from "zustand"
import { clampHighlight, resolveHighlight } from "../lib/quickSwitcher"

export type QuickSwitcherStep = "projects" | "sessions"
export type QuickSwitcherScope = "active" | "archived"

interface QuickSwitcherState {
  open: boolean
  step: QuickSwitcherStep
  query: string
  highlightKey: string | null
  highlightIndex: number
  highlightMoved: boolean
  projectId: string | null
  projectName: string
  scope: QuickSwitcherScope
  openSwitcher: () => void
  closeSwitcher: () => void
  toggleSwitcher: () => void
  setQuery: (query: string) => void
  setHighlight: (key: string, index: number) => void
  moveHighlight: (delta: number, keys: readonly string[]) => void
  pinHighlight: (key: string) => void
  drillIntoProject: (projectId: string, projectName: string) => void
  backToProjects: () => void
  toggleArchivedScope: () => void
  openArchived: () => void
}

const CLOSED = {
  open: false,
  step: "projects",
  query: "",
  highlightKey: null,
  highlightIndex: 0,
  highlightMoved: false,
  projectId: null,
  projectName: "",
  scope: "active",
} as const

export const useQuickSwitcherStore = create<QuickSwitcherState>()((set, get) => ({
  ...CLOSED,
  openSwitcher: () => set({ ...CLOSED, open: true }),
  closeSwitcher: () => set({ ...CLOSED }),
  toggleSwitcher: () => set(get().open ? { ...CLOSED } : { ...CLOSED, open: true }),
  setQuery: (query) => set({ query, highlightKey: null, highlightIndex: 0, highlightMoved: false }),
  setHighlight: (key, index) => set({ highlightKey: key, highlightIndex: index, highlightMoved: true }),
  moveHighlight: (delta, keys) => {
    const { highlightKey, highlightIndex } = get()
    const current = resolveHighlight(keys, highlightKey)
    const next = current === -1
      ? clampHighlight(delta > 0 ? highlightIndex : highlightIndex - 1, keys.length)
      : clampHighlight(current + delta, keys.length)
    set({ highlightKey: keys[next] ?? null, highlightIndex: next, highlightMoved: true })
  },
  pinHighlight: (key) => {
    if (get().highlightKey === null) set({ highlightKey: key, highlightIndex: 0, highlightMoved: false })
  },
  drillIntoProject: (projectId, projectName) => set({
    step: "sessions",
    projectId,
    projectName,
    query: "",
    highlightKey: null,
    highlightIndex: 0,
    highlightMoved: false,
  }),
  backToProjects: () => set({
    step: "projects",
    projectId: null,
    projectName: "",
    query: "",
    highlightKey: null,
    highlightIndex: 0,
    highlightMoved: false,
  }),
  openArchived: () => set({ ...CLOSED, open: true, scope: "archived" }),
  toggleArchivedScope: () => set({
    step: "projects",
    projectId: null,
    projectName: "",
    highlightKey: null,
    highlightIndex: 0,
    highlightMoved: false,
    scope: get().scope === "archived" ? "active" : "archived",
  }),
}))
