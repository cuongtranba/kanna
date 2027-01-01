import { errorMessage, projectNotFound } from "#shared/errors.ts"
import { resolveChatCwd } from "#server/claude-session-config.ts"
import { UPDATE_MANAGER_UNAVAILABLE, unavailableUpdateSnapshot, type UpdateManager } from "#server/update-manager.ts"
import type { ChatRecord } from "#server/events.ts"
import type { EventStore } from "#server/event-store.ts"
import type { DiffStore } from "#server/diff-store.ts"
import type { TerminalManager } from "#server/terminal-manager.ts"
import type { PushManager } from "#server/push/push-manager.ts"
import type { ClientCommand, ImportSessionsByIdsResult, ProjectDeleteResult, ServerEnvelope } from "#shared/protocol.ts"
import type { ImportClaudeSessionsResult } from "#server/claude-session-importer.adapter.ts"
import type { DiscoveredProject } from "#server/discovery.adapter.ts"
import { ackResult, commandHandler } from "#server/ws-router-ack.ts"


export type ProjectStoreDep = Pick<
  EventStore,
  "removeProject" | "setProjectStar" | "setProjectInstructions" | "setProjectHarness" | "setSidebarProjectOrder" | "deleteProject"
> & {
  getProject(projectId: string): { id: string; localPath: string } | null | undefined
  getChat(chatId: string): Pick<ChatRecord, "id" | "projectId" | "stackBindings"> | null | undefined
  openProject(localPath: string, title?: string): Promise<{ id: string }>
  state: {
    projectIdsByPath: ReadonlyMap<string, string>
    chatsById: ReadonlyMap<string, Pick<ChatRecord, "id" | "projectId" | "deletedAt">>
  }
}

export type ProjectUpdateManagerDep = Pick<UpdateManager, "checkForUpdates" | "installUpdate" | "forceReload">

export type ProjectDiffStoreDep = Pick<DiffStore, "readPatch">

export interface ProjectAnalyticsDep {
  track(event: string): void
}

export type ProjectTerminalsDep = Pick<TerminalManager, "closeByCwd">

export type ProjectPushDep = Pick<PushManager, "setProjectMute" | "setChatMute"> & {
  getPreferences(): { mutedProjectPaths: string[]; mutedChatIds: string[] }
}

export interface ProjectCommandDeps {
  store: ProjectStoreDep
  updateManager?: ProjectUpdateManagerDep | null
  diffStore: ProjectDiffStoreDep
  analytics: ProjectAnalyticsDep
  refreshDiscovery: () => Promise<DiscoveredProject[]>
  ensureProjectDirectory: (path: string) => Promise<void>
  resolveLocalPath: (path: string) => string
  importClaudeSessionsFn: () => Promise<ImportClaudeSessionsResult>
  importSessionsByIdsFn: (sessionIds: string[]) => Promise<ImportSessionsByIdsResult>
  openExternalFn: (command: Extract<ClientCommand, { type: "system.openExternal" }>) => Promise<void>
  terminals: ProjectTerminalsDep
  deleteChat: (chatId: string) => Promise<void>
  boards?: {
    purgeProject(projectId: string, chatIds: readonly string[]): { deletedBoardIds: string[]; worktreePaths: readonly string[] }
  }
  push: ProjectPushDep
  removeWorktree: (repoRoot: string, worktreePath: string) => Promise<void>
  removeProjectKannaFiles: (localPath: string) => Promise<void>
  send: (envelope: ServerEnvelope) => void
  broadcastProjectLists: () => Promise<void>
}


