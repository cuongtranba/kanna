import { PROTOCOL_VERSION } from "#shared/types.ts"
import type { ClientCommand, CommandResult, NoResultClientCommand, ServerEnvelope } from "#shared/protocol.ts"

export function ackResult<C extends NoResultClientCommand>(id: string, command: C): ServerEnvelope
export function ackResult<C extends ClientCommand>(id: string, command: C, result: CommandResult<C>): ServerEnvelope
export function ackResult(id: string, _command: ClientCommand, result?: CommandResult<ClientCommand>): ServerEnvelope {
  return { v: PROTOCOL_VERSION, type: "ack", id, result }
}
