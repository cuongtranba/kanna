import type { JsonObject } from "#shared/json.ts"
import {
  claudeTaskListId,
  type NativeTaskEvent,
  type NativeTaskPatch,
  type NativeTaskRow,
  type NativeTaskStatus,
} from "#shared/chat-tasks/types.ts"

export type NativeTaskAvailability = "live" | "cleared" | "missing"

export interface NativeTaskRecord {
  readonly nativeId: string
  readonly subject: string
  readonly description: string | null
  readonly activeForm: string | null
  readonly status: NativeTaskStatus
  readonly owner: string | null
  readonly blocks: readonly string[]
  readonly blockedBy: readonly string[]
  readonly metadata: JsonObject
  readonly availability: NativeTaskAvailability
  readonly lastRunId: string | null
  readonly createdAt: number
  readonly updatedAt: number
  readonly completedAt: number | null
}

export interface ChatTaskProjection {
  readonly listId: string
  readonly tasks: readonly NativeTaskRecord[]
  readonly observedAt: number | null
}

function union(base: readonly string[], add: readonly string[] | undefined): readonly string[] {
  if (!add || add.length === 0) return base
  return [...new Set([...base, ...add])]
}

function without(ids: readonly string[], id: string): readonly string[] {
  return ids.includes(id) ? ids.filter((entry) => entry !== id) : ids
}

function mergeMetadata(base: JsonObject, patch: JsonObject | undefined): JsonObject {
  if (!patch) return base
  const entries = new Map(Object.entries(base))
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) entries.delete(key)
    else entries.set(key, value)
  }
  return Object.fromEntries(entries)
}

function nextOwner(current: string | null, patched: string | undefined): string | null {
  if (patched === undefined) return current
  return patched.length > 0 ? patched : null
}

function completedAtFor(status: NativeTaskStatus, previous: number | null, at: number): number | null {
  if (status !== "completed") return null
  return previous ?? at
}

class NativeFold {
  private readonly tasks = new Map<string, NativeTaskRecord>()
  private readonly applied = new Set<string>()
  observedAt: number | null = null

  apply(event: NativeTaskEvent): void {
    if (event.type === "native_task_list_reset") {
      this.observedAt = event.timestamp
      this.clearAll()
      return
    }
    const key = `${event.sourceToolUseId}:${event.type}`
    if (this.applied.has(key)) return
    this.applied.add(key)
    this.observedAt = event.timestamp
    switch (event.type) {
      case "native_task_created":
        this.create(event)
        return
      case "native_task_updated":
        this.update(event.nativeId, event.patch, event.timestamp, event.runId)
        return
      case "native_task_deleted":
        this.remove(event.nativeId)
        return
      case "native_task_listed":
        this.reconcile(event.rows, event.timestamp, event.runId)
        return
      case "native_task_fetched":
        this.fetched(event)
    }
  }

  list(): readonly NativeTaskRecord[] {
    return [...this.tasks.values()]
  }

  private create(event: Extract<NativeTaskEvent, { type: "native_task_created" }>): void {
    if (this.tasks.has(event.nativeId)) return
    this.tasks.set(event.nativeId, {
      nativeId: event.nativeId,
      subject: event.subject,
      description: event.description ?? null,
      activeForm: event.activeForm ?? null,
      status: "pending",
      owner: null,
      blocks: [],
      blockedBy: [],
      metadata: event.metadata ?? {},
      availability: "live",
      lastRunId: event.runId,
      createdAt: event.timestamp,
      updatedAt: event.timestamp,
      completedAt: null,
    })
  }

  private update(nativeId: string, patch: NativeTaskPatch, at: number, runId: string | null): void {
    const task = this.tasks.get(nativeId)
    if (!task) return
    const status = patch.status ?? task.status
    this.tasks.set(nativeId, {
      ...task,
      subject: patch.subject ?? task.subject,
      description: patch.description ?? task.description,
      activeForm: patch.activeForm ?? task.activeForm,
      status,
      owner: nextOwner(task.owner, patch.owner),
      blocks: union(task.blocks, patch.addBlocks),
      blockedBy: union(task.blockedBy, patch.addBlockedBy),
      metadata: mergeMetadata(task.metadata, patch.metadata),
      availability: "live",
      lastRunId: runId ?? task.lastRunId,
      updatedAt: at,
      completedAt: completedAtFor(status, task.completedAt, at),
    })
    for (const target of patch.addBlocks ?? []) this.link(target, "blockedBy", nativeId)
    for (const target of patch.addBlockedBy ?? []) this.link(target, "blocks", nativeId)
  }

