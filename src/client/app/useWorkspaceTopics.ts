import { useEffect, useRef } from "react"
import { useShallow } from "zustand/react/shallow"
import type { ChatDiffSnapshot, ProjectCommandsSnapshot, SidebarProjectGroup } from "#shared/types.ts"
import { sameDiffs } from "#shared/equality.ts"
import { getProjectIdForChat } from "#shared/sidebar-data.ts"
import { shouldPreserveExistingProjectDiffs } from "#client/app/appRuntime.ts"
import { useOptionalKannaSocket } from "#client/app/KannaSocketProvider.tsx"
import type { KannaSocket } from "#client/app/socket.ts"
import { clearCommandError } from "#client/lib/commandFeedback.ts"
import { collectPanes } from "#client/lib/paneTree/index.ts"
import { gitSnapshotKey, useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { usePaneLayoutStore } from "#client/stores/paneLayoutStore.ts"
import { useSlashCommandsStore } from "#client/stores/slashCommandsStore.ts"

export function storeDiffSnapshot(key: string, snapshot: ChatDiffSnapshot | null) {
  useKannaStateStore.getState().setDiffSnapshotsByKey((current) => {
    if (shouldPreserveExistingProjectDiffs(current[key] ?? null, snapshot)) return current
    if (sameDiffs(current[key] ?? null, snapshot)) return current
    return { ...current, [key]: snapshot }
  })
}

export function applyProjectCommandsSnapshot(
  subscribedProjectId: string,
  snapshot: ProjectCommandsSnapshot | null,
): void {
  if (!snapshot || snapshot.projectId !== subscribedProjectId) return
  useSlashCommandsStore.getState().setForProject(snapshot.projectId, snapshot.commands)
}

function subscribeGit(socket: KannaSocket, projectId: string, chatId?: string): () => void {
  const key = gitSnapshotKey(projectId, chatId)
  return socket.subscribe<ChatDiffSnapshot | null>(
    { type: "project-git", projectId, ...(chatId === undefined ? {} : { chatId }) },
    (snapshot) => {
      storeDiffSnapshot(key, snapshot ?? null)
      clearCommandError()
    },
  )
}

function subscribeCommands(socket: KannaSocket, projectId: string): () => void {
  return socket.subscribe<ProjectCommandsSnapshot>(
    { type: "project-commands", projectId },
    (snapshot) => { applyProjectCommandsSnapshot(projectId, snapshot) },
  )
}

export function useProjectCommands(projectId: string | null): void {
  const socket = useOptionalKannaSocket()
  useEffect(() => {
    if (socket === null || projectId === null) return
    return subscribeCommands(socket, projectId)
  }, [socket, projectId])
}

export interface WorkspaceTopicsArgs {
  socket: KannaSocket
  projectGroups: readonly SidebarProjectGroup[]
  selectedProjectId: string | null
  runtimeProjectId: string | null
}

export function useWorkspaceTopics({ socket, projectGroups, selectedProjectId, runtimeProjectId }: WorkspaceTopicsArgs): void {
  const openChatIds = usePaneLayoutStore(
    useShallow((state) =>
      collectPanes(state.layout.root)
        .flatMap((pane) => pane.tabs)
        .flatMap((tab) => (tab.target.kind === "chat" ? [tab.target.chatId] : [])),
    ),
  )
  const liveRef = useRef(new Map<string, () => void>())

  useEffect(() => {
    const live = liveRef.current
    return () => {
      for (const unsubscribe of live.values()) unsubscribe()
      live.clear()
    }
  }, [socket])

  useEffect(() => {
    const wanted = new Map<string, () => () => void>()
    const projectIds = new Set([selectedProjectId, runtimeProjectId].filter((id) => id !== null))
    for (const chatId of openChatIds) {
      const projectId = getProjectIdForChat(projectGroups, chatId)
      if (!projectId) continue
      projectIds.add(projectId)
      wanted.set(`git:${projectId}:${chatId}`, () => subscribeGit(socket, projectId, chatId))
    }
    for (const projectId of projectIds) {
      wanted.set(`git:${projectId}`, () => subscribeGit(socket, projectId))
      wanted.set(`commands:${projectId}`, () => subscribeCommands(socket, projectId))
    }

    const live = liveRef.current
    for (const [key, unsubscribe] of live) {
      if (wanted.has(key)) continue
      unsubscribe()
      live.delete(key)
    }
    for (const [key, subscribe] of wanted) {
      if (!live.has(key)) live.set(key, subscribe())
    }
  }, [openChatIds, projectGroups, runtimeProjectId, selectedProjectId, socket])
}
