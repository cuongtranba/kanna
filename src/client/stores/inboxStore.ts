import { create } from "zustand"
import type { InboxActivityItem, InboxDraft, InboxFilter, InboxSnapshot, InboxThread } from "#shared/inbox/types.ts"
import { EMPTY_FILTER, type InboxQuickFilter, type InboxTabId } from "#client/lib/inboxFilter.ts"
import { omitKeyOrEmpty } from "#client/lib/recordOps.ts"

const EMPTY_THREADS: readonly InboxThread[] = []
const EMPTY_ITEMS: readonly InboxActivityItem[] = []
const EMPTY_DRAFTS: Readonly<Record<string, ReplyDraftState>> = {}
const NO_RAW_OPEN: Readonly<Record<string, true>> = {}
const NO_RETRY_CONFIRMS: Readonly<Record<string, true>> = {}
const NO_CHECKED: Readonly<Record<string, true>> = {}
const NO_RETRY_NOTES: Readonly<Record<string, string>> = {}
const NO_RETRY_ERRORS: Readonly<Record<string, string>> = {}

export type SnoozeMenuId = "detail" | "bulk"

export interface ReplyDraftState {
  text?: string
  dismissedDraftId?: string
}

interface InboxPage {
  threads: readonly InboxThread[]
  items: readonly InboxActivityItem[]
}

interface InboxState {
  threads: readonly InboxThread[]
  items: readonly InboxActivityItem[]
  unreadCount: number
  total: number
  snapshotAt: number
  tab: InboxTabId
  filter: InboxFilter
  quickFilter: InboxQuickFilter
  searchQuery: string
  shortcutsOpen: boolean
  selectedThreadId: string | null
  checked: Readonly<Record<string, true>>
  keepUnreadId: string | null
  snoozeMenu: SnoozeMenuId | null
  snoozeOpenedAt: number
  snoozeCustom: string
  replyDrafts: Readonly<Record<string, ReplyDraftState>>
  olderExhausted: boolean
  rawOpen: Readonly<Record<string, true>>
  retryConfirming: Readonly<Record<string, true>>
  retryNotes: Readonly<Record<string, string>>
  retryErrors: Readonly<Record<string, string>>
  composerFocus: (() => void) | null
  searchFocus: (() => void) | null
  applySnapshot(snapshot: InboxSnapshot): void
  appendPage(page: InboxPage): void
  setTab(tab: InboxTabId): void
  setQuickFilter(quick: InboxQuickFilter): void
  setSearchQuery(query: string): void
  clearSearch(): void
  setShortcutsOpen(open: boolean): void
  setFilter(filter: InboxFilter): void
  toggleAttentionOnly(): void
  toggleSentByAgent(): void
  toggleSourceKind(kind: NonNullable<InboxFilter["sourceKind"]>): void
  setProjectFilter(projectId: string | null): void
  setChatFilter(chatId: string | null): void
  select(threadId: string | null): void
  holdUnread(threadId: string): void
  setSnoozeMenu(menu: SnoozeMenuId | null): void
  setSnoozeCustom(value: string): void
  toggleChecked(threadId: string): void
  pruneChecked(visibleThreadIds: ReadonlySet<string>): void
  clearChecked(): boolean
  setReplyDraft(threadId: string, text: string): void
  loadDraftVersion(threadId: string, draft: InboxDraft): void
  settleReplyDraft(threadId: string, latestDraftId: string | undefined): void
  toggleRaw(messageId: string): void
  askRetryConfirm(outboundId: string): void
  dismissRetryConfirm(outboundId: string): void
  setRetryNote(itemId: string, note: string): void
  clearRetryNote(itemId: string): void
  settleRetry(outboundId: string, error: string | null): void
  registerComposerFocus(focus: () => void): () => void
  focusComposer(): boolean
  registerSearchFocus(focus: () => void): () => void
  focusSearch(): boolean
}

function nonEmpty<T>(list: readonly T[], empty: readonly T[]): readonly T[] {
  return list.length > 0 ? list : empty
}

function olderThan<T extends { id: string }>(
  existing: readonly T[],
  fresh: readonly T[],
  tsOf: (entry: T) => number,
): T[] {
  if (fresh.length === 0) return []
  const freshIds = new Set(fresh.map((entry) => entry.id))
  const oldestFresh = Math.min(...fresh.map(tsOf))
  return existing.filter((entry) => !freshIds.has(entry.id) && tsOf(entry) < oldestFresh)
}