  private link(nativeId: string, field: "blocks" | "blockedBy", other: string): void {
    const task = this.tasks.get(nativeId)
    if (!task) return
    this.tasks.set(nativeId, { ...task, [field]: union(task[field], [other]) })
  }

  private remove(nativeId: string): void {
    if (!this.tasks.delete(nativeId)) return
    for (const [id, task] of this.tasks) {
      const blocks = without(task.blocks, nativeId)
      const blockedBy = without(task.blockedBy, nativeId)
      if (blocks !== task.blocks || blockedBy !== task.blockedBy) this.tasks.set(id, { ...task, blocks, blockedBy })
    }
  }

  private upsertRow(row: NativeTaskRow, at: number, runId: string | null, ownerListed: boolean): void {
    const task = this.tasks.get(row.nativeId)
    const listedOwner = row.owner !== undefined && row.owner.length > 0 ? row.owner : null
    this.tasks.set(row.nativeId, {
      nativeId: row.nativeId,
      subject: row.subject.length > 0 ? row.subject : (task?.subject ?? ""),
      description: task?.description ?? null,
      activeForm: task?.activeForm ?? null,
      status: row.status,
      owner: ownerListed ? listedOwner : (task?.owner ?? null),
      blocks: task?.blocks ?? [],
      blockedBy: row.blockedBy ?? task?.blockedBy ?? [],
      metadata: task?.metadata ?? {},
      availability: "live",
      lastRunId: runId ?? task?.lastRunId ?? null,
      createdAt: task?.createdAt ?? at,
      updatedAt: at,
      completedAt: completedAtFor(row.status, task?.completedAt ?? null, at),
    })
  }

  private clearAll(): void {
    for (const [id, task] of this.tasks) {
      if (task.availability !== "cleared") this.tasks.set(id, { ...task, availability: "cleared" })
    }
  }

  private markAbsent(nativeId: string): void {
    const task = this.tasks.get(nativeId)
    if (!task) return
    this.tasks.set(nativeId, { ...task, availability: task.status === "completed" ? "cleared" : "missing" })
  }

  private reconcile(rows: readonly NativeTaskRow[], at: number, runId: string | null): void {
    const listed = new Set(rows.map((row) => row.nativeId))
    for (const row of rows) this.upsertRow(row, at, runId, true)
    for (const id of [...this.tasks.keys()]) {
      if (!listed.has(id)) this.markAbsent(id)
    }
  }

  private fetched(event: Extract<NativeTaskEvent, { type: "native_task_fetched" }>): void {
    if (event.task === null) {
      this.markAbsent(event.nativeId)
      return
    }
    this.upsertRow(event.task, event.timestamp, event.runId, false)
    const task = this.tasks.get(event.nativeId)
    if (task) this.tasks.set(event.nativeId, { ...task, description: event.task.description, blocks: event.task.blocks })
  }
}

export function deriveChatTasks(chatId: string, events: readonly NativeTaskEvent[]): ChatTaskProjection {
  const listId = claudeTaskListId(chatId)
  const native = new NativeFold()
  for (const event of events) {
    if (event.listId === listId) native.apply(event)
  }
  return { listId, tasks: native.list(), observedAt: native.observedAt }
}

export function currentNativeTasks(projection: ChatTaskProjection): readonly NativeTaskRecord[] {
  return projection.tasks.filter((task) => task.availability !== "cleared")
}

export function isBlockedNativeTask(task: NativeTaskRecord, tasks: readonly NativeTaskRecord[]): boolean {
  if (task.blockedBy.length === 0) return false
  const byId = new Map(tasks.map((entry) => [entry.nativeId, entry]))
  return task.blockedBy.some((id) => {
    const blocker = byId.get(id)
    return blocker !== undefined && blocker.status !== "completed"
  })
}
