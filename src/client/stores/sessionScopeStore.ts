import { create } from "zustand"
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware"
import { sessionStorageAdapter } from "../adapters/storage.adapter"
import type { SessionFilter, SessionOrder } from "../lib/sessionIndex"
import type { StoragePort } from "../ports/storagePort"

export const SESSION_PAGE_SIZE = 150
export const HOME_SCOPE = "home"
export const UNASSIGNED_OWNER = ""

export function projectScope(projectId: string): string {
  return `project:${projectId}`
}

export function stackScope(stackId: string): string {
  return `stack:${stackId}`
}

export const SESSION_DENSITIES = ["comfortable", "compact"] as const
export type SessionDensity = (typeof SESSION_DENSITIES)[number]

export interface ScopeView {
  readonly filter: SessionFilter
  readonly visibleLimit: number
  readonly projectId: string | null
  readonly order: SessionOrder
  readonly density: SessionDensity
}

export interface StartDraft {
  readonly text: string
  readonly revision: number
  readonly error: string | null
  readonly startedChatId: string | null
  readonly sentRevision: number | null
}

export type StartOutcome =
  | { readonly kind: "opened" }
  | { readonly kind: "started"; readonly chatId: string }
  | { readonly kind: "failed"; readonly message: string }
  | { readonly kind: "unavailable" }

export const DEFAULT_SCOPE_VIEW: ScopeView = { filter: "all", visibleLimit: SESSION_PAGE_SIZE, projectId: null, order: "newest", density: "comfortable" }
export const EMPTY_START_DRAFT: StartDraft = { text: "", revision: 0, error: null, startedChatId: null, sentRevision: null }

interface SessionScopeState {
  views: Readonly<Record<string, ScopeView>>
  drafts: Readonly<Record<string, StartDraft>>
  startRequested: boolean
  composerFocusOwner: string | null
  setFilter: (scope: string, filter: SessionFilter) => void
  setOrder: (scope: string, order: SessionOrder) => void
  setDensity: (scope: string, density: SessionDensity) => void
  requestComposerFocus: (owner: string) => void
  settleComposerFocus: (owner: string) => void
  showMore: (scope: string) => void
  editDraft: (owner: string, text: string) => void
  chooseProject: (scope: string, projectId: string | null) => void
  markSent: (owner: string, revision: number) => void
  settleStart: (owner: string, revision: number, outcome: StartOutcome) => void
  forgetStarted: (owner: string) => void
  requestStart: () => void
  reset: () => void
}

function draftOf(drafts: Readonly<Record<string, StartDraft>>, owner: string): StartDraft {
  return drafts[owner] ?? EMPTY_START_DRAFT
}

function settled(draft: StartDraft, revision: number, outcome: StartOutcome): StartDraft {
  if (outcome.kind === "failed") return { ...draft, error: outcome.message, sentRevision: null }
  if (outcome.kind === "unavailable") return { ...draft, error: null, sentRevision: null }
  const text = draft.revision === revision ? "" : draft.text
  return { ...draft, text, error: null, startedChatId: outcome.kind === "started" ? outcome.chatId : null, sentRevision: null }
}

function restorableDrafts(drafts: Readonly<Record<string, StartDraft>>): Record<string, StartDraft> {
  return Object.fromEntries(
    Object.entries(drafts)
      .filter(([, draft]) => draft.text.length > 0 && draft.sentRevision !== draft.revision)
      .map(([owner, draft]) => [owner, { ...draft, error: null, startedChatId: null, sentRevision: null }]),
  )
}

function tolerantStorage(storage: StoragePort): StateStorage {
  return {
    getItem: (key) => {
      try {
        return storage.getItem(key)
      } catch {
        return null
      }
    },
    setItem: (key, value) => {
      try {
        storage.setItem(key, value)
      } catch {}
    },
    removeItem: (key) => {
      try {
        storage.removeItem(key)
      } catch {}
    },
  }
}

export const createSessionScopeStore = (storage: StoragePort = sessionStorageAdapter) => create<SessionScopeState>()(persist((set) => {
  const update = (scope: string, patch: (view: ScopeView) => Partial<ScopeView>) =>
    set((state) => {
      const current = state.views[scope] ?? DEFAULT_SCOPE_VIEW
      return { views: { ...state.views, [scope]: { ...current, ...patch(current) } } }
    })
  return {
    views: {},
    drafts: {},
    startRequested: false,
    composerFocusOwner: null,
    setFilter: (scope, filter) => update(scope, () => ({ filter, visibleLimit: SESSION_PAGE_SIZE })),
    setOrder: (scope, order) => update(scope, () => ({ order })),
    setDensity: (scope, density) => update(scope, () => ({ density })),
    requestComposerFocus: (owner) => set({ composerFocusOwner: owner }),
    settleComposerFocus: (owner) => set((state) => (state.composerFocusOwner === owner ? { composerFocusOwner: null } : state)),
    showMore: (scope) => update(scope, (view) => ({ visibleLimit: view.visibleLimit + SESSION_PAGE_SIZE })),
    editDraft: (owner, text) =>
      set((state) => {
        const current = draftOf(state.drafts, owner)
        return { drafts: { ...state.drafts, [owner]: { text, revision: current.revision + 1, error: null, startedChatId: null, sentRevision: null } } }
      }),
    chooseProject: (scope, projectId) =>
      set((state) => {
        const view = state.views[scope] ?? DEFAULT_SCOPE_VIEW
        const views = { ...state.views, [scope]: { ...view, projectId } }
        const loose = draftOf(state.drafts, UNASSIGNED_OWNER)
        if (projectId === null || loose.text.trim().length === 0 || draftOf(state.drafts, projectId).text.trim().length > 0) {
          return { views, startRequested: false }
        }
        const target = draftOf(state.drafts, projectId)
        const drafts = {
          ...state.drafts,
          [projectId]: { text: loose.text, revision: target.revision + 1, error: null, startedChatId: null, sentRevision: null },
          [UNASSIGNED_OWNER]: { ...loose, text: "", revision: loose.revision + 1 },
        }
        return { views, drafts, startRequested: false }
      }),
    markSent: (owner, revision) =>
      set((state) => {
        const current = draftOf(state.drafts, owner)
        return current.revision === revision ? { drafts: { ...state.drafts, [owner]: { ...current, sentRevision: revision } } } : state
      }),
    settleStart: (owner, revision, outcome) =>
      set((state) => ({ drafts: { ...state.drafts, [owner]: settled(draftOf(state.drafts, owner), revision, outcome) } })),
    forgetStarted: (owner) =>
      set((state) => ({ drafts: { ...state.drafts, [owner]: { ...draftOf(state.drafts, owner), startedChatId: null } } })),
    requestStart: () => set({ startRequested: true }),
    reset: () => set({ views: {}, drafts: {}, startRequested: false, composerFocusOwner: null }),
  }
}, {
  name: "session-scopes",
  version: 1,
  storage: createJSONStorage(() => tolerantStorage(storage)),
  partialize: (state) => ({ views: state.views, drafts: restorableDrafts(state.drafts) }),
}))

export const useSessionScopeStore = createSessionScopeStore()
