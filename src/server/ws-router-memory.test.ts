import { describe, expect, test } from "vite-plus/test"
import type { z } from "zod"
import { COMMAND_REGISTRY } from "#shared/commands/index.ts"
import type { ClientCommand, ServerEnvelope } from "#shared/protocol.ts"
import { MEMORY_SETTINGS_DEFAULTS } from "#shared/settings/memory.ts"
import { startMemory } from "#server/memory/memory-boot.ts"
import { createInMemoryMemoryFiles } from "#server/memory/test-helpers/in-memory-memory-files.ts"
import { handleMemoryCommand } from "#server/ws-router-memory.ts"

const NOTE = { name: "package-manager", description: "This repository uses pnpm", type: "feedback", content: "Use pnpm." } as const

function resultSchemaOf(type: ClientCommand["type"]): z.ZodType | undefined {
  return COMMAND_REGISTRY.find((candidate) => candidate.type === type)?.result
}

function memoryOverFiles() {
  return startMemory({
    appSettings: { getSnapshot: () => ({ memory: MEMORY_SETTINGS_DEFAULTS }) },
    store: { dataDir: "/unused", getChat: () => null, getRecentRawEntries: () => [] },
    env: {},
    files: createInMemoryMemoryFiles(),
    model: async (request) => request.parse({ save: [], forget: ["no-npm"] }),
  })
}

async function run(memory: ReturnType<typeof memoryOverFiles>, command: ClientCommand): Promise<ServerEnvelope> {
  const sent: ServerEnvelope[] = []
  expect(await handleMemoryCommand(memory, (envelope) => { sent.push(envelope) }, command, "request-1")).toBe(true)
  const [reply] = sent
  if (!reply) throw new Error("the handler claimed the command but sent nothing")
  expect(resultSchemaOf(command.type)?.safeParse(reply.type === "ack" ? reply.result : null).success).toBe(true)
  return reply
}

describe("memory commands", () => {
  test("a note saved from Settings is listed for its project only, and gone after it is deleted", async () => {
    const memory = memoryOverFiles()

    await run(memory, { type: "memory.save", scope: "project", projectId: "project-a", note: NOTE })

    expect(await run(memory, { type: "memory.list", scope: "project", projectId: "project-a" })).toMatchObject({
      result: { notes: [NOTE] },
    })
    expect(await run(memory, { type: "memory.list", scope: "global" })).toMatchObject({ result: { notes: [] } })

    await run(memory, { type: "memory.forget", scope: "project", projectId: "project-a", name: "package-manager" })

    expect(await run(memory, { type: "memory.list", scope: "project", projectId: "project-a" })).toMatchObject({
      result: { notes: [] },
    })
  })

  test("a note holding a credential is refused with the reason, and nothing is stored", async () => {
    const memory = memoryOverFiles()
    const secret = { ...NOTE, content: "The deploy password=hunter2-hunter2-hunter2" }

    await expect(run(memory, { type: "memory.save", scope: "global", note: secret })).rejects.toThrow("Not saved")
    expect(await memory.access.store.list({ scope: "global" })).toEqual([])
  })

  test("consolidating by hand reports how many notes it changed", async () => {
    const memory = memoryOverFiles()
    await run(memory, { type: "memory.save", scope: "global", note: NOTE })
    await run(memory, { type: "memory.save", scope: "global", note: { ...NOTE, name: "no-npm" } })

    expect(await run(memory, { type: "memory.dream", scope: "global" })).toMatchObject({ result: { saved: 0, forgotten: 1 } })
  })

  test("a project command without a project is rejected instead of touching another store", async () => {
    await expect(run(memoryOverFiles(), { type: "memory.list", scope: "project" })).rejects.toThrow("projectId")
  })

  test("a command of another family is left to the other handlers", async () => {
    expect(await handleMemoryCommand(memoryOverFiles(), () => {}, { type: "plugins.list" }, "request-1")).toBe(false)
  })
})
