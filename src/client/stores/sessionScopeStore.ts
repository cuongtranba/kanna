import { create } from "zustand"
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware"
import { sessionStorageAdapter } from "#client/adapters/storage.adapter.ts"
import { asJsonValue } from "#client/lib/asJsonValue.ts"
import { omitKey } from "#client/lib/recordOps.ts"
import { SESSION_FILTERS, SESSION_ORDERS, type SessionFilter, type SessionOrder } from "#client/lib/sessionIndex.ts"
import { isJsonObject, nonEmptyStringField, numberField, stringField, type JsonObject, type JsonValue } from "#shared/json.ts"
import type { StoragePort } from "#client/ports/storagePort.ts"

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

export interface SentStart {
  readonly sendId: string
  readonly projectId: string
  readonly text: string | null
  readonly revision: number
  readonly newestChatAt: number | null
}

export type UnconfirmedChoice = "keep" | "discard"

export interface StartedSession {
  readonly chatId: string
  readonly projectId: string
}

export interface AutoStart {
  readonly text: string
  readonly otherProjectIds: readonly string[]
}

export interface StartDraft {
  readonly text: string
  readonly revision: number
  readonly error: string | null
  readonly started: StartedSession | null
  readonly pending: SentStart | null
  readonly unconfirmed: SentStart | null
  readonly offeredProjectIds: readonly string[]
}

export type StartOutcome =
  | { readonly kind: "opened" }
  | { readonly kind: "started"; readonly chatId: string }
  | { readonly kind: "failed"; readonly message: string }
  | { readonly kind: "unavailable" }
  | { readonly kind: "unknown" }

export const DEFAULT_SCOPE_VIEW: ScopeView = { filter: "all", visibleLimit: SESSION_PAGE_SIZE, projectId: null, order: "newest", density: "comfortable" }
const NO_PROJECTS_OFFERED: readonly string[] = []
export const EMPTY_START_DRAFT: StartDraft = { text: "", revision: 0, error: null, started: null, pending: null, unconfirmed: null, offeredProjectIds: NO_PROJECTS_OFFERED }

interface SessionScopeState {
  views: Readonly<Record<string, ScopeView>>
  drafts: Readonly<Record<string, StartDraft>>
  autoStarts: Readonly<Record<string, AutoStart>>
  startRequested: boolean
  composerFocusOwner: string | null
  draftsUnsaved: boolean
  setFilter: (scope: string, filter: SessionFilter) => void
  setOrder: (scope: string, order: SessionOrder) => void
  setDensity: (scope: string, density: SessionDensity) => void
  requestComposerFocus: (owner: string) => void
  settleComposerFocus: (owner: string) => void
  showMore: (scope: string) => void
  editDraft: (owner: string, text: string) => void
  chooseProject: (scope: string, projectId: string | null) => void
  markSent: (owner: string, sent: Omit<SentStart, "text">) => boolean
  settleStart: (owner: string, sendId: string, outcome: StartOutcome) => void
  resolveUnconfirmed: (owner: string, sendId: string, choice: UnconfirmedChoice) => void
  forgetStarted: (owner: string) => void
  offerProjects: (revision: number, projectIds: readonly string[], error: string | null) => void
  noteAutoStart: (chatId: string, start: AutoStart) => void
  takeBackAutoStart: (chatId: string) => void
  requestStart: () => void
  reset: () => void
}

function draftOf(drafts: Readonly<Record<string, StartDraft>>, owner: string): StartDraft {
  return drafts[owner] ?? EMPTY_START_DRAFT
}

function settled(draft: StartDraft, sendId: string, outcome: StartOutcome): StartDraft {
  const sent = draft.pending
  if (sent === null || sent.sendId !== sendId) return draft
  if (outcome.kind === "unknown") return { ...draft, error: null, pending: null, unconfirmed: sent }
  if (outcome.kind === "failed") return { ...draft, error: outcome.message, pending: null }
  if (outcome.kind === "unavailable") return { ...draft, error: null, pending: null }
  const text = draft.revision === sent.revision ? "" : draft.text
  const started = outcome.kind === "started" ? { chatId: outcome.chatId, projectId: sent.projectId } : null
  return { ...draft, text, error: null, started, pending: null, offeredProjectIds: NO_PROJECTS_OFFERED }
}

