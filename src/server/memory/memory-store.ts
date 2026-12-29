import { z } from "zod"
import { memoryDraftSchema, memoryNameSchema } from "#shared/memory/memory.schema.ts"
import {
  parseMemory,
  rankMemories,
  secretIn,
  serializeMemory,
  type MemoryEntry,
  type MemoryRecord,
} from "#shared/memory/document.ts"
import { MEMORY_STORE_MAX_NOTES } from "#shared/memory/vocabulary.ts"
import { safeJsonParse, type JsonValue } from "#shared/json.ts"

export interface MemoryFiles {
  list(dir: string): Promise<string[]>
  read(dir: string, file: string): Promise<string | null>
  write(dir: string, file: string, text: string): Promise<void>
  remove(dir: string, file: string): Promise<boolean>
}

export type MemoryStoreRef = { scope: "global" } | { scope: "project"; projectId: string }

export type MemorySaveOutcome = { ok: true; replaced: boolean } | { ok: false; error: string }

export const GLOBAL_MEMORY: MemoryStoreRef = { scope: "global" }

const NOTE_SUFFIX = ".md"
const PROJECT_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/

function dirOf(ref: MemoryStoreRef): string {
  if (ref.scope === "global") return "global"
  if (!PROJECT_ID_PATTERN.test(ref.projectId)) throw new Error("memory: project id is not a safe folder name")
  return `projects/${ref.projectId}`
}

function fileOf(name: string): string | null {
  return memoryNameSchema.safeParse(name).success ? `${name}${NOTE_SUFFIX}` : null
}

export class MemoryStore {
  constructor(
    private readonly files: MemoryFiles,
    private readonly now: () => number = Date.now,
  ) {}

  async list(ref: MemoryStoreRef): Promise<MemoryRecord[]> {
    const dir = dirOf(ref)
    const names = (await this.files.list(dir)).filter((file) => file.endsWith(NOTE_SUFFIX))
    const loaded = await Promise.all(names.map((file) => this.load(dir, file)))
    return loaded
      .filter((record) => record !== null)
      .sort((a, b) => b.updatedAt - a.updatedAt || a.name.localeCompare(b.name))
      .slice(0, MEMORY_STORE_MAX_NOTES)
  }

  async read(ref: MemoryStoreRef, name: string): Promise<MemoryRecord | null> {
    const file = fileOf(name)
    return file === null ? null : this.load(dirOf(ref), file)
  }

  async save<T>(ref: MemoryStoreRef, draft: T): Promise<MemorySaveOutcome> {
    const parsed = memoryDraftSchema.safeParse(draft)
    if (!parsed.success) return { ok: false, error: z.prettifyError(parsed.error) }
    const note = parsed.data
    const secret = secretIn(`${note.description}\n${note.content}`)
    if (secret !== null) {
      return { ok: false, error: `Not saved: the note looks like it holds ${secret}. Save where the secret is kept, not its value.` }
    }
    const dir = dirOf(ref)
    const file = `${note.name}${NOTE_SUFFIX}`
    const replaced = (await this.files.read(dir, file)) !== null
    if (!replaced && (await this.list(ref)).length >= MEMORY_STORE_MAX_NOTES) {
      return { ok: false, error: `Not saved: this store already holds ${MEMORY_STORE_MAX_NOTES} notes. Update or forget one first.` }
    }
    await this.files.write(dir, file, serializeMemory({ ...note, updatedAt: this.now() }))
    return { ok: true, replaced }
  }

  async forget(ref: MemoryStoreRef, name: string): Promise<boolean> {
    const file = fileOf(name)
    return file === null ? false : this.files.remove(dirOf(ref), file)
  }

  async search(refs: readonly MemoryStoreRef[], query: string, limit: number): Promise<MemoryEntry[]> {
    const groups = await Promise.all(
      refs.map(async (ref) => (await this.list(ref)).map((record) => ({ ...record, scope: ref.scope }))),
    )
    return rankMemories(groups.flat(), query, limit)
  }

  async readState(ref: MemoryStoreRef, key: string): Promise<JsonValue | null> {
    const text = await this.files.read(dirOf(ref), stateFile(key))
    return text === null ? null : safeJsonParse(text)
  }

  async writeState(ref: MemoryStoreRef, key: string, state: JsonValue): Promise<void> {
    await this.files.write(dirOf(ref), stateFile(key), JSON.stringify(state))
  }

  async projectIds(): Promise<string[]> {
    return (await this.files.list("projects")).filter((entry) => PROJECT_ID_PATTERN.test(entry))
  }

  private async load(dir: string, file: string): Promise<MemoryRecord | null> {
    const text = await this.files.read(dir, file)
    if (text === null) return null
    const record = parseMemory(text)
    return record !== null && `${record.name}${NOTE_SUFFIX}` === file ? record : null
  }
}

function stateFile(key: string): string {
  return `.${key}.json`
}
