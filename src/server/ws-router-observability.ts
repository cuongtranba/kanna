import type { ClientCommand, ServerEnvelope } from "#shared/protocol.ts"
import type { WorkflowRegistry } from "#server/workflow-registry.ts"
import type { SubagentTranscriptRegistry } from "#server/subagent-transcript-registry.ts"
import type { EventStore } from "#server/event-store.ts"
import { deriveImportedSubagentsDir } from "#server/imported-subagents-dir.ts"
import { ackResult } from "#server/ws-router-ack.ts"


export interface ObservabilityCommandDeps {
  workflowRegistry: Pick<WorkflowRegistry, "getRun" | "getAgentTranscript"> | undefined
  subagentTranscriptRegistry: Pick<SubagentTranscriptRegistry, "has" | "register" | "getAgentTranscript"> | undefined
  store: Pick<EventStore, "getChat" | "getProject" | "getSubagentRunEntriesPage">
  send: (envelope: ServerEnvelope) => void
  homeDir?: string
}

function ensureSubagentDirRegistered(
  registry: Pick<SubagentTranscriptRegistry, "has" | "register">,
  { store, homeDir }: ObservabilityCommandDeps,
  chatId: string,
): void {
  if (registry.has(chatId)) return
  const chat = store.getChat(chatId)
  const token = chat?.sessionTokensByProvider.claude
  if (!chat || !token) return
  const project = store.getProject(chat.projectId)
  if (!project) return
  registry.register(chatId, deriveImportedSubagentsDir({ cwd: project.localPath, claudeSessionToken: token, homeDir }))
}


export async function handleObservabilityCommand(
  deps: ObservabilityCommandDeps,
  command: ClientCommand,
  id: string,
): Promise<boolean> {
  const { workflowRegistry, subagentTranscriptRegistry, store, send } = deps

  switch (command.type) {
    case "workflows.getRun": {
      const run = workflowRegistry?.getRun(command.chatId, command.runId) ?? null
      send(ackResult(id, command, run))
      return true
    }
    case "workflows.getAgentTranscript": {
      const entries = workflowRegistry?.getAgentTranscript(command.chatId, command.runId, command.agentId) ?? []
      send(ackResult(id, command, entries))
      return true
    }
    case "subagents.getRun": {
      if (subagentTranscriptRegistry) ensureSubagentDirRegistered(subagentTranscriptRegistry, deps, command.chatId)
      const entries = subagentTranscriptRegistry?.getAgentTranscript(command.chatId, command.agentId) ?? []
      send(ackResult(id, command, entries))
      return true
    }
    case "subagentRun.getEntries": {
      send(ackResult(id, command, store.getSubagentRunEntriesPage(command.chatId, command.runId, command)))
      return true
    }
    default:
      return false
  }
}
