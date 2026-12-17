import { isJsonObject, type JsonObject, type JsonValue } from "#shared/json.ts"
import { isTaskStatus, type NormalizedToolCall } from "#shared/tool-call-types.ts"
import {
  CHAT_TASK_EVENT_VERSION,
  type NativeTaskDetail,
  type NativeTaskEvent,
  type NativeTaskPatch,
  type NativeTaskRow,
} from "#shared/chat-tasks/types.ts"

export const OBSERVED_NATIVE_TOOL_KINDS: ReadonlySet<NormalizedToolCall["toolKind"]> = new Set<NormalizedToolCall["toolKind"]>([
  "task_create",
  "task_update",
  "task_get",
  "task_list",
])

export interface NativeTaskObservation {
  readonly chatId: string
  readonly listId: string
  readonly timestamp: number
  readonly tool: NormalizedToolCall
  readonly structured: JsonValue | null
  readonly text: string
  readonly isError: boolean
  readonly toolUseId: string
  readonly runId: string | null
}

const CREATED_TASK_TEXT = /^Task #(\S+) created successfully/
const UPDATED_TASK_TEXT = /^Updated task #(\S+)/

function readString(bag: JsonObject, key: string): string | null {
  const value = bag[key]
  return typeof value === "string" ? value : null
}

function readIds(bag: JsonObject, key: string): readonly string[] {
  const value = bag[key]
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : []
}

function base(o: NativeTaskObservation): {
  v: typeof CHAT_TASK_EVENT_VERSION
  timestamp: number
  chatId: string
  listId: string
  sourceToolUseId: string
  runId: string | null
} {
  return {
    v: CHAT_TASK_EVENT_VERSION,
    timestamp: o.timestamp,
    chatId: o.chatId,
    listId: o.listId,
    sourceToolUseId: o.toolUseId,
    runId: o.runId,
  }
}

function createdTask(o: NativeTaskObservation): { id: string; subject: string | null; description: string | null } | null {
  if (isJsonObject(o.structured) && isJsonObject(o.structured.task)) {
    const id = readString(o.structured.task, "id")
    if (id === null || id.length === 0) return null
    return { id, subject: readString(o.structured.task, "subject"), description: readString(o.structured.task, "description") }
  }
  const id = CREATED_TASK_TEXT.exec(o.text)?.[1]
  return id === undefined ? null : { id, subject: null, description: null }
}

function observeCreate(o: NativeTaskObservation): readonly NativeTaskEvent[] {
  if (o.tool.toolKind !== "task_create") return []
  const created = createdTask(o)
  if (!created) return []
  const input = o.tool.input
  const subject = input.subject.length > 0 ? input.subject : (created.subject ?? "")
  const description = created.description ?? (input.description.length > 0 ? input.description : null)
  return [{
    ...base(o),
    type: "native_task_created",
    nativeId: created.id,
    subject,
    ...(description !== null ? { description } : {}),
    ...(input.activeForm ? { activeForm: input.activeForm } : {}),
    ...(input.metadata ? { metadata: input.metadata } : {}),
  }]
}

function updateSucceeded(o: NativeTaskObservation): { taskId: string | null; statusTo: string | null } | null {
  if (isJsonObject(o.structured)) {
    if (o.structured.success !== true) return null
    const change = o.structured.statusChange
    return {
      taskId: readString(o.structured, "taskId"),
      statusTo: isJsonObject(change) ? readString(change, "to") : null,
    }
  }
  const id = UPDATED_TASK_TEXT.exec(o.text)?.[1]
  return id === undefined ? null : { taskId: id, statusTo: null }
}

function observeUpdate(o: NativeTaskObservation): readonly NativeTaskEvent[] {
  if (o.tool.toolKind !== "task_update") return []
  const ack = updateSucceeded(o)
  if (!ack) return []
  const input = o.tool.input
  const nativeId = input.taskId.length > 0 ? input.taskId : (ack.taskId ?? "")
  if (nativeId.length === 0) return []
  if (input.status === "deleted" || ack.statusTo === "deleted") {
    return [{ ...base(o), type: "native_task_deleted", nativeId }]
  }
  const status = isTaskStatus(ack.statusTo) ? ack.statusTo : input.status
  const patch: NativeTaskPatch = {
    ...(input.subject !== undefined ? { subject: input.subject } : {}),
    ...(input.description !== undefined ? { description: input.description } : {}),
    ...(input.activeForm !== undefined ? { activeForm: input.activeForm } : {}),
    ...(status !== undefined ? { status } : {}),
    ...(input.owner !== undefined ? { owner: input.owner } : {}),
    ...(input.addBlocks && input.addBlocks.length > 0 ? { addBlocks: input.addBlocks } : {}),
    ...(input.addBlockedBy && input.addBlockedBy.length > 0 ? { addBlockedBy: input.addBlockedBy } : {}),
    ...(input.metadata ? { metadata: input.metadata } : {}),
  }
  return [{ ...base(o), type: "native_task_updated", nativeId, patch }]
}

function readRow(entry: JsonValue): NativeTaskRow | null {
  if (!isJsonObject(entry)) return null
  const nativeId = readString(entry, "id")
  const status = readString(entry, "status")
  if (nativeId === null || nativeId.length === 0 || !isTaskStatus(status)) return null
  const owner = readString(entry, "owner")
  return {
    nativeId,
    subject: readString(entry, "subject") ?? "",
    status,
    ...(owner !== null ? { owner } : {}),
    blockedBy: readIds(entry, "blockedBy"),
  }
}

function observeList(o: NativeTaskObservation): readonly NativeTaskEvent[] {
  if (o.tool.toolKind !== "task_list") return []
  if (!isJsonObject(o.structured) || !Array.isArray(o.structured.tasks)) return []
  const rows = o.structured.tasks.flatMap((entry) => {
    const row = readRow(entry)
    return row === null ? [] : [row]
  })
  if (rows.length !== o.structured.tasks.length) return []
  return [{ ...base(o), type: "native_task_listed", rows }]
}

function readDetail(entry: JsonValue): NativeTaskDetail | null {
  const row = readRow(entry)
  if (row === null || !isJsonObject(entry)) return null
  return { ...row, description: readString(entry, "description") ?? "", blocks: readIds(entry, "blocks") }
}

function observeGet(o: NativeTaskObservation): readonly NativeTaskEvent[] {
  if (o.tool.toolKind !== "task_get") return []
  if (!isJsonObject(o.structured) || !("task" in o.structured)) return []
  const nativeId = o.tool.input.taskId
  if (nativeId.length === 0) return []
  if (o.structured.task === null) return [{ ...base(o), type: "native_task_fetched", nativeId, task: null }]
  const task = readDetail(o.structured.task)
  if (task === null || task.nativeId !== nativeId) return []
  return [{ ...base(o), type: "native_task_fetched", nativeId, task }]
}

export function observeNativeTaskCall(o: NativeTaskObservation): readonly NativeTaskEvent[] {
  if (o.isError) return []
  switch (o.tool.toolKind) {
    case "task_create": return observeCreate(o)
    case "task_update": return observeUpdate(o)
    case "task_list": return observeList(o)
    case "task_get": return observeGet(o)
    default: return []
  }
}
