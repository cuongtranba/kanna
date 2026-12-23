import { useCallback, useEffect, useId, useMemo } from "react"
import { create } from "zustand"
import type { ChatDiffSnapshot } from "#shared/git-diff-types.ts"
import type { SubscriptionTopic } from "#shared/protocol.ts"
import type { SessionEntry } from "#client/lib/sessionIndex.ts"
import { runDetached } from "#client/lib/runDetached.ts"
import type { CommandPort } from "#client/ports/commandPort.ts"
import { gitSnapshotKey, useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { sameDiffs } from "#shared/equality.ts"
import { shouldPreserveExistingProjectDiffs } from "#client/app/appRuntime.ts"
import { LOG_PREFIX } from "#shared/branding.ts"
import { onRejected } from "#shared/errors.ts"
import { log } from "#shared/log.ts"
import { attributedSessions, diffExcerptOf, NO_FILE_CHANGES, sessionFileChanges, type DiffExcerpt, type ExcerptSlot, type ProjectFileChanges } from "#client/app/project/projectFileChanges.ts"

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
  readonly claims: Readonly<Record<string, readonly string[]>>
  claim(consumer: string, visibleKeys: readonly string[]): ExcerptRequest[]
  settle(request: ExcerptRequest, excerpt: DiffExcerpt | null): void
  fail(request: ExcerptRequest): void
  retry(key: string): void
  reopen(projectId: string): void
  release(consumer: string): void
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

function claimedKeys(claims: Readonly<Record<string, readonly string[]>>): Set<string> {
  return new Set(Object.values(claims).flat())
}

function withoutUnclaimedReads(slots: Slots, claimed: ReadonlySet<string>): Slots {
  const abandoned = new Set(Object.keys(slots).filter((key) => !claimed.has(key) && slots[key]?.read.status === "loading"))
  return abandoned.size === 0 ? slots : withoutKeys(slots, abandoned)
}

function belongsTo(projectId: string, key: string): boolean {
  return key.startsWith(`${projectId}\u0000`)
}

function isCurrent(slots: Slots, request: ExcerptRequest): boolean {
  const slot = slots[request.key]
  return slot !== undefined && slot.generation === request.generation && slot.read.status === "loading"
}

export const useDiffExcerptStore = create<DiffExcerptState>()((set, get) => ({
  slots: {},
  generation: 0,
  claims: {},
  claim: (consumer, visibleKeys) => {
    const { slots, generation } = get()
    const claims = { ...get().claims, [consumer]: visibleKeys }
    const claimed = claimedKeys(claims)
    const started = visibleKeys.filter((key) => slots[key] === undefined).map((key, index) => ({ key, generation: generation + index + 1 }))
    const pruned = withoutUnclaimedReads(slots, claimed)
    if (started.length === 0 && pruned === slots) {
      set({ claims })
      return []
    }
    const next: Record<string, ExcerptSlot> = { ...pruned }
    for (const request of started) next[request.key] = { read: { status: "loading" }, generation: request.generation }
    set({ claims, slots: evictOldest(next, claimed), generation: generation + started.length })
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
  reopen: (projectId) => {
    const failed = new Set(Object.entries(get().slots).filter(([key, slot]) => slot.read.status === "failed" && belongsTo(projectId, key)).map(([key]) => key))
    if (failed.size > 0) set((state) => ({ slots: withoutKeys(state.slots, failed) }))
  },
  release: (consumer) => {
    const claims = Object.fromEntries(Object.entries(get().claims).filter(([owner]) => owner !== consumer))
    set((state) => ({ claims, slots: withoutUnclaimedReads(state.slots, claimedKeys(claims)) }))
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
  const targets = useMemo(() => changes.cards.map((card) => ({ key: card.key, chatId: card.entry.chatId, path: card.file.path })), [changes.cards])
  useDiffExcerptReads(socket, projectId, targets, active)

  return active ? changes : NO_FILE_CHANGES
}

export interface DiffExcerptTarget {
  readonly key: string
  readonly chatId: string
  readonly path: string
}

function unreadKeysOf(slots: Slots, targets: readonly DiffExcerptTarget[]): string {
  return targets.filter((target) => slots[target.key] === undefined).map((target) => target.key).join("\n")
}

export function useDiffExcerptReads(socket: CommandPort, projectId: string, targets: readonly DiffExcerptTarget[], active: boolean): void {
  const consumer = useId()
  const selectUnread = useCallback((store: DiffExcerptState) => unreadKeysOf(store.slots, targets), [targets])
  const unread = useDiffExcerptStore(selectUnread)

  useEffect(() => {
    if (!active) return
    useDiffExcerptStore.getState().reopen(projectId)
    return () => useDiffExcerptStore.getState().release(consumer)
  }, [active, consumer, projectId])

  useEffect(() => {
    if (!active) return
    const started = new Map(useDiffExcerptStore.getState().claim(consumer, targets.map((target) => target.key)).map((request) => [request.key, request]))
    for (const target of targets) {
      const request = started.get(target.key)
      if (!request) continue
      socket.command({ type: "project.readDiffPatch", projectId, chatId: target.chatId, path: target.path }).then(
        (result) => useDiffExcerptStore.getState().settle(request, diffExcerptOf(result.patch)),
        onRejected((cause) => {
          log.error(LOG_PREFIX, "changes patch read failed", cause)
          useDiffExcerptStore.getState().fail(request)
        }),
      )
    }
  }, [active, targets, unread, consumer, projectId, socket])
}
