import { create } from "zustand"
import type { SessionFilter } from "../lib/sessionIndex"

export const SESSION_PAGE_SIZE = 150

export interface ScopeView {
  readonly filter: SessionFilter
  readonly visibleLimit: number
  readonly draft: string
  readonly projectId: string | null
}

interface SessionScopeState {
  views: Readonly<Record<string, ScopeView>>
  startRequested: boolean
  reset: () => void
}

export const useSessionScopeStore = create<SessionScopeState>()((set) => ({
  views: {},
  startRequested: false,
  reset: () => set({ views: {}, startRequested: false }),
}))
