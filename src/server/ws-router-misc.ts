import { projectNotFound } from "#shared/errors.ts"

import { ackResult } from "#server/ws-router-ack.ts"
import type { ClientCommand, ServerEnvelope } from "#shared/protocol.ts"
import type { TerminalSnapshot } from "#shared/protocol.ts"
import type { MintRequest, MintResponse, RevokeRequest, ShareSummary } from "#shared/session-share/types.ts"
import type { ShareResult } from "#server/session-share/index.ts"


export interface MiscStoreDep {
  getProject(id: string): { localPath: string } | undefined | null
}

export interface MiscTerminalsDep {
  createTerminal(args: {
    projectPath: string
    terminalId: string
    cols: number
    rows: number
    scrollback: number
  }): TerminalSnapshot
  write(terminalId: string, data: string): void
  resize(terminalId: string, cols: number, rows: number): void
  close(terminalId: string): void
}

export interface MiscAgentDep {
  enqueue(command: Extract<ClientCommand, { type: "message.enqueue" }>): Promise<{ queuedMessageId: string }>
  steer(command: Extract<ClientCommand, { type: "message.steer" }>): Promise<void>
  dequeue(command: Extract<ClientCommand, { type: "message.dequeue" }>): Promise<void>
}

export interface MiscSessionShareDep {
  mintToken(req: MintRequest, baseUrl: string): Promise<ShareResult<MintResponse>>
  revokeToken(req: RevokeRequest): Promise<ShareResult<{ tokenId: string }>>
  listSharesForChat(chatId: string, baseUrl: string): ShareSummary[]
}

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


export async function handleMiscCommand(
  deps: MiscCommandDeps,
  command: ClientCommand,
  id: string,
): Promise<boolean> {
  const { store, terminals, agent, sessionShare, send, broadcastChatAndSidebar, pushTerminalSnapshot, getOriginHost } = deps

  switch (command.type) {
    case "message.enqueue": {
      const result = await agent.enqueue(command)
      send(ackResult(id, command, result))
      await broadcastChatAndSidebar(command.chatId)
      return true
    }
    case "message.steer": {
      await agent.steer(command)
      send(ackResult(id, command))
      await broadcastChatAndSidebar(command.chatId)
      return true
    }
    case "message.dequeue": {
      await agent.dequeue(command)
      send(ackResult(id, command))
      await broadcastChatAndSidebar(command.chatId)
      return true
    }

    case "terminal.create": {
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
      return true
    }
    case "terminal.input": {
      terminals.write(command.terminalId, command.data)
      send(ackResult(id, command))
      return true
    }
    case "terminal.resize": {
      terminals.resize(command.terminalId, command.cols, command.rows)
      send(ackResult(id, command))
      return true
    }
    case "terminal.close": {
      terminals.close(command.terminalId)
      send(ackResult(id, command))
      pushTerminalSnapshot(command.terminalId)
      return true
    }

    case "share.mint": {
      if (!sessionShare) {
        send(ackResult(id, command, { ok: false, error: { kind: "snapshot_write_failed", message: "session-share service unavailable" } }))
        return true
      }
      const r = await sessionShare.mintToken(command.payload, getOriginHost())
      send(ackResult(id, command, r.ok ? { ok: true, kind: "mint", data: r.data } : { ok: false, error: r.error }))
      return true
    }
    case "share.revoke": {
      if (!sessionShare) {
        send(ackResult(id, command, { ok: false, error: { kind: "not_found" } }))
        return true
      }
      const r = await sessionShare.revokeToken(command.payload)
      send(ackResult(id, command, r.ok ? { ok: true, kind: "revoke", data: r.data } : { ok: false, error: r.error }))
      return true
    }
    case "share.list": {
      const shares = sessionShare ? sessionShare.listSharesForChat(command.payload.chatId, getOriginHost()) : []
      send(ackResult(id, command, { ok: true, kind: "list", data: { shares } }))
      return true
    }

    default:
      return false
  }
}
