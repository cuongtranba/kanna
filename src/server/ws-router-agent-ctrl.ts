import type { ClientCommand, ServerEnvelope } from "#shared/protocol.ts"
import type { AgentCoordinator } from "#server/agent-coordinator.ts"
import type { TunnelGateway } from "#server/cloudflare-tunnel/gateway.ts"
import { ackResult, commandHandler } from "#server/ws-router-ack.ts"


export type AgentCtrlAgentDep = Pick<
  AgentCoordinator,
  "acceptAutoContinue" | "rescheduleAutoContinue" | "fireAutoContinue" | "cancelAutoContinue" | "runCronCommand"
>

export type TunnelGatewayDep = Pick<TunnelGateway, "accept" | "stop" | "retry">

export interface AgentCtrlCommandDeps {
  agent: AgentCtrlAgentDep
  tunnelGateway: TunnelGatewayDep | undefined
  send: (envelope: ServerEnvelope) => void
  broadcastChatAndSidebar: (chatId: string) => Promise<void>
}


async function setCronJobState(
  { agent, send, broadcastChatAndSidebar }: AgentCtrlCommandDeps,
  command: Extract<ClientCommand, { type: "cron.remove" | "cron.pause" | "cron.resume" }>,
  id: string,
) {
  let sub: "remove" | "pause" | "resume" = "resume"
  if (command.type === "cron.remove") sub = "remove"
  else if (command.type === "cron.pause") sub = "pause"
  await agent.runCronCommand(command.chatId, {
    ok: true,
    command: { sub, jobId: command.jobId },
  })
  send(ackResult(id, command))
  await broadcastChatAndSidebar(command.chatId)
}

export const handleAgentCtrlCommand = commandHandler<AgentCtrlCommandDeps>({
  "autoContinue.accept": async ({ agent, send, broadcastChatAndSidebar }, command, id) => {
    await agent.acceptAutoContinue(command.chatId, command.scheduleId, command.scheduledAt)
    send(ackResult(id, command))
    await broadcastChatAndSidebar(command.chatId)
  },
  "autoContinue.reschedule": async ({ agent, send, broadcastChatAndSidebar }, command, id) => {
    await agent.rescheduleAutoContinue(command.chatId, command.scheduleId, command.scheduledAt)
    send(ackResult(id, command))
    await broadcastChatAndSidebar(command.chatId)
  },
  "autoContinue.resumeNow": async ({ agent, send, broadcastChatAndSidebar }, command, id) => {
    await agent.fireAutoContinue(command.chatId, command.scheduleId)
    send(ackResult(id, command))
    await broadcastChatAndSidebar(command.chatId)
  },
  "autoContinue.cancel": async ({ agent, send, broadcastChatAndSidebar }, command, id) => {
    await agent.cancelAutoContinue(command.chatId, command.scheduleId, "user")
    send(ackResult(id, command))
    await broadcastChatAndSidebar(command.chatId)
  },
  "cron.remove": setCronJobState,
  "cron.pause": setCronJobState,
  "cron.resume": setCronJobState,
  "cron.update": async ({ agent, send, broadcastChatAndSidebar }, command, id) => {
    await agent.runCronCommand(command.chatId, {
      ok: true,
      command: { sub: "update", jobId: command.jobId, patch: command.patch },
    })
    send(ackResult(id, command))
    await broadcastChatAndSidebar(command.chatId)
  },
  "tunnel.accept": async ({ tunnelGateway, send, broadcastChatAndSidebar }, command, id) => {
    if (tunnelGateway) {
      await tunnelGateway.accept(command.chatId, command.tunnelId)
    }
    send(ackResult(id, command))
    await broadcastChatAndSidebar(command.chatId)
  },
  "tunnel.stop": async ({ tunnelGateway, send, broadcastChatAndSidebar }, command, id) => {
    if (tunnelGateway) {
      await tunnelGateway.stop(command.chatId, command.tunnelId)
    }
    send(ackResult(id, command))
    await broadcastChatAndSidebar(command.chatId)
  },
  "tunnel.retry": async ({ tunnelGateway, send, broadcastChatAndSidebar }, command, id) => {
    if (tunnelGateway) {
      await tunnelGateway.retry(command.chatId, command.tunnelId)
    }
    send(ackResult(id, command))
    await broadcastChatAndSidebar(command.chatId)
  },
})
