import { z } from "zod"
import {
  MEMORY_CONTENT_MAX_CHARS,
  MEMORY_DESCRIPTION_MAX_CHARS,
  MEMORY_NAME_MAX_CHARS,
  MEMORY_SCOPES,
  MEMORY_SEARCH_MAX_LIMIT,
  MEMORY_TYPES,
} from "#shared/memory/vocabulary.ts"

export const memoryTypeSchema = z.enum(MEMORY_TYPES)

export const memoryScopeSchema = z.enum(MEMORY_SCOPES)

export const memoryNameSchema = z
  .string()
  .max(MEMORY_NAME_MAX_CHARS)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "use lower-case letters, digits and single dashes, such as testing-policy")

const memoryDescriptionSchema = z
  .string()
  .trim()
  .min(1)
  .max(MEMORY_DESCRIPTION_MAX_CHARS)
  .refine((text) => !/[\r\n]/.test(text), "keep the description on one line")

const memoryContentSchema = z.string().trim().min(1).max(MEMORY_CONTENT_MAX_CHARS)

export const memoryDraftSchema = z.object({
  name: memoryNameSchema,
  description: memoryDescriptionSchema,
  type: memoryTypeSchema,
  content: memoryContentSchema,
})

export const memoryRecordSchema = memoryDraftSchema.extend({ updatedAt: z.number() })

export const memoryEntrySchema = memoryRecordSchema.extend({ scope: memoryScopeSchema })

const scopeField = memoryScopeSchema.describe(
  "project: this chat's project only. global: the user, across every project.",
)

export const memorySaveInputShape = {
  scope: scopeField,
  name: memoryNameSchema.describe("Short kebab-case slug. Saving to an existing name replaces that note."),
  description: memoryDescriptionSchema.describe(
    "One specific line. It is all a future chat sees before deciding to read the note.",
  ),
  type: memoryTypeSchema.describe(
    "user: who the user is. feedback: how they want you to work. project: context behind the work. reference: where to find things outside the repository.",
  ),
  content: memoryContentSchema.describe(
    "The note in markdown. For feedback and project notes, include the reason and use absolute dates.",
  ),
}

export const memorySaveInputSchema = z.object(memorySaveInputShape)

export const memoryRefInputShape = {
  scope: scopeField,
  name: memoryNameSchema.describe("The note's name as the memory list shows it."),
}

export const memoryRefInputSchema = z.object(memoryRefInputShape)

export const memorySearchInputShape = {
  query: z.string().trim().min(1).describe("Keywords to look for in note names, descriptions and bodies."),
  limit: z.number().int().min(1).max(MEMORY_SEARCH_MAX_LIMIT).optional().describe("Most notes to return."),
}

export const memorySearchInputSchema = z.object(memorySearchInputShape)

export const MEMORY_SAVE_DESCRIPTION =
  "Save a note that future chats will see. Use it when the user asks you to remember something, or when you learn "
  + "something durable that the code, git history and instruction files do not already say. Never save a secret or "
  + "credential; save where it is kept instead."

export const MEMORY_FORGET_DESCRIPTION =
  "Delete a saved note. Use it when the user asks you to forget something, or when a note turned out to be wrong."

export const MEMORY_READ_DESCRIPTION =
  "Read one saved note in full. The memory list in your instructions shows only each note's name and description."

export const MEMORY_SEARCH_DESCRIPTION =
  "Find saved notes by keyword across the project and global stores. Returns the best matches as scope/name lines; read one in full with memory_read."
