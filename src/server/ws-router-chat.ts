import { chatNotFound, decisionNoLongerPending } from "#shared/errors.ts"
import type { JsonObject } from "#shared/json.ts"
import type { ChatHistoryPage, StackBinding } from "#shared/types.ts"
import type { ClientCommand, CommandResult, ServerEnvelope } from "#shared/protocol.ts"
import { POLICY_TERMINAL_STATUSES, type ChatPermissionPolicyOverride, type ToolRequestDecision, type ToolRequestStatus } from "#shared/permission-policy.ts"
import type { PeerInboundMode } from "#shared/peer-messaging/inbound.ts"
import { ackResult } from "#server/ws-router-ack.ts"
import { deleteChatCascade } from "#server/chat-teardown.ts"


export interface ChatStoreDep {
  createChat(
    projectId: string,
    opts?: { stackId?: string | null; stackBindings?: StackBinding[] },
  ): Promise<{ id: string }>
  renameChat(chatId: string, title: string): Promise<void>
  archiveChat(chatId: string): Promise<void>
  unarchiveChat(chatId: string): Promise<void>
  setChatPin(chatId: string, pinned: boolean): Promise<void>
  deleteChat(chatId: string): Promise<void>
  setChatReadState(chatId: string, unread: boolean): Promise<void>
  setChatPolicyOverride(chatId: string, policyOverride: ChatPermissionPolicyOverride | null): Promise<void>
  setChatPeerInbound(chatId: string, peerInbound: PeerInboundMode | null): Promise<void>
  getChat(chatId: string): { id: string } | null | undefined
  getMessagesPageBefore(chatId: string, beforeCursor: string, limit: number): ChatHistoryPage
  getToolRequest(toolRequestId: string): { chatId: string; status: ToolRequestStatus } | undefined | null
}

export interface ChatToolCallbackServiceDep {
  cancelAllForChat(chatId: string, reason: string): Promise<void>
  answer(toolRequestId: string, decision: ToolRequestDecision): Promise<void>
}

export interface ChatAgentDep {
  send(command: Extract<ClientCommand, { type: "chat.send" }>): Promise<CommandResult<Extract<ClientCommand, { type: "chat.send" }>>>
  forkChat(chatId: string): Promise<{ chatId: string }>
  recreateLegacyTasks(chatId: string): Promise<void>
  dismissLegacyTasks(chatId: string): Promise<void>
  cancel(chatId: string): Promise<void>
  cancelAutoContinue(chatId: string, scheduleId: string, reason: string): Promise<void>
  listLiveSchedules(chatId: string): Iterable<string>
  disarmCronJobsForChat(chatId: string): Promise<void>
  closeChat(chatId: string): Promise<void>
  stopDraining(chatId: string): Promise<void>
  respondTool(command: Extract<ClientCommand, { type: "chat.respondTool" }>): Promise<void>
  respondSubagentTool(
    command: Extract<ClientCommand, { type: "chat.respondSubagentTool" }>,
  ): Promise<void>
  cancelSubagentRun(
    command: Extract<ClientCommand, { type: "chat.cancelSubagentRun" }>,
  ): Promise<void>
  getActiveTurnProfile(
    chatId: string,
  ): { traceId?: string | null; startedAt?: number | null } | null | undefined
  toolCallbackService?: ChatToolCallbackServiceDep | null
}

export interface ChatAnalyticsDep {
  track(event: string): void
}

export interface ChatCommandDeps {
  store: ChatStoreDep
  agent: ChatAgentDep
  analytics: ChatAnalyticsDep
  setDraftProtection: (chatIds: string[]) => void
  logSendProfilingFn: (
    traceId: string | null | undefined,
    startedAt: number | null | undefined,
    stage: string,
    details?: JsonObject,
  ) => void
  send: (envelope: ServerEnvelope) => number
  broadcastChatAndSidebar: (chatId: string) => Promise<void>
  broadcastSidebar: () => Promise<void>
  broadcastAll: () => Promise<void>
  requireStartableProject: (projectId: string) => Promise<void>
  followedSessionRegistry?: { stop(chatId: string, reason: "user_takeover" | "chat_deleted"): void }
  shares?: { revokeSharesForChat(chatId: string): Promise<void> }
  inbox?: { markChatProblemsRead(chatId: string): Promise<void> }
}


