import type { ClientCommand, ServerEnvelope } from "#shared/protocol.ts"
import type { ProjectRouter } from "#server/project-router.ts"
import { ackResult } from "#server/ws-router-ack.ts"

export async function handleProjectRouteCommand(
  projectRouter: Pick<ProjectRouter, "route"> | undefined,
  send: (envelope: ServerEnvelope) => void,
  command: ClientCommand,
  id: string,
): Promise<boolean> {
  if (command.type !== "project.route") return false
  send(ackResult(id, command, await projectRouter?.route(command.message) ?? { sure: false, projectIds: [] }))
  return true
}
