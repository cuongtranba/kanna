import { chatNotFound, decisionNoLongerPending } from "#shared/errors.ts"
import type { JsonObject } from "#shared/json.ts"
import type { StackBinding } from "#shared/types.ts"
import type { ServerEnvelope } from "#shared/protocol.ts"
import { POLICY_TERMINAL_STATUSES, type ToolRequestDecision, type ToolRequestStatus } from "#shared/permission-policy.ts"
import { ackResult, commandHandler } from "#server/ws-router-ack.ts"
import type { AgentCoordinator } from "#server/agent-coordinator.ts"
import type { EventStore } from "#server/event-store.ts"
import { deleteChatCascade } from "#server/chat-teardown.ts"


export type ChatStoreDep = Pick<
  EventStore,
  | "renameChat" | "archiveChat" | "unarchiveChat" | "setChatPin" | "deleteChat" | "setChatReadState"
  | "setChatPolicyOverride" | "setChatPeerInbound" | "getMessagesPageBefore"
> & {
  createChat(
    projectId: string,
    opts?: { stackId?: string | null; stackBindings?: StackBinding[] },
  ): Promise<{ id: string }>
  getChat(chatId: string): { id: string } | null | undefined
  getToolRequest(toolRequestId: string): { chatId: string; status: ToolRequestStatus } | undefined | null
}

export interface ChatToolCallbackServiceDep {
  cancelAllForChat(chatId: string, reason: string): Promise<void>
  answer(toolRequestId: string, decision: ToolRequestDecision): Promise<void>
}

export type ChatAgentDep = Pick<
  AgentCoordinator,
  | "send" | "forkChat" | "recreateLegacyTasks" | "dismissLegacyTasks" | "cancel" | "cancelAutoContinue" | "listLiveSchedules"
  | "disarmCronJobsForChat" | "closeChat" | "stopDraining" | "respondTool" | "respondSubagentTool" | "cancelSubagentRun"
> & {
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


export const handleChatCommand = commandHandler<ChatCommandDeps>({
  "chat.create": async ({ store, analytics, send, broadcastChatAndSidebar, requireStartableProject }, command, id) => {
    await requireStartableProject(command.projectId)
    const chat = await store.createChat(command.projectId, {
      stackId: command.stackId,
      stackBindings: command.stackBindings,
    })
    send(ackResult(id, command, { chatId: chat.id }))
    analytics.track("chat_created")
    await broadcastChatAndSidebar(chat.id)
  },
  "chat.fork": async ({ agent, send, broadcastSidebar }, command, id) => {
    const result = await agent.forkChat(command.chatId)
    send(ackResult(id, command, result))
    await broadcastSidebar()
  },
  "chat.recreateLegacyTasks": async ({ agent, send, broadcastChatAndSidebar }, command, id) => {
    await agent.recreateLegacyTasks(command.chatId)
    send(ackResult(id, command))
    await broadcastChatAndSidebar(command.chatId)
  },
  "chat.dismissLegacyTasks": async ({ agent, send, broadcastChatAndSidebar }, command, id) => {
    await agent.dismissLegacyTasks(command.chatId)
    send(ackResult(id, command))
    await broadcastChatAndSidebar(command.chatId)
  },
  "chat.rename": async ({ store, send, broadcastChatAndSidebar }, command, id) => {
    await store.renameChat(command.chatId, command.title)
    send(ackResult(id, command))
    await broadcastChatAndSidebar(command.chatId)
  },
  "chat.archive": async ({ store, send, broadcastSidebar }, command, id) => {
    await store.archiveChat(command.chatId)
    send(ackResult(id, command))
    await broadcastSidebar()
  },
  "chat.setPin": async ({ store, send, broadcastSidebar }, command, id) => {
    await store.setChatPin(command.chatId, command.pinned)
    send(ackResult(id, command))
    await broadcastSidebar()
  },
  "chat.unarchive": async ({ store, send, broadcastChatAndSidebar }, command, id) => {
    await store.unarchiveChat(command.chatId)
    send(ackResult(id, command))
    await broadcastChatAndSidebar(command.chatId)
  },
  "chat.delete": async (deps, command, id) => {
    await deleteChatCascade(deps, command.chatId)
    deps.send(ackResult(id, command))
    deps.analytics.track("chat_deleted")
    await deps.broadcastSidebar()
  },
  "chat.markRead": async ({ store, inbox, send, broadcastChatAndSidebar }, command, id) => {
    await store.setChatReadState(command.chatId, false)
    await inbox?.markChatProblemsRead(command.chatId)
    send(ackResult(id, command))
    await broadcastChatAndSidebar(command.chatId)
  },
  "chat.setPolicyOverride": async ({ store, send, broadcastChatAndSidebar }, command, id) => {
    await store.setChatPolicyOverride(command.chatId, command.policyOverride ?? null)
    send(ackResult(id, command))
    await broadcastChatAndSidebar(command.chatId)
  },
  "chat.setPeerInbound": async ({ store, send, broadcastChatAndSidebar }, command, id) => {
    await store.setChatPeerInbound(command.chatId, command.peerInbound)
    send(ackResult(id, command))
    await broadcastChatAndSidebar(command.chatId)
  },
  "chat.setDraftProtection": async ({ setDraftProtection, send, broadcastAll }, command, id) => {
    setDraftProtection(command.chatIds)
    send(ackResult(id, command))
    await broadcastAll()
  },
  "chat.send": async ({ agent, logSendProfilingFn, send, followedSessionRegistry, requireStartableProject }, command, id) => {
    if (command.chatId) followedSessionRegistry?.stop(command.chatId, "user_takeover")
    else if (command.projectId) await requireStartableProject(command.projectId)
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
  },
  "chat.cancel": async ({ agent, send }, command, id) => {
    await agent.cancel(command.chatId)
    if (agent.toolCallbackService) {
      await agent.toolCallbackService.cancelAllForChat(command.chatId, "chat_cancelled")
    }
    send(ackResult(id, command))
  },
  "chat.stopDraining": async ({ agent, send }, command, id) => {
    await agent.stopDraining(command.chatId)
    send(ackResult(id, command))
  },
  "chat.loadHistory": ({ store, send }, command, id) => {
    const chat = store.getChat(command.chatId)
    if (!chat) throw chatNotFound()
    const page = store.getMessagesPageBefore(command.chatId, command.beforeCursor, command.limit)
    send(ackResult(id, command, page))
  },
  "chat.respondTool": async ({ agent, send }, command, id) => {
    await agent.respondTool(command)
    send(ackResult(id, command))
  },
  "chat.toolRequestAnswer": async ({ store, agent, send, broadcastChatAndSidebar }, command, id) => {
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
  },
  "chat.respondSubagentTool": async ({ agent, send }, command, id) => {
    await agent.respondSubagentTool(command)
    send(ackResult(id, command))
  },
  "chat.cancelSubagentRun": async ({ agent, send }, command, id) => {
    await agent.cancelSubagentRun(command)
    send(ackResult(id, command))
  },
})
