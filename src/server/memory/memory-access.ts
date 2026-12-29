import { z } from "zod"
import { renderMemoryIndex, serializeMemory } from "#shared/memory/document.ts"
import {
  memoryRefInputSchema,
  memorySaveInputSchema,
  memorySearchInputSchema,
} from "#shared/memory/memory.schema.ts"
import type { MemoryPromptAccess, MemoryPromptOptions } from "#shared/memory/prompt.ts"
import {
  MEMORY_FORGET_TOOL,
  MEMORY_READ_TOOL,
  MEMORY_READ_TOOLS,
  MEMORY_SAVE_TOOL,
  MEMORY_SEARCH_DEFAULT_LIMIT,
  MEMORY_WRITE_TOOLS,
  type MemoryScope,
} from "#shared/memory/vocabulary.ts"
import type { MemorySettings } from "#shared/settings/memory.ts"
import { GLOBAL_MEMORY, type MemoryStore, type MemoryStoreRef } from "#server/memory/memory-store.ts"

export interface MemoryToolContext {
  projectId: string | null
  writable: boolean
}

export interface MemoryToolOutcome {
  text: string
  isError: boolean
}

export interface MemoryAccess {
  readonly store: MemoryStore
  settings(): MemorySettings
  enabled(): boolean
  prompt(projectId: string | null, access: MemoryPromptAccess): Promise<MemoryPromptOptions | undefined>
  call<T>(context: MemoryToolContext, tool: string, args: T): Promise<MemoryToolOutcome | null>
}

export interface MemoryAccessDeps {
  store: MemoryStore
  settings: () => MemorySettings
  disabledByEnv: boolean
}

const MEMORY_OFF = "Memory is turned off in Kanna's settings."
const READ_ONLY = "This run can read memory but not change it."
const NO_PROJECT = "This chat has no project, so it has no project memory. Use the global store."

function done(text: string): MemoryToolOutcome {
  return { text, isError: false }
}

function refused(text: string): MemoryToolOutcome {
  return { text, isError: true }
}

function invalid(error: z.ZodError): MemoryToolOutcome {
  return refused(`Invalid arguments: ${z.prettifyError(error)}`)
}

function refOf(context: MemoryToolContext, scope: MemoryScope): MemoryStoreRef | null {
  if (scope === "global") return GLOBAL_MEMORY
  return context.projectId === null ? null : { scope: "project", projectId: context.projectId }
}

function readableRefs(context: MemoryToolContext): MemoryStoreRef[] {
  const project = refOf(context, "project")
  return project === null ? [GLOBAL_MEMORY] : [project, GLOBAL_MEMORY]
}

function isMemoryTool(tool: string, names: readonly string[]): boolean {
  return names.includes(tool)
}

export function createMemoryAccess(deps: MemoryAccessDeps): MemoryAccess {
  const { store } = deps
  const enabled = () => !deps.disabledByEnv && deps.settings().enabled

  async function save<T>(context: MemoryToolContext, args: T): Promise<MemoryToolOutcome> {
    const parsed = memorySaveInputSchema.safeParse(args)
    if (!parsed.success) return invalid(parsed.error)
    const { scope, ...draft } = parsed.data
    const ref = refOf(context, scope)
    if (ref === null) return refused(NO_PROJECT)
    const outcome = await store.save(ref, draft)
    if (!outcome.ok) return refused(outcome.error)
    return done(`${outcome.replaced ? "Updated" : "Saved"} ${scope} memory "${draft.name}".`)
  }

  async function forget<T>(context: MemoryToolContext, args: T): Promise<MemoryToolOutcome> {
    const parsed = memoryRefInputSchema.safeParse(args)
    if (!parsed.success) return invalid(parsed.error)
    const { scope, name } = parsed.data
    const ref = refOf(context, scope)
    if (ref === null) return refused(NO_PROJECT)
    return (await store.forget(ref, name))
      ? done(`Forgot ${scope} memory "${name}".`)
      : refused(`No ${scope} memory is named "${name}".`)
  }

  async function read<T>(context: MemoryToolContext, args: T): Promise<MemoryToolOutcome> {
    const parsed = memoryRefInputSchema.safeParse(args)
    if (!parsed.success) return invalid(parsed.error)
    const { scope, name } = parsed.data
    const ref = refOf(context, scope)
    if (ref === null) return refused(NO_PROJECT)
    const record = await store.read(ref, name)
    return record === null ? refused(`No ${scope} memory is named "${name}".`) : done(serializeMemory(record))
  }

  async function search<T>(context: MemoryToolContext, args: T): Promise<MemoryToolOutcome> {
    const parsed = memorySearchInputSchema.safeParse(args)
    if (!parsed.success) return invalid(parsed.error)
    const { query, limit } = parsed.data
    const found = await store.search(readableRefs(context), query, limit ?? MEMORY_SEARCH_DEFAULT_LIMIT)
    if (found.length === 0) return done("No memory matches.")
    return done(found.map((entry) => `- ${entry.scope}/${entry.name} [${entry.type}]: ${entry.description}`).join("\n"))
  }

  return {
    store,
    settings: deps.settings,
    enabled,
    async prompt(projectId, access) {
      if (!enabled()) return undefined
      const [projectNotes, globalNotes] = await Promise.all([
        projectId === null ? null : store.list({ scope: "project", projectId }),
        store.list(GLOBAL_MEMORY),
      ])
      return {
        projectIndex: projectNotes === null ? null : renderMemoryIndex(projectNotes),
        globalIndex: renderMemoryIndex(globalNotes),
        access,
      }
    },
    async call(context, tool, args) {
      const writes = isMemoryTool(tool, MEMORY_WRITE_TOOLS)
      if (!writes && !isMemoryTool(tool, MEMORY_READ_TOOLS)) return null
      if (!enabled()) return refused(MEMORY_OFF)
      if (writes && !context.writable) return refused(READ_ONLY)
      if (tool === MEMORY_SAVE_TOOL) return save(context, args)
      if (tool === MEMORY_FORGET_TOOL) return forget(context, args)
      if (tool === MEMORY_READ_TOOL) return read(context, args)
      return search(context, args)
    },
  }
}