function resolved(draft: StartDraft, sendId: string, choice: UnconfirmedChoice): StartDraft {
  const sent = draft.unconfirmed
  if (sent === null || sent.sendId !== sendId) return draft
  const untouched = draft.revision === sent.revision
  if (choice === "discard") return untouched ? { ...draft, text: "", revision: draft.revision + 1, error: null, unconfirmed: null } : { ...draft, unconfirmed: null }
  if (sent.text === null) return draft
  return draft.text.trim().length === 0 ? { ...draft, text: sent.text, revision: draft.revision + 1, error: null, unconfirmed: null } : { ...draft, unconfirmed: null }
}

function holdsWork(draft: StartDraft): boolean {
  return draft.text.length > 0 || draft.pending !== null || draft.unconfirmed !== null
}

function restorableDrafts(drafts: Readonly<Record<string, StartDraft>>): Record<string, StartDraft> {
  return Object.fromEntries(
    Object.entries(drafts)
      .filter(([, draft]) => holdsWork(draft))
      .map(([owner, draft]) => [owner, { ...draft, error: null, started: null, pending: null, unconfirmed: draft.unconfirmed ?? draft.pending, offeredProjectIds: NO_PROJECTS_OFFERED }]),
  )
}

function storedSend(raw: JsonValue | undefined, owner: string, draftText: string, draftRevision: number): SentStart | null {
  if (raw === undefined || !isJsonObject(raw)) return null
  const revision = numberField(raw, "revision")
  if (revision === undefined) return null
  const newestChatAt = numberField(raw, "newestChatAt") ?? null
  const text = stringField(raw, "text") ?? (revision === draftRevision ? draftText : null)
  const sendId = nonEmptyStringField(raw, "sendId") ?? `stored:${owner}:${revision}`
  const projectId = nonEmptyStringField(raw, "projectId") ?? owner
  return { sendId, projectId, text, revision, newestChatAt }
}

function storedDraft(raw: JsonValue, owner: string): StartDraft | null {
  if (!isJsonObject(raw)) return null
  const text = stringField(raw, "text")
  const revision = numberField(raw, "revision")
  if (text === undefined || revision === undefined) return null
  const unconfirmed = storedSend(raw.unconfirmed, owner, text, revision) ?? storedSend(raw.pending, owner, text, revision)
  return { ...EMPTY_START_DRAFT, text, revision, unconfirmed }
}

function storedView(raw: JsonValue): ScopeView | null {
  if (!isJsonObject(raw)) return null
  const filter = SESSION_FILTERS.find((candidate) => candidate === raw.filter) ?? DEFAULT_SCOPE_VIEW.filter
  const order = SESSION_ORDERS.find((candidate) => candidate === raw.order) ?? DEFAULT_SCOPE_VIEW.order
  const density = SESSION_DENSITIES.find((candidate) => candidate === raw.density) ?? DEFAULT_SCOPE_VIEW.density
  const projectId = nonEmptyStringField(raw, "projectId")
  const visibleLimit = numberField(raw, "visibleLimit") ?? DEFAULT_SCOPE_VIEW.visibleLimit
  return { filter, order, density, projectId, visibleLimit }
}

function storedEntries<T>(raw: JsonValue | undefined, read: (value: JsonValue, key: string) => T | null): Record<string, T> {
  if (raw === undefined || !isJsonObject(raw)) return {}
  return Object.fromEntries(Object.entries(raw).flatMap(([key, value]) => {
    const entry = read(value, key)
    return entry === null ? [] : [[key, entry]]
  }))
}

interface StoredScopes {
  views: Record<string, ScopeView>
  drafts: Record<string, StartDraft>
}

function storedScopes(persisted: JsonValue): StoredScopes {
  const source: JsonObject = isJsonObject(persisted) ? persisted : {}
  return { views: storedEntries(source.views, storedView), drafts: storedEntries(source.drafts, storedDraft) }
}

function tolerantStorage(storage: StoragePort, reportWrite: (saved: boolean) => void): StateStorage {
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
        reportWrite(true)
      } catch {
        reportWrite(false)
      }
    },
    removeItem: (key) => {
      try {
        storage.removeItem(key)
      } catch {}
    },
  }
}

