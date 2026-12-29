import type { z } from "zod"
import type { memoryDraftSchema, memoryEntrySchema, memoryRecordSchema } from "#shared/memory/memory.schema.ts"
import { MEMORY_INDEX_MAX_CHARS, MEMORY_SEARCH_TOOL, MEMORY_TYPES } from "#shared/memory/vocabulary.ts"

export type MemoryDraft = z.output<typeof memoryDraftSchema>

export type MemoryRecord = z.output<typeof memoryRecordSchema>

export type MemoryEntry = z.output<typeof memoryEntrySchema>

const FENCE = "---"

export function serializeMemory(record: MemoryRecord): string {
  return [
    FENCE,
    `name: ${record.name}`,
    `description: ${record.description}`,
    `type: ${record.type}`,
    `updated: ${new Date(record.updatedAt).toISOString()}`,
    FENCE,
    "",
    record.content.trim(),
    "",
  ].join("\n")
}

function frontmatterFields(lines: readonly string[]): Map<string, string> {
  const fields = new Map<string, string>()
  for (const line of lines) {
    const at = line.indexOf(":")
    if (at > 0) fields.set(line.slice(0, at).trim(), line.slice(at + 1).trim())
  }
  return fields
}

export function parseMemory(text: string): MemoryRecord | null {
  const lines = text.split(/\r?\n/)
  if (lines[0] !== FENCE) return null
  const end = lines.indexOf(FENCE, 1)
  if (end < 0) return null
  const fields = frontmatterFields(lines.slice(1, end))
  const name = fields.get("name")
  const description = fields.get("description")
  const type = MEMORY_TYPES.find((candidate) => candidate === fields.get("type"))
  const updatedAt = Date.parse(fields.get("updated") ?? "")
  const content = lines.slice(end + 1).join("\n").trim()
  if (!name || !description || type === undefined || !content || Number.isNaN(updatedAt)) return null
  return { name, description, type, content, updatedAt }
}

export function renderMemoryIndex(records: readonly MemoryRecord[], maxChars: number = MEMORY_INDEX_MAX_CHARS): string {
  const lines: string[] = []
  let used = 0
  for (const record of records) {
    const line = `- ${record.name} [${record.type}]: ${record.description}`
    if (used + line.length + 1 > maxChars) break
    lines.push(line)
    used += line.length + 1
  }
  const hidden = records.length - lines.length
  if (hidden > 0) lines.push(`(${hidden} more not shown; find them with ${MEMORY_SEARCH_TOOL})`)
  return lines.join("\n")
}

function wordsOf(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
}

const HEADLINE_WEIGHT = 3

interface IndexedMemory<T> {
  record: T
  headline: ReadonlySet<string>
  body: ReadonlySet<string>
}

export function rankMemories<T extends MemoryRecord>(records: readonly T[], query: string, limit: number): T[] {
  const terms = [...new Set(wordsOf(query))]
  const indexed: IndexedMemory<T>[] = records.map((record) => ({
    record,
    headline: new Set(wordsOf(`${record.name} ${record.description}`)),
    body: new Set(wordsOf(record.content)),
  }))
  const rarity = new Map(
    terms.map((term) => {
      const holders = indexed.filter((note) => note.headline.has(term) || note.body.has(term)).length
      return [term, holders === 0 ? 0 : Math.log(1 + indexed.length / holders)]
    }),
  )
  const scoreOf = (note: IndexedMemory<T>) =>
    terms.reduce(
      (score, term) =>
        score + (rarity.get(term) ?? 0) * ((note.headline.has(term) ? HEADLINE_WEIGHT : 0) + (note.body.has(term) ? 1 : 0)),
      0,
    )
  return indexed
    .map((note) => ({ record: note.record, score: scoreOf(note) }))
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score || b.record.updatedAt - a.record.updatedAt)
    .slice(0, limit)
    .map((hit) => hit.record)
}

const SECRET_SHAPES: readonly { label: string; pattern: RegExp }[] = [
  { label: "an Anthropic API key", pattern: /\bsk-ant-[A-Za-z0-9_-]{20,}/ },
  { label: "an API key", pattern: /\bsk-(?:proj-)?[A-Za-z0-9_-]{32,}/ },
  { label: "a GitHub token", pattern: /\bgh[pousr]_[A-Za-z0-9]{30,}/ },
  { label: "an AWS access key", pattern: /\bAKIA[0-9A-Z]{16}\b/ },
  { label: "a Slack token", pattern: /\bxox[abprs]-[A-Za-z0-9-]{10,}/ },
  { label: "a private key", pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { label: "a bearer token", pattern: /\bBearer\s+[A-Za-z0-9._~+/-]{24,}/ },
  {
    label: "a credential",
    pattern: /\b(?:password|passwd|secret|api[_-]?key|token)\s*[:=]\s*["']?(?=[^\s"']*\d)(?=[^\s"']*[A-Za-z])[A-Za-z0-9_+/=.-]{16,}/i,
  },
]

export function secretIn(text: string): string | null {
  return SECRET_SHAPES.find((shape) => shape.pattern.test(text))?.label ?? null
}
