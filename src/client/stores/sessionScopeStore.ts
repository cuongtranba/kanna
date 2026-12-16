import { create } from "zustand"
import type { SessionFilter } from "../lib/sessionIndex"

export const SESSION_PAGE_SIZE = 150
export const HOME_SCOPE = "home"

export function projectScope(projectId: string): string {
  return `project:${projectId}`
}

export function stackScope(stackId: string): string {
  return `stack:${stackId}`
}

export interface ScopeView {
  readonly filter: SessionFilter
  readonly visibleLimit: number
  readonly draft: string
  readonly projectId: string | null
  readonly startError: string | null
}

export const DEFAULT_SCOPE_VIEW: ScopeView = { filter: "all", visibleLimit: SESSION_PAGE_SIZE, draft: "", projectId: null, startError: null }

interface SessionScopeState {
  views: Readonly<Record<string, ScopeView>>
  startRequested: boolean
  setFilter: (scope: string, filter: SessionFilter) => void
  showMore: (scope: string) => void
  setDraft: (scope: string, draft: string) => void
  chooseProject: (scope: string, projectId: string | null) => void
  failStart: (scope: string, message: string) => void
  requestStart: () => void
  reset: () => void
}

export const useSessionScopeStore = create<SessionScopeState>()((set) => {
  const update = (scope: string, patch: (view: ScopeView) => Partial<ScopeView>) =>
    set((state) => {
      const current = state.views[scope] ?? DEFAULT_SCOPE_VIEW
      return { views: { ...state.views, [scope]: { ...current, ...patch(current) } } }
    })
  return {
    views: {},
    startRequested: false,
    setFilter: (scope, filter) => update(scope, () => ({ filter, visibleLimit: SESSION_PAGE_SIZE })),
    showMore: (scope) => update(scope, (view) => ({ visibleLimit: view.visibleLimit + SESSION_PAGE_SIZE })),
    setDraft: (scope, draft) => update(scope, () => ({ draft, startError: null })),
    chooseProject: (scope, projectId) => {
      update(scope, () => ({ projectId }))
      set({ startRequested: false })
    },
    failStart: (scope, message) => update(scope, () => ({ startError: message })),
    requestStart: () => set({ startRequested: true }),
    reset: () => set({ views: {}, startRequested: false }),
  }
})