export async function handleChatCommand(
  deps: ChatCommandDeps,
  command: ClientCommand,
  id: string,
): Promise<boolean> {
  const {
    store,
    agent,
    analytics,
    setDraftProtection,
    logSendProfilingFn,
    send,
    broadcastChatAndSidebar,
    broadcastSidebar,
    broadcastAll,
    followedSessionRegistry,
  } = deps

  switch (command.type) {
    case "chat.create": {
      await deps.requireStartableProject(command.projectId)
      const chat = await store.createChat(command.projectId, {
        stackId: command.stackId,
        stackBindings: command.stackBindings,
      })
      send(ackResult(id, command, { chatId: chat.id }))
      analytics.track("chat_created")
      await broadcastChatAndSidebar(chat.id)
      return true
    }
    case "chat.fork": {
      const result = await agent.forkChat(command.chatId)
      send(ackResult(id, command, result))
      await broadcastSidebar()
      return true
    }
    case "chat.recreateLegacyTasks": {
      await agent.recreateLegacyTasks(command.chatId)
      send(ackResult(id, command))
      await broadcastChatAndSidebar(command.chatId)
      return true
    }
    case "chat.dismissLegacyTasks": {
      await agent.dismissLegacyTasks(command.chatId)
      send(ackResult(id, command))
      await broadcastChatAndSidebar(command.chatId)
      return true
    }
    case "chat.rename": {
      await store.renameChat(command.chatId, command.title)
      send(ackResult(id, command))
      await broadcastChatAndSidebar(command.chatId)
      return true
    }
    case "chat.archive": {
      await store.archiveChat(command.chatId)
      send(ackResult(id, command))
      await broadcastSidebar()
      return true
    }
    case "chat.setPin": {
      await store.setChatPin(command.chatId, command.pinned)
      send(ackResult(id, command))
      await broadcastSidebar()
      return true
    }
    case "chat.unarchive": {
      await store.unarchiveChat(command.chatId)
      send(ackResult(id, command))
      await broadcastChatAndSidebar(command.chatId)
      return true
    }
    case "chat.delete": {
      await deleteChatCascade(deps, command.chatId)
      send(ackResult(id, command))
      analytics.track("chat_deleted")
      await broadcastSidebar()
      return true
    }
    case "chat.markRead": {
      await store.setChatReadState(command.chatId, false)
      await deps.inbox?.markChatProblemsRead(command.chatId)
      send(ackResult(id, command))
      await broadcastChatAndSidebar(command.chatId)
      return true
    }
    case "chat.setPolicyOverride": {
      await store.setChatPolicyOverride(command.chatId, command.policyOverride ?? null)
      send(ackResult(id, command))
      await broadcastChatAndSidebar(command.chatId)
      return true
    }
    case "chat.setPeerInbound": {
      await store.setChatPeerInbound(command.chatId, command.peerInbound)
      send(ackResult(id, command))
      await broadcastChatAndSidebar(command.chatId)
      return true
    }
    case "chat.setDraftProtection": {
      setDraftProtection(command.chatIds)
      send(ackResult(id, command))
      await broadcastAll()
      return true
    }
    case "chat.send": {
      if (command.chatId) followedSessionRegistry?.stop(command.chatId, "user_takeover")
      else if (command.projectId) await deps.requireStartableProject(command.projectId)
      const result = await agent.send(command)
      const profile = command.clientTraceId && result.chatId
        ? agent.getActiveTurnProfile(result.chatId)
        : null
      logSendProfilingFn(profile?.traceId ?? command.clientTraceId, profile?.startedAt, "ws.chat_send_ack", {
        chatId: result.chatId ?? null,
      })
      const payloadBytes = send(ackResult(id, command, result))
      logSendProfilingFn(profile?.traceId ?? command.clientTraceId, profile?.startedAt, "ws.chat_send_ack_completed", {
        chatId: result.chatId ?? null,
        payloadBytes,
      })
      return true
    }
    case "chat.cancel": {
      await agent.cancel(command.chatId)
      if (agent.toolCallbackService) {
        await agent.toolCallbackService.cancelAllForChat(command.chatId, "chat_cancelled")
      }
      send(ackResult(id, command))
      return true
    }
    case "chat.stopDraining": {
      await agent.stopDraining(command.chatId)
      send(ackResult(id, command))
      return true
    }
    case "chat.loadHistory": {
      const chat = store.getChat(command.chatId)
      if (!chat) throw chatNotFound()
      const page = store.getMessagesPageBefore(command.chatId, command.beforeCursor, command.limit)
      send(ackResult(id, command, page))
      return true
    }
    case "chat.respondTool": {
      await agent.respondTool(command)
      send(ackResult(id, command))
      return true
    }
    case "chat.toolRequestAnswer": {
      const toolCallbackSvc = agent.toolCallbackService
      if (!toolCallbackSvc) throw new Error("tool callback service unavailable")
      const existing = store.getToolRequest(command.toolRequestId)
      if (!existing || existing.chatId !== command.chatId) {
        throw new Error("Tool request does not belong to this chat")
      }
      if (POLICY_TERMINAL_STATUSES.has(existing.status)) throw decisionNoLongerPending()
      await toolCallbackSvc.answer(command.toolRequestId, command.decision)
      send(ackResult(id, command))
      await broadcastChatAndSidebar(command.chatId)
      return true
    }
    case "chat.respondSubagentTool": {
      await agent.respondSubagentTool(command)
      send(ackResult(id, command))
      return true
    }
    case "chat.cancelSubagentRun": {
      await agent.cancelSubagentRun(command)
      send(ackResult(id, command))
      return true
    }
    default:
      return false
  }
}
