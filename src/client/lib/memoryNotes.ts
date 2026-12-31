import type { MemoryDraft } from "#shared/memory/document.ts"
import { memoryDraftSchema } from "#shared/memory/memory.schema.ts"
import type { MemoryScope, MemoryType } from "#shared/memory/vocabulary.ts"

const GLOBAL_STORE_KEY = "global"

export interface MemoryStoreParams {
  scope: MemoryScope
  projectId?: string
}

export function memoryStoreParams(projectId: string | null): MemoryStoreParams {
  return projectId === null ? { scope: "global" } : { scope: "project", projectId }
}

export function memoryStoreKey(projectId: string | null): string {
  return projectId === null ? GLOBAL_STORE_KEY : `project:${projectId}`
}

const TYPE_LABELS: Record<MemoryType, string> = {
  user: "About you",
  feedback: "Feedback",
  project: "Project",
  reference: "Reference",
}

export function memoryTypeLabel(type: MemoryType): string {
  return TYPE_LABELS[type]
}

const FIELD_LABELS: Record<keyof MemoryDraft, string> = {
  name: "Name",
  description: "Description",
  type: "Type",
  content: "Content",
}

function isDraftField(key: PropertyKey | undefined): key is keyof MemoryDraft {
  return typeof key === "string" && key in FIELD_LABELS
}

export type MemoryDraftCheck = { ok: true; note: MemoryDraft } | { ok: false; error: string }

export function checkMemoryDraft(draft: MemoryDraft): MemoryDraftCheck {
  const parsed = memoryDraftSchema.safeParse(draft)
  if (parsed.success) return { ok: true, note: parsed.data }
  const issue = parsed.error.issues[0]
  const field = issue?.path[0]
  const message = issue?.message ?? "The note is not valid."
  return { ok: false, error: isDraftField(field) ? `${FIELD_LABELS[field]}: ${message}` : message }
}

export function formatDreamOutcome(outcome: { saved: number; forgotten: number }): string {
  return `${outcome.saved} saved, ${outcome.forgotten} removed`
}

const NOTE_SIZE_FORMAT = new Intl.NumberFormat("en-US")

export function formatNoteSize(content: string): string {
  const count = content.length
  return `${NOTE_SIZE_FORMAT.format(count)} ${count === 1 ? "character" : "characters"}`
}