export const handleProjectCommand = commandHandler<ProjectCommandDeps>({
  "system.ping": ({ send }, command, id) => {
    send(ackResult(id, command))
  },
  "system.openExternal": async ({ openExternalFn, send }, command, id) => {
    await openExternalFn(command)
    send(ackResult(id, command))
  },
  "update.check": async ({ updateManager, send }, command, id) => {
    const snapshot = updateManager
      ? await updateManager.checkForUpdates({ force: command.force })
      : unavailableUpdateSnapshot()
    send(ackResult(id, command, snapshot))
  },
  "update.install": async ({ updateManager, send }, command, id) => {
    if (!updateManager) {
      throw new Error(UPDATE_MANAGER_UNAVAILABLE)
    }
    const result = await updateManager.installUpdate({ version: command.version })
    send(ackResult(id, command, result))
  },
  "update.reload": async ({ updateManager, send }, command, id) => {
    if (!updateManager) {
      throw new Error(UPDATE_MANAGER_UNAVAILABLE)
    }
    const result = await updateManager.forceReload()
    send(ackResult(id, command, result))
  },
  "project.open": async ({ store, analytics, refreshDiscovery, ensureProjectDirectory, resolveLocalPath, send, broadcastProjectLists }, command, id) => {
    await ensureProjectDirectory(command.localPath)
    const normalizedPath = resolveLocalPath(command.localPath)
    const existingProjectId = store.state.projectIdsByPath.get(normalizedPath)
    const project = await store.openProject(command.localPath)
    await refreshDiscovery()
    send(ackResult(id, command, { projectId: project.id }))
    if (!existingProjectId) analytics.track("project_opened")
    await broadcastProjectLists()
  },
  "project.create": async ({ store, analytics, refreshDiscovery, ensureProjectDirectory, resolveLocalPath, send, broadcastProjectLists }, command, id) => {
    await ensureProjectDirectory(command.localPath)
    const normalizedPath = resolveLocalPath(command.localPath)
    const existingProjectId = store.state.projectIdsByPath.get(normalizedPath)
    const project = await store.openProject(command.localPath, command.title)
    await refreshDiscovery()
    send(ackResult(id, command, { projectId: project.id }))
    if (!existingProjectId) {
      analytics.track("project_opened")
      analytics.track("project_created")
    }
    await broadcastProjectLists()
  },
  "project.remove": async ({ store, analytics, terminals, send, broadcastProjectLists }, command, id) => {
    const project = store.getProject(command.projectId)
    await store.removeProject(command.projectId)
    if (project) {
      terminals.closeByCwd(project.localPath)
    }
    send(ackResult(id, command))
    analytics.track("project_removed")
    await broadcastProjectLists()
  },
  "project.delete": async (deps, command, id) => {
    const result = await deleteProjectData(deps, command.projectId)
    deps.send(ackResult(id, command, result))
    deps.analytics.track("project_deleted")
    await deps.broadcastProjectLists()
  },
  "project.setStar": async ({ store, send, broadcastProjectLists }, command, id) => {
    await store.setProjectStar(command.projectId, command.starred)
    send(ackResult(id, command))
    await broadcastProjectLists()
  },
  "project.setInstructions": async ({ store, analytics, send, broadcastProjectLists }, command, id) => {
    await store.setProjectInstructions(command.projectId, command.instructions)
    send(ackResult(id, command))
    analytics.track("project_instructions_set")
    await broadcastProjectLists()
  },
  "project.setHarness": async ({ store, analytics, send, broadcastProjectLists }, command, id) => {
    await store.setProjectHarness(command.projectId, command.harness)
    send(ackResult(id, command))
    analytics.track("project_harness_set")
    await broadcastProjectLists()
  },
  "project.readDiffPatch": async ({ store, diffStore, send }, command, id) => {
    const project = store.getProject(command.projectId)
    if (!project) {
      throw projectNotFound()
    }
    const chatCwd = command.chatId === undefined ? undefined : resolveChatCwd(store, command.chatId)
    const result = await diffStore.readPatch({
      projectPath: chatCwd ?? project.localPath,
      path: command.path,
    })
    send(ackResult(id, command, result))
  },
  "sessions.importClaude": async ({ refreshDiscovery, importClaudeSessionsFn, send, broadcastProjectLists }, command, id) => {
    const result = await importClaudeSessionsFn()
    if (result.newProjects > 0) {
      await refreshDiscovery()
    }
    send(ackResult(id, command, result))
    await broadcastProjectLists()
  },
  "sessions.importClaudeSession": async ({ refreshDiscovery, importSessionsByIdsFn, send, broadcastProjectLists }, command, id) => {
    const result = await importSessionsByIdsFn(command.sessionIds)
    if (result.newProjects > 0) {
      await refreshDiscovery()
    }
    send(ackResult(id, command, result))
    await broadcastProjectLists()
  },
  "sidebar.reorderProjectGroups": async ({ store, send, broadcastProjectLists }, command, id) => {
    await store.setSidebarProjectOrder(command.projectIds)
    send(ackResult(id, command))
    await broadcastProjectLists()
  },
})


async function deleteProjectData(deps: ProjectCommandDeps, projectId: string): Promise<ProjectDeleteResult> {
  const project = deps.store.getProject(projectId)
  if (!project) throw projectNotFound()
  const chatIds = [...deps.store.state.chatsById.values()]
    .filter((chat) => chat.projectId === projectId && !chat.deletedAt)
    .map((chat) => chat.id)
  for (const chatId of chatIds) {
    await deps.deleteChat(chatId)
  }
  deps.terminals.closeByCwd(project.localPath)

  const failures: string[] = []
  const attempt = async (what: string, run: () => Promise<void>) => {
    try {
      await run()
    } catch (error) {
      failures.push(`${what}: ${errorMessage(error)}`)
    }
  }
  const boards = deps.boards?.purgeProject(projectId, chatIds) ?? { deletedBoardIds: [], worktreePaths: [] }
  for (const worktreePath of boards.worktreePaths) {
    await attempt(`worktree ${worktreePath}`, () => deps.removeWorktree(project.localPath, worktreePath))
  }
  await attempt("notification mutes", () => unmuteProject(deps.push, project.localPath, chatIds))
  await attempt(`${project.localPath}/.kanna`, () => deps.removeProjectKannaFiles(project.localPath))
  await deps.store.deleteProject(projectId)
  return { deletedBoardIds: boards.deletedBoardIds, failures }
}

async function unmuteProject(push: ProjectPushDep, localPath: string, chatIds: readonly string[]): Promise<void> {
  const { mutedProjectPaths, mutedChatIds } = push.getPreferences()
  if (mutedProjectPaths.includes(localPath)) await push.setProjectMute(localPath, false)
  for (const chatId of chatIds) {
    if (mutedChatIds.includes(chatId)) await push.setChatMute(chatId, false)
  }
}
