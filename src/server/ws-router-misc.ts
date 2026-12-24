import { projectNotFound } from "#shared/errors.ts"

import { ackResult, commandHandler } from "#server/ws-router-ack.ts"
import type { ServerEnvelope } from "#shared/protocol.ts"
import type { SessionShareService } from "#server/session-share/index.ts"
import type { TerminalManager } from "#server/terminal-manager.ts"
import type { AgentCoordinator } from "#server/agent-coordinator.ts"


export interface MiscStoreDep {
  getProject(id: string): { localPath: string } | undefined | null
}

export type MiscTerminalsDep = Pick<TerminalManager, "createTerminal" | "write" | "resize" | "close">

export type MiscAgentDep = Pick<AgentCoordinator, "enqueue" | "steer" | "dequeue">

export type MiscSessionShareDep = Pick<SessionShareService, "mintToken" | "revokeToken" | "listSharesForChat">

export interface MiscCommandDeps {
  store: MiscStoreDep
  terminals: MiscTerminalsDep
  agent: MiscAgentDep
  sessionShare?: MiscSessionShareDep | null
  getOriginHost(): string
  send(envelope: ServerEnvelope): void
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
