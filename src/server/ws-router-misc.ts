import { projectNotFound } from "#shared/errors.ts"
import type { JsonObject } from "#shared/json.ts"

import { ackResult, commandHandler } from "#server/ws-router-ack.ts"
import type { GitWorktree } from "#shared/types.ts"
import type { ServerEnvelope } from "#shared/protocol.ts"
import type { SessionShareService } from "#server/session-share/index.ts"
import type { EventStore } from "#server/event-store.ts"
import type { TerminalManager } from "#server/terminal-manager.ts"
import type { AgentCoordinator } from "#server/agent-coordinator.ts"


export type MiscStoreDep = Pick<
  EventStore,
  "renameStack" | "setStackInstructions" | "removeStack" | "addProjectToStack" | "removeProjectFromStack" | "updateStack"
> & {
  getProject(id: string): { localPath: string } | undefined | null
  createStack(title: string, projectIds: string[]): Promise<{ id: string }>
}

export type MiscTerminalsDep = Pick<TerminalManager, "createTerminal" | "write" | "resize" | "close">

export type MiscAgentDep = Pick<AgentCoordinator, "enqueue" | "steer" | "dequeue">

export interface MiscAnalyticsDep {
  track(event: string, props?: JsonObject): void
}

export type MiscSessionShareDep = Pick<SessionShareService, "mintToken" | "revokeToken" | "listSharesForChat">

export interface MiscCommandDeps {
  store: MiscStoreDep
  terminals: MiscTerminalsDep
  agent: MiscAgentDep
  sessionShare?: MiscSessionShareDep | null
  analytics: MiscAnalyticsDep
  listWorktrees(repoPath: string): Promise<GitWorktree[]>
  getOriginHost(): string
  send(envelope: ServerEnvelope): void
  broadcastSidebar(): Promise<void>
  broadcastChatAndSidebar(chatId: string): Promise<void>
  pushTerminalSnapshot(terminalId: string): void
}


export const handleMiscCommand = commandHandler<MiscCommandDeps>({
  "message.enqueue": async ({ agent, send, broadcastChatAndSidebar }, command, id) => {
    const result = await agent.enqueue(command)
    send(ackResult(id, command, result))
    await broadcastChatAndSidebar(command.chatId)
  },
  "message.steer": async ({ agent, send, broadcastChatAndSidebar }, command, id) => {
    await agent.steer(command)
    send(ackResult(id, command))
    await broadcastChatAndSidebar(command.chatId)
  },
  "message.dequeue": async ({ agent, send, broadcastChatAndSidebar }, command, id) => {
    await agent.dequeue(command)
    send(ackResult(id, command))
    await broadcastChatAndSidebar(command.chatId)
  },
  "terminal.create": ({ store, terminals, send }, command, id) => {
    const project = store.getProject(command.projectId)
    if (!project) {
      throw projectNotFound()
    }
    const snapshot = terminals.createTerminal({
      projectPath: project.localPath,
      terminalId: command.terminalId,
      cols: command.cols,
      rows: command.rows,
      scrollback: command.scrollback,
    })
    send(ackResult(id, command, snapshot))
  },
  "terminal.input": ({ terminals, send }, command, id) => {
    terminals.write(command.terminalId, command.data)
    send(ackResult(id, command))
  },
  "terminal.resize": ({ terminals, send }, command, id) => {
    terminals.resize(command.terminalId, command.cols, command.rows)
    send(ackResult(id, command))
  },
  "terminal.close": ({ terminals, send, pushTerminalSnapshot }, command, id) => {
    terminals.close(command.terminalId)
    send(ackResult(id, command))
    pushTerminalSnapshot(command.terminalId)
  },
  "stack.create": async ({ store, analytics, send, broadcastSidebar }, command, id) => {
    const stack = await store.createStack(command.title, command.projectIds)
    if (command.instructions?.trim()) {
      await store.setStackInstructions(stack.id, command.instructions)
    }
    send(ackResult(id, command, { stackId: stack.id }))
    analytics.track("stack_created")
    await broadcastSidebar()
  },
  "stack.rename": async ({ store, send, broadcastSidebar }, command, id) => {
    await store.renameStack(command.stackId, command.title)
    send(ackResult(id, command))
    await broadcastSidebar()
  },
  "stack.setInstructions": async ({ store, analytics, send, broadcastSidebar }, command, id) => {
    await store.setStackInstructions(command.stackId, command.instructions)
    send(ackResult(id, command))
    analytics.track("stack_instructions_set")
    await broadcastSidebar()
  },
  "stack.update": async ({ store, send, broadcastSidebar }, command, id) => {
    await store.updateStack(command.stackId, {
      title: command.title,
      instructions: command.instructions,
      baseTitle: command.baseTitle,
      baseInstructions: command.baseInstructions,
      baseProjectIds: command.baseProjectIds,
      projectIds: command.projectIds,
    })
    send(ackResult(id, command))
    await broadcastSidebar()
  },
  "stack.remove": async ({ store, send, broadcastSidebar }, command, id) => {
    await store.removeStack(command.stackId)
    send(ackResult(id, command))
    await broadcastSidebar()
  },
  "stack.addProject": async ({ store, send, broadcastSidebar }, command, id) => {
    await store.addProjectToStack(command.stackId, command.projectId)
    send(ackResult(id, command))
    await broadcastSidebar()
  },
  "stack.removeProject": async ({ store, send, broadcastSidebar }, command, id) => {
    await store.removeProjectFromStack(command.stackId, command.projectId)
    send(ackResult(id, command))
    await broadcastSidebar()
  },
  "stack.listWorktrees": async ({ store, send, listWorktrees }, command, id) => {
    const project = store.getProject(command.projectId)
    if (!project) {
      throw projectNotFound()
    }
    const worktrees = await listWorktrees(project.localPath)
    send(ackResult(id, command, { worktrees }))
  },
  "share.mint": async ({ sessionShare, send, getOriginHost }, command, id) => {
    if (!sessionShare) {
      send(ackResult(id, command, { ok: false, error: { kind: "snapshot_write_failed", message: "session-share service unavailable" } }))
      return
    }
    const r = await sessionShare.mintToken(command.payload, getOriginHost())
    send(ackResult(id, command, r.ok ? { ok: true, kind: "mint", data: r.data } : { ok: false, error: r.error }))
  },
  "share.revoke": async ({ sessionShare, send }, command, id) => {
    if (!sessionShare) {
      send(ackResult(id, command, { ok: false, error: { kind: "not_found" } }))
      return
    }
    const r = await sessionShare.revokeToken(command.payload)
    send(ackResult(id, command, r.ok ? { ok: true, kind: "revoke", data: r.data } : { ok: false, error: r.error }))
  },
  "share.list": ({ sessionShare, send, getOriginHost }, command, id) => {
    const shares = sessionShare ? sessionShare.listSharesForChat(command.payload.chatId, getOriginHost()) : []
    send(ackResult(id, command, { ok: true, kind: "list", data: { shares } }))
  },
})