function mergeById<T extends { id: string }>(existing: readonly T[], page: readonly T[]): readonly T[] {
  if (page.length === 0) return existing
  const pageIds = new Set(page.map((entry) => entry.id))
  return [...existing.filter((entry) => !pageIds.has(entry.id)), ...page]
}

function refined(state: InboxState, change: Partial<InboxFilter>): Pick<InboxState, "filter" | "olderExhausted"> {
  return { filter: { ...state.filter, ...change }, olderExhausted: false }
}

export function displayedReplyDraft(stored: ReplyDraftState | undefined, drafts: readonly InboxDraft[]): string {
  if (stored?.text !== undefined) return stored.text
  const latest = drafts.at(-1)
  return latest !== undefined && latest.id !== stored?.dismissedDraftId ? latest.text : ""
}

const threadTs = (thread: InboxThread) => thread.lastMessageAt
const itemTs = (item: InboxActivityItem) => item.ts

export const useInboxStore = create<InboxState>()((set, get) => ({
  threads: EMPTY_THREADS,
  items: EMPTY_ITEMS,
  unreadCount: 0,
  total: 0,
  snapshotAt: 0,
  tab: "inbox",
  filter: EMPTY_FILTER,
  quickFilter: "all",
  searchQuery: "",
  shortcutsOpen: false,
  selectedThreadId: null,
  checked: NO_CHECKED,
  keepUnreadId: null,
  snoozeMenu: null,
  snoozeOpenedAt: 0,
  snoozeCustom: "",
  replyDrafts: EMPTY_DRAFTS,
  olderExhausted: false,
  rawOpen: NO_RAW_OPEN,
  retryConfirming: NO_RETRY_CONFIRMS,
  retryNotes: NO_RETRY_NOTES,
  retryErrors: NO_RETRY_ERRORS,
  composerFocus: null,
  searchFocus: null,
  applySnapshot: (snapshot) =>
    set((state) => ({
      threads: nonEmpty([...snapshot.threads, ...olderThan(state.threads, snapshot.threads, threadTs)], EMPTY_THREADS),
      items: nonEmpty([...snapshot.items, ...olderThan(state.items, snapshot.items, itemTs)], EMPTY_ITEMS),
      unreadCount: snapshot.unreadCount,
      total: snapshot.total,
      snapshotAt: Date.now(),
    })),
  appendPage: (page) =>
    set((state) => ({
      threads: nonEmpty(mergeById(state.threads, page.threads), EMPTY_THREADS),
      items: nonEmpty(mergeById(state.items, page.items), EMPTY_ITEMS),
      olderExhausted: page.threads.length === 0 && page.items.length === 0,
    })),
  setTab: (tab) => set({ tab }),
  setQuickFilter: (quickFilter) => set({ quickFilter }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  clearSearch: () => set({ searchQuery: "" }),
  setShortcutsOpen: (shortcutsOpen) => set({ shortcutsOpen }),
  setFilter: (filter) => set({ filter, olderExhausted: false }),
  toggleAttentionOnly: () =>
    set((state) => refined(state, { attentionOnly: state.filter.attentionOnly === true ? undefined : true })),
  toggleSentByAgent: () =>
    set((state) => refined(state, { sentByAgent: state.filter.sentByAgent === true ? undefined : true })),
  toggleSourceKind: (kind) =>
    set((state) => refined(state, { sourceKind: state.filter.sourceKind === kind ? undefined : kind })),
  setProjectFilter: (projectId) => set((state) => refined(state, { projectId: projectId ?? undefined })),
  setChatFilter: (chatId) => set((state) => refined(state, { chatId: chatId ?? undefined })),
  select: (selectedThreadId) =>
    set((state) => (state.selectedThreadId === selectedThreadId ? state : { selectedThreadId, keepUnreadId: null })),
  holdUnread: (keepUnreadId) => set({ keepUnreadId }),
  setSnoozeMenu: (snoozeMenu) => set({ snoozeMenu, snoozeOpenedAt: snoozeMenu === null ? 0 : Date.now() }),
  setSnoozeCustom: (snoozeCustom) => set({ snoozeCustom }),
  toggleChecked: (threadId) =>
    set((state) => {
      if (state.checked[threadId]) return { checked: omitKeyOrEmpty(state.checked, threadId, NO_CHECKED) }
      return { checked: { ...state.checked, [threadId]: true } }
    }),
  pruneChecked: (visibleThreadIds) =>
    set((state) => {
      const ids = Object.keys(state.checked)
      const kept = ids.filter((id) => visibleThreadIds.has(id))
      if (kept.length === ids.length) return state
      return { checked: kept.length === 0 ? NO_CHECKED : Object.fromEntries(kept.map((id) => [id, true as const])) }
    }),
  clearChecked: () => {
    const hadChecked = Object.keys(get().checked).length > 0
    if (hadChecked) set({ checked: NO_CHECKED })
    return hadChecked
  },
  setReplyDraft: (threadId, text) =>
    set((state) => ({ replyDrafts: { ...state.replyDrafts, [threadId]: { ...state.replyDrafts[threadId], text } } })),
  loadDraftVersion: (threadId, draft) =>
    set((state) => ({
      replyDrafts: { ...state.replyDrafts, [threadId]: { ...state.replyDrafts[threadId], text: draft.text } },
    })),
  settleReplyDraft: (threadId, latestDraftId) =>
    set((state) => ({
      replyDrafts: {
        ...state.replyDrafts,
        [threadId]: latestDraftId === undefined ? {} : { dismissedDraftId: latestDraftId },
      },
    })),
  toggleRaw: (messageId) =>
    set((state) => {
      if (state.rawOpen[messageId]) {
        return { rawOpen: omitKeyOrEmpty(state.rawOpen, messageId, NO_RAW_OPEN) }
      }
      return { rawOpen: { ...state.rawOpen, [messageId]: true } }
    }),
  askRetryConfirm: (outboundId) =>
    set((state) => ({ retryConfirming: { ...state.retryConfirming, [outboundId]: true } })),
  dismissRetryConfirm: (outboundId) =>
    set((state) => ({ retryConfirming: omitKeyOrEmpty(state.retryConfirming, outboundId, NO_RETRY_CONFIRMS) })),
  setRetryNote: (itemId, note) => set((state) => ({ retryNotes: { ...state.retryNotes, [itemId]: note } })),
  clearRetryNote: (itemId) => set((state) => ({ retryNotes: omitKeyOrEmpty(state.retryNotes, itemId, NO_RETRY_NOTES) })),
  settleRetry: (outboundId, error) =>
    set((state) =>
      error === null
        ? { retryErrors: omitKeyOrEmpty(state.retryErrors, outboundId, NO_RETRY_ERRORS) }
        : { retryErrors: { ...state.retryErrors, [outboundId]: error } },
    ),
  registerComposerFocus: (focus) => {
    set({ composerFocus: focus })
    return () => set((state) => (state.composerFocus === focus ? { composerFocus: null } : state))
  },
  focusComposer: () => {
    const { composerFocus } = get()
    composerFocus?.()
    return composerFocus !== null
  },
  registerSearchFocus: (focus) => {
    set({ searchFocus: focus })
    return () => set((state) => (state.searchFocus === focus ? { searchFocus: null } : state))
  },
  focusSearch: () => {
    const { searchFocus } = get()
    searchFocus?.()
    return searchFocus !== null
  },
}))

export const selectInboxUnreadCount = (state: InboxState) => state.unreadCount
export const selectInboxThreads = (state: InboxState) => state.threads
export const selectInboxItems = (state: InboxState) => state.items
export const selectInboxTotal = (state: InboxState) => state.total
export const selectSnapshotAt = (state: InboxState) => state.snapshotAt
export const selectInboxTab = (state: InboxState) => state.tab
export const selectInboxFilter = (state: InboxState) => state.filter
export const selectQuickFilter = (state: InboxState) => state.quickFilter
export const selectSearchQuery = (state: InboxState) => state.searchQuery
export const selectShortcutsOpen = (state: InboxState) => state.shortcutsOpen
export const selectSelectedThreadId = (state: InboxState) => state.selectedThreadId
export const selectCheckedThreads = (state: InboxState) => state.checked
export const selectKeepUnreadId = (state: InboxState) => state.keepUnreadId
export const selectSnoozeMenu = (state: InboxState) => state.snoozeMenu
export const selectSnoozeOpenedAt = (state: InboxState) => state.snoozeOpenedAt
export const selectSnoozeCustom = (state: InboxState) => state.snoozeCustom
export const selectOlderExhausted = (state: InboxState) => state.olderExhausted

export function selectSelectedThread(state: InboxState): InboxThread | null {
  const id = state.selectedThreadId
  if (id === null) return null
  return state.threads.find((thread) => thread.id === id) ?? null
}
