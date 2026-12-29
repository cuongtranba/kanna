import type { MemoryScope } from "#shared/memory/vocabulary.ts"
import type { ClientCommand, ServerEnvelope } from "#shared/protocol.ts"
import type { MemoryRuntime } from "#server/memory/memory-boot.ts"
import { GLOBAL_MEMORY, type MemoryStoreRef } from "#server/memory/memory-store.ts"
import { ackResult, commandHandler } from "#server/ws-router-ack.ts"

interface MemoryCommandContext {
  memory: Pick<MemoryRuntime, "access" | "passes">
  send: (envelope: ServerEnvelope) => void
}

function refOf(command: { scope: MemoryScope; projectId?: string }): MemoryStoreRef {
  if (command.scope === "global") return GLOBAL_MEMORY
  if (!command.projectId) throw new Error("A project memory command needs a projectId")
  return { scope: "project", projectId: command.projectId }
}

const handle = commandHandler<MemoryCommandContext>({
  "memory.list": async ({ memory, send }, command, id) => {
    send(ackResult(id, command, { notes: await memory.access.store.list(refOf(command)) }))
  },
  "memory.save": async ({ memory, send }, command, id) => {
    const outcome = await memory.access.store.save(refOf(command), command.note)
    if (!outcome.ok) throw new Error(outcome.error)
    send(ackResult(id, command))
  },
  "memory.forget": async ({ memory, send }, command, id) => {
    if (!(await memory.access.store.forget(refOf(command), command.name))) {
      throw new Error(`No ${command.scope} memory is named "${command.name}"`)
    }
    send(ackResult(id, command))
  },
  "memory.dream": async ({ memory, send }, command, id) => {
    const outcome = await memory.passes.dream(refOf(command))
    if (outcome === null) throw new Error("The model did not return a usable consolidation. Nothing was changed.")
    send(ackResult(id, command, outcome))
  },
})

export async function handleMemoryCommand(
  memory: MemoryCommandContext["memory"] | undefined,
  send: MemoryCommandContext["send"],
  command: ClientCommand,
  id: string,
): Promise<boolean> {
  if (!command.type.startsWith("memory.")) return false
  if (!memory) throw new Error("Memory is not available on this server.")
  return handle({ memory, send }, command, id)
}
