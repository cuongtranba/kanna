import { z } from "zod"
import { defineCommand, defineCommands, noResult, REMOTE_ALLOWED } from "#shared/commands/define.ts"
import { memoryDraftSchema, memoryNameSchema, memoryRecordSchema, memoryScopeSchema } from "#shared/memory/memory.schema.ts"

const storeParams = {
  scope: memoryScopeSchema,
  projectId: z.string().optional().describe("The project whose notes are meant. Required when scope is project."),
}

export const memoryListResultSchema = z.object({ notes: z.array(memoryRecordSchema) })

export const memoryDreamResultSchema = z.object({ saved: z.number(), forgotten: z.number() })

export const memoryCommands = defineCommands(
  defineCommand("memory.list", {
    params: z.object(storeParams),
    result: memoryListResultSchema,
    summary: "List the memory notes of one project or of the global store, newest first.",
    risk: "read",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("memory.save", {
    params: z.object({ ...storeParams, note: memoryDraftSchema }),
    result: noResult,
    summary: "Create a memory note, or replace the note of the same name.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("memory.forget", {
    params: z.object({ ...storeParams, name: memoryNameSchema }),
    result: noResult,
    summary: "Delete one memory note.",
    risk: "destructive",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("memory.dream", {
    params: z.object(storeParams),
    result: memoryDreamResultSchema,
    summary: "Consolidate one memory store now: merge duplicates and drop stale notes with a background model call.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
)
