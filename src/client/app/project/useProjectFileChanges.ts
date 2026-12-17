import { useEffect, useMemo } from "react"
import { create } from "zustand"
import type { ChatDiffSnapshot } from "../../../shared/git-diff-types"
import type { SubscriptionTopic } from "../../../shared/protocol"
import type { SessionEntry } from "../../lib/sessionIndex"
import { runDetached } from "../../lib/runDetached"
import type { CommandPort } from "../../ports/commandPort"
import { gitSnapshotKey, useKannaStateStore } from "../../stores/kannaStateStore"
import { sameDiffs } from "../../../shared/equality"
import { shouldPreserveExistingProjectDiffs } from "../appRuntime"
import { LOG_PREFIX } from "../../../shared/branding"
import { onRejected } from "../../../shared/errors"
import { log } from "../../../shared/log"
import { attributedSessions, diffExcerptOf, NO_FILE_CHANGES, sessionFileChanges, type DiffExcerpt, type ExcerptSlot, type ProjectFileChanges } from "./projectFileChanges"

export interface ProjectChangesSocket extends CommandPort {
  subscribe(topic: SubscriptionTopic, onSnapshot: (snapshot: ChatDiffSnapshot | null) => void): () => void
}

export const DIFF_EXCERPT_CACHE_LIMIT = 200

export interface ExcerptRequest {
  readonly key: string
  readonly generation: number
}

interface DiffExcerptState {
  readonly slots: Readonly<Record<string, ExcerptSlot>>
  readonly generation: number
  claim(visibleKeys: readonly string[]): ExcerptRequest[]
  settle(request: ExcerptRequest, excerpt: DiffExcerpt | null): void
  fail(request: ExcerptRequest): void
  retry(key: string): void
  reopen(): void
  abandonPending(): void
}

type Slots = Readonly<Record<string, ExcerptSlot>>

function withoutKeys(slots: Slots, drop: ReadonlySet<string>): Slots {
  return Object.fromEntries(Object.entries(slots).filter(([key]) => !drop.has(key)))
}

function evictOldest(slots: Slots, keep: ReadonlySet<string>): Slots {
  const keys = Object.keys(slots)
  if (keys.length <= DIFF_EXCERPT_CACHE_LIMIT) return slots
  const evictable = keys.filter((key) => !keep.has(key)).sort((left, right) => (slots[left]?.generation ?? 0) - (slots[right]?.generation ?? 0))
  return withoutKeys(slots, new Set(evictable.slice(0, keys.length - DIFF_EXCERPT_CACHE_LIMIT)))
}

function isCurrent(slots: Slots, request: ExcerptRequest): boolean {
  const slot = slots[request.key]
  return slot !== undefined && slot.generation === request.generation && slot.read.status === "loading"
}

export const useDiffExcerptStore = create<DiffExcerptState>()((set, get) => ({
  slots: {},
  generation: 0,
  claim: (visibleKeys) => {
    const { slots, generation } = get()
    const visible = new Set(visibleKeys)
    const abandoned = new Set(Object.keys(slots).filter((key) => !visible.has(key) && slots[key]?.read.status === "loading"))
    const started = visibleKeys.filter((key) => slots[key] === undefined).map((key, index) => ({ key, generation: generation + index + 1 }))
    if (abandoned.size === 0 && started.length === 0) return []
    const next: Record<string, ExcerptSlot> = { ...withoutKeys(slots, abandoned) }
    for (const request of started) next[request.key] = { read: { status: "loading" }, generation: request.generation }
    set({ slots: evictOldest(next, visible), generation: generation + started.length })
    return started
  },
  settle: (request, excerpt) => {
    if (!isCurrent(get().slots, request)) return
    set((state) => ({ slots: { ...state.slots, [request.key]: { read: { status: "loaded", excerpt }, generation: request.generation } } }))
  },
  fail: (request) => {
    if (!isCurrent(get().slots, request)) return
    set((state) => ({ slots: { ...state.slots, [request.key]: { read: { status: "failed" }, generation: request.generation } } }))
  },
  retry: (key) => {
    if (get().slots[key]?.read.status !== "failed") return
    set((state) => ({ slots: withoutKeys(state.slots, new Set([key])) }))
  },
  reopen: () => {
    const failed = new Set(Object.entries(get().slots).filter(([, slot]) => slot.read.status === "failed").map(([key]) => key))
    if (failed.size > 0) set((state) => ({ slots: withoutKeys(state.slots, failed) }))
  },
  abandonPending: () => {
    const pending = new Set(Object.entries(get().slots).filter(([, slot]) => slot.read.status === "loading").map(([key]) => key))
    if (pending.size > 0) set((state) => ({ slots: withoutKeys(state.slots, pending) }))
  },
}))

function storeDiffSnapshot(key: string, snapshot: ChatDiffSnapshot | null) {
  useKannaStateStore.getState().setDiffSnapshotsByKey((current) => {
    if (shouldPreserveExistingProjectDiffs(current[key] ?? null, snapshot)) return current
    if (sameDiffs(current[key] ?? null, snapshot)) return current
    return { ...current, [key]: snapshot }
  })
}

export function useProjectFileChanges(
  socket: ProjectChangesSocket,
  projectId: string,
  mainPath: string,
  sessions: readonly SessionEntry[],
  active: boolean,
): ProjectFileChanges {
  const owners = useMemo(() => attributedSessions(mainPath, sessions), [mainPath, sessions])
  const ownerIds = owners.map((entry) => entry.chatId).join("\n")
  const diffs = useKannaStateStore((store) => store.diffSnapshotsByKey)
  const slots = useDiffExcerptStore((store) => store.slots)

  useEffect(() => {
    if (!active || ownerIds === "") return
    const unsubscribes = ownerIds.split("\n").map((chatId) => {
      const unsubscribe = socket.subscribe({ type: "project-git", projectId, chatId }, (snapshot) => storeDiffSnapshot(gitSnapshotKey(projectId, chatId), snapshot))
      runDetached("project changes git refresh", socket.command({ type: "chat.refreshDiffs", chatId }))
      return unsubscribe
    })
    return () => { for (const unsubscribe of unsubscribes) unsubscribe() }
  }, [active, ownerIds, projectId, socket])

  const changes = useMemo(() => sessionFileChanges(projectId, owners, diffs, slots), [diffs, slots, owners, projectId])

  useEffect(() => {
    if (!active) return
    useDiffExcerptStore.getState().reopen()
    return () => useDiffExcerptStore.getState().abandonPending()
  }, [active, projectId])

  useEffect(() => {
    if (!active) return
    const started = new Map(useDiffExcerptStore.getState().claim(changes.cards.map((card) => card.key)).map((request) => [request.key, request]))
    for (const card of changes.cards) {
      const request = started.get(card.key)
      if (!request) continue
      socket.command({ type: "project.readDiffPatch", projectId, chatId: card.entry.chatId, path: card.file.path }).then(
        (result) => useDiffExcerptStore.getState().settle(request, diffExcerptOf(result.patch)),
        onRejected((cause) => {
          log.error(LOG_PREFIX, "project changes patch read failed", cause)
          useDiffExcerptStore.getState().fail(request)
        }),
      )
    }
  }, [active, changes.cards, projectId, socket])

  return active ? changes : NO_FILE_CHANGES
}