export const createSessionScopeStore = (storage: StoragePort = sessionStorageAdapter) => {
  let reportWrite: (saved: boolean) => void = () => {}
  return create<SessionScopeState>()(persist((set, get) => {
  reportWrite = (saved) => {
    if (get().draftsUnsaved === !saved) return
    set({ draftsUnsaved: !saved })
  }
  const update = (scope: string, patch: (view: ScopeView) => Partial<ScopeView>) =>
    set((state) => {
      const current = state.views[scope] ?? DEFAULT_SCOPE_VIEW
      return { views: { ...state.views, [scope]: { ...current, ...patch(current) } } }
    })
  return {
    views: {},
    drafts: {},
    autoStarts: {},
    startRequested: false,
    composerFocusOwner: null,
    draftsUnsaved: false,
    setFilter: (scope, filter) => update(scope, () => ({ filter, visibleLimit: SESSION_PAGE_SIZE })),
    setOrder: (scope, order) => update(scope, () => ({ order })),
    setDensity: (scope, density) => update(scope, () => ({ density })),
    requestComposerFocus: (owner) => set({ composerFocusOwner: owner }),
    settleComposerFocus: (owner) => set((state) => (state.composerFocusOwner === owner ? { composerFocusOwner: null } : state)),
    showMore: (scope) => update(scope, (view) => ({ visibleLimit: view.visibleLimit + SESSION_PAGE_SIZE })),
    editDraft: (owner, text) =>
      set((state) => {
        const current = draftOf(state.drafts, owner)
        return { drafts: { ...state.drafts, [owner]: { ...current, text, revision: current.revision + 1, error: null, started: null, offeredProjectIds: NO_PROJECTS_OFFERED } } }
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
          [projectId]: { ...target, text: loose.text, revision: target.revision + 1, error: null, started: null },
          [UNASSIGNED_OWNER]: { ...loose, text: "", revision: loose.revision + 1, error: null, offeredProjectIds: NO_PROJECTS_OFFERED },
        }
        return { views, drafts, startRequested: false }
      }),
    markSent: (owner, sent) => {
      const current = draftOf(get().drafts, owner)
      if (current.revision !== sent.revision || current.pending !== null || current.unconfirmed !== null) return false
      set((state) => ({ drafts: { ...state.drafts, [owner]: { ...current, error: null, pending: { ...sent, text: current.text } } } }))
      return true
    },
    settleStart: (owner, sendId, outcome) =>
      set((state) => ({ drafts: { ...state.drafts, [owner]: settled(draftOf(state.drafts, owner), sendId, outcome) } })),
    resolveUnconfirmed: (owner, sendId, choice) =>
      set((state) => ({ drafts: { ...state.drafts, [owner]: resolved(draftOf(state.drafts, owner), sendId, choice) } })),
    forgetStarted: (owner) =>
      set((state) => ({ drafts: { ...state.drafts, [owner]: { ...draftOf(state.drafts, owner), started: null } } })),
    offerProjects: (revision, offeredProjectIds, error) =>
      set((state) => {
        const loose = draftOf(state.drafts, UNASSIGNED_OWNER)
        if (loose.revision !== revision) return state
        return { drafts: { ...state.drafts, [UNASSIGNED_OWNER]: { ...loose, offeredProjectIds, error } } }
      }),
    noteAutoStart: (chatId, start) => set((state) => ({ autoStarts: { ...state.autoStarts, [chatId]: start } })),
    takeBackAutoStart: (chatId) =>
      set((state) => {
        const start = state.autoStarts[chatId]
        if (start === undefined) return state
        const loose = draftOf(state.drafts, UNASSIGNED_OWNER)
        const text = loose.text.trim().length === 0 ? start.text : `${start.text}\n\n${loose.text}`
        const home = state.views[HOME_SCOPE] ?? DEFAULT_SCOPE_VIEW
        return {
          autoStarts: omitKey(state.autoStarts, chatId),
          views: { ...state.views, [HOME_SCOPE]: { ...home, projectId: null } },
          drafts: { ...state.drafts, [UNASSIGNED_OWNER]: { ...loose, text, revision: loose.revision + 1, error: null, started: null, offeredProjectIds: start.otherProjectIds } },
        }
      }),
    requestStart: () => set({ startRequested: true }),
    reset: () => set({ views: {}, drafts: {}, autoStarts: {}, startRequested: false, composerFocusOwner: null }),
  }
}, {
  name: "session-scopes",
  version: 2,
  migrate: (persisted) => storedScopes(asJsonValue(persisted)),
  merge: (persisted, current) => ({ ...current, ...storedScopes(asJsonValue(persisted)) }),
  storage: createJSONStorage(() => tolerantStorage(storage, (saved) => reportWrite(saved))),
  partialize: (state) => ({ views: state.views, drafts: restorableDrafts(state.drafts) }),
}))
}

export const useSessionScopeStore = createSessionScopeStore()
