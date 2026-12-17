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
import { attributedSessions, diffExcerptOf, NO_FILE_CHANGES, sessionFileChanges, type DiffExcerpt, type ProjectFileChanges } from "./projectFileChanges"

export interface ProjectChangesSocket extends CommandPort {
  subscribe(topic: SubscriptionTopic, onSnapshot: (snapshot: ChatDiffSnapshot | null) => void): () => void
}

interface DiffExcerptState {
  readonly excerpts: Readonly<Record<string, DiffExcerpt | null>>
  readonly requested: Readonly<Record<string, true>>
  request(key: string): boolean
  settle(key: string, excerpt: DiffExcerpt | null): void
}

export const useDiffExcerptStore = create<DiffExcerptState>()((set, get) => ({
  excerpts: {},
  requested: {},
  request: (key) => {
    if (get().requested[key]) return false
    set((state) => ({ requested: { ...state.requested, [key]: true } }))
    return true
  },
  settle: (key, excerpt) => set((state) => ({ excerpts: { ...state.excerpts, [key]: excerpt } })),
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
  const excerpts = useDiffExcerptStore((store) => store.excerpts)

  useEffect(() => {
    if (!active || ownerIds === "") return
    const unsubscribes = ownerIds.split("\n").map((chatId) => {
      const unsubscribe = socket.subscribe({ type: "project-git", projectId, chatId }, (snapshot) => storeDiffSnapshot(gitSnapshotKey(projectId, chatId), snapshot))
      runDetached("project changes git refresh", socket.command({ type: "chat.refreshDiffs", chatId }))
      return unsubscribe
    })
    return () => { for (const unsubscribe of unsubscribes) unsubscribe() }
  }, [active, ownerIds, projectId, socket])

  const changes = useMemo(() => sessionFileChanges(projectId, owners, diffs, excerpts), [diffs, excerpts, owners, projectId])

  useEffect(() => {
    if (!active) return
    const store = useDiffExcerptStore.getState()
    for (const card of changes.cards) {
      if (!store.request(card.key)) continue
      socket.command({ type: "project.readDiffPatch", projectId, chatId: card.entry.chatId, path: card.file.path }).then(
        (result) => useDiffExcerptStore.getState().settle(card.key, diffExcerptOf(result.patch)),
        onRejected((cause) => {
          log.error(LOG_PREFIX, "project changes patch read failed", cause)
          useDiffExcerptStore.getState().settle(card.key, null)
        }),
      )
    }
  }, [active, changes.cards, projectId, socket])

  return active ? changes : NO_FILE_CHANGES
}
