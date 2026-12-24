import { PROTOCOL_VERSION } from "#shared/types.ts"
import type { ClientCommand, CommandResult, NoResultClientCommand, ServerEnvelope } from "#shared/protocol.ts"

export function ackResult<C extends NoResultClientCommand>(id: string, command: C): ServerEnvelope
export function ackResult<C extends ClientCommand>(id: string, command: C, result: CommandResult<C>): ServerEnvelope
export function ackResult(id: string, _command: ClientCommand, result?: CommandResult<ClientCommand>): ServerEnvelope {
  return { v: PROTOCOL_VERSION, type: "ack", id, result }
}

type CommandOfType = { [C in ClientCommand as C["type"]]: C }

export type CommandHandlers<Deps> = {
  readonly [T in keyof CommandOfType]?: (deps: Deps, command: CommandOfType[T], id: string) => Promise<void> | void
}

export function commandHandler<Deps>(handlers: CommandHandlers<Deps>) {
  async function run<T extends keyof CommandOfType>(deps: Deps, type: T, command: CommandOfType[T], id: string): Promise<boolean> {
    const handle = Object.hasOwn(handlers, type) ? handlers[type] : undefined
    if (!handle) return false
    await handle(deps, command, id)
    return true
  }
  return (deps: Deps, command: ClientCommand, id: string): Promise<boolean> => run(deps, command.type, command, id)
}
