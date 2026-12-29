import type { MemoryAccess } from "#server/memory/memory-access.ts"
import type { RunVariables } from "#shared/run-environments/settings.ts"
import { randomUUID } from "node:crypto"
import type { KannaStatus } from "#shared/core-types.ts"
import type { PeerInboundMode } from "#shared/peer-messaging/inbound.ts"
import type { QueuedChatMessage } from "#shared/types.ts"
import type { ChatRecord } from "#server/events.ts"
import type { SendMessageOptions } from "#server/claude-turn-starter-types.ts"
import { AgentToolsBridge } from "#server/agent-tools-bridge.ts"
import { AntigravityAcpManager } from "#server/antigravity-acp.ts"
import type { ResolveCustomMcpServers } from "#server/claude-session-config-helpers.ts"
import { CodexAppServerManager } from "#server/codex-app-server.ts"
import type { SubagentOrchestrator } from "#server/subagent-orchestrator.ts"
import type { RunScheduler } from "#server/run-scheduler/run-scheduler.ts"
import type { MidTurnDelivery } from "#server/peer-messaging/mid-turn-delivery.ts"
import { PeerMessenger, type PeerChatInfo } from "#server/peer-messaging/peer-messenger.ts"
import { createCodexKannaTools } from "#server/peer-messaging/peer-tools.ts"
import type { McpSkillTools } from "#server/kanna-mcp-skills.ts"

export interface PeerStoreView {
  readonly state: { readonly chatsById: ReadonlyMap<string, ChatRecord> }
  getChat(chatId: string): ChatRecord | null | undefined
  getProject(projectId: string): { title: string } | null | undefined
  getQueuedMessages(chatId: string): readonly QueuedChatMessage[]
}

export interface PeerAgentView {
  getActiveStatuses(): ReadonlyMap<string, KannaStatus>
  enqueueMessage(chatId: string, content: string, attachments: [], options: SendMessageOptions): Promise<QueuedChatMessage>
  maybeStartNextQueuedMessage(chatId: string): Promise<boolean>
  readonly midTurnDelivery: Pick<MidTurnDelivery, "injectQueuedMessage">
  readonly runs: Pick<RunScheduler, "whileBlocked">
  getSubagentOrchestrator(): Pick<SubagentOrchestrator, "deliverToRun">
}

export interface PeerMessagingServices {
  peerMessenger: PeerMessenger
  codexManager: CodexAppServerManager
  antigravityManager: AntigravityAcpManager
  agentToolsBridge: AgentToolsBridge
}

export function createPeerMessaging(
  store: PeerStoreView,
  agent: () => PeerAgentView,
  globalInbound: () => PeerInboundMode,
  resolveCustomMcpServers: ResolveCustomMcpServers,
  getRunVariables: (harness: "codex" | "antigravity") => RunVariables,
  mcpSkills?: McpSkillTools,
  memory?: MemoryAccess,
): PeerMessagingServices {
  const peerMessenger = createPeerMessenger(store, agent, globalInbound)
  const kannaTools = createCodexKannaTools(
    peerMessenger,
    mcpSkills,
    memory && { access: memory, projectIdOf: (chatId) => store.getChat(chatId)?.projectId ?? null },
  )
  const agentToolsBridge = new AgentToolsBridge(kannaTools)
  return {
    peerMessenger,
    codexManager: new CodexAppServerManager({ kannaTools, resolveCustomMcpServers, getRunVariables: () => getRunVariables("codex") }),
    antigravityManager: new AntigravityAcpManager({ toolBridge: agentToolsBridge, resolveCustomMcpServers, getRunVariables: () => getRunVariables("antigravity") }),
    agentToolsBridge,
  }
}

function createPeerMessenger(
  store: PeerStoreView,
  agent: () => PeerAgentView,
  globalInbound: () => PeerInboundMode,
): PeerMessenger {
  const infoOf = (chat: ChatRecord): PeerChatInfo => ({
    chatId: chat.id,
    title: chat.title,
    projectId: chat.projectId,
    projectTitle: store.getProject(chat.projectId)?.title ?? "",
    provider: chat.provider,
    peerInbound: chat.peerInbound ?? null,
    archived: chat.archivedAt !== undefined,
    lastActiveAt: chat.updatedAt,
  })
  return new PeerMessenger({
    listChats: () => [...store.state.chatsById.values()].filter((chat) => chat.deletedAt === undefined).map(infoOf),
    getChat: (chatId) => {
      const chat = store.getChat(chatId)
      return chat ? infoOf(chat) : null
    },
    activeStatuses: () => agent().getActiveStatuses(),
    queuedMessages: (chatId) => store.getQueuedMessages(chatId),
    globalInbound,
    enqueue: async (chatId, content, origin) => (await agent().enqueueMessage(chatId, content, [], { origin })).id,
    startNextQueued: async (chatId) => {
      await agent().maybeStartNextQueuedMessage(chatId)
    },
    injectMidTurn: (chatId, queuedMessageId) => agent().midTurnDelivery.injectQueuedMessage(chatId, queuedMessageId),
    deliverToRun: (chatId, runId, content, origin) =>
      Promise.resolve(agent().getSubagentOrchestrator().deliverToRun(chatId, runId, content, origin)),
    whileBlocked: (runId, work) => agent().runs.whileBlocked(runId, work),
    after: (delayMs, run) => {
      const timer = setTimeout(run, delayMs)
      return () => clearTimeout(timer)
    },
    now: Date.now,
    newId: randomUUID,
  })
}
