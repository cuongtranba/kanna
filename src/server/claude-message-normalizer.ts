
import type { TranscriptEntry } from "#shared/types.ts"
import type { CompactBoundaryMetadata } from "#shared/transcript-types.ts"
import { isRecord } from "#shared/errors.ts"
import { toJsonArray, toJsonObject } from "#server/json-boundary.ts"
import { isJsonObject, type JsonArray, type JsonObject, type JsonValue } from "#shared/json.ts"
import { normalizeToolCall } from "#shared/tools.ts"
import { SANDBOX_UNAVAILABLE_MESSAGE } from "#shared/harness-profile.ts"
import { timestamped } from "#shared/transcript-entry.ts"
import { retractionEntries } from "#shared/transcript-retraction.ts"


function stringFromUnknown<T>(value: T): string {
  if (typeof value === "string") return value
  if (value === undefined || value === null) return ""
  try {
    return JSON.stringify(value, null, 2) ?? ""
  } catch {
    return String(value)
  }
}

function normalizeMcpServerEntry(s: JsonValue): { name: string; status: string } {
  if (typeof s === "string") return { name: s, status: "connected" }
  if (isJsonObject(s) && typeof s.name === "string") {
    return { name: s.name, status: typeof s.status === "string" ? s.status : "connected" }
  }
  return { name: String(s), status: "connected" }
}


export interface ClaudeRawUsage {
  input_tokens?: number
  inputTokens?: number
  cache_creation_input_tokens?: number
  cacheCreationInputTokens?: number
  cache_read_input_tokens?: number
  cacheReadInputTokens?: number
  output_tokens?: number
  outputTokens?: number
  reasoning_output_tokens?: number
  reasoningOutputTokens?: number
  tool_uses?: number
  toolUses?: number
  duration_ms?: number
  durationMs?: number
}

export interface ClaudeRawModelUsage {
  contextWindow?: number
  context_window?: number
}

export interface ClaudeRawCompactMetadata {
  trigger?: JsonValue
  pre_tokens?: JsonValue
  preTokens?: JsonValue
  post_tokens?: JsonValue
  postTokens?: JsonValue
  duration_ms?: JsonValue
  durationMs?: JsonValue
}

interface ClaudeRawContentBlock {
  type?: string
  text?: string
  thinking?: string
  signature?: string
  name?: string
  id?: string
  input?: JsonValue
  tool_use_id?: string
  content?: object | string | null
  is_error?: boolean
}
interface ClaudeRawMessageBody {
  id?: string
  content?: ClaudeRawContentBlock[] | string
  role?: string
  model?: string
  stop_reason?: string | null
  usage?: ClaudeRawUsage
}
export interface ClaudeRawSdkMessage {
  type?: string
  subtype?: string
  uuid?: string
  model?: string
  tools?: string[]
  agents?: string[]
  slash_commands?: string[]
  mcp_servers?: JsonValue[]
  capabilities?: string[]
  message?: ClaudeRawMessageBody
  isApiErrorMessage?: boolean
  apiErrorStatus?: number
  api_error?: JsonValue
  apiError?: JsonValue
  request_id?: string
  requestId?: string
  is_error?: boolean
  duration_ms?: number
  result?: string
  total_cost_usd?: number
  status?: string | null
  summary?: string
  skip_transcript?: boolean
  tasks?: { task_id?: string; task_type?: string; description?: string }[]
  durationMs?: number
  pendingWorkflowCount?: number
  usage?: ClaudeRawUsage
  modelUsage?: Record<string, ClaudeRawModelUsage>
  rate_limit_info?: Record<string, string | number | boolean | null>
  session_id?: string
  parent_tool_use_id?: string | null
  isReplay?: boolean
  event?: JsonValue
  stop_reason?: string | null
  task_id?: string
  output_file?: string
  tool_use_id?: string
  content?: string
  level?: string
  prevent_continuation?: boolean
  error_code?: string
  startup_failure_reason?: string
  lost?: string[]
  supersedes?: string[]
  retracted_message_uuids?: string[]
  compact_metadata?: ClaudeRawCompactMetadata
  compactMetadata?: ClaudeRawCompactMetadata
  attempt?: number
  max_retries?: number
  retry_delay_ms?: number
  error_status?: number | null
  no_response?: { waited_ms?: number; retry_wait_ms?: number }
}

function numberOrUndefined(...candidates: readonly (JsonValue | undefined)[]): number | undefined {
  for (const candidate of candidates) {
    if (typeof candidate === "number" && Number.isFinite(candidate)) return candidate
  }
  return undefined
}

function stringOrUndefined(...candidates: readonly (JsonValue | undefined)[]): string | undefined {
  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.length > 0) return candidate
  }
  return undefined
}

function durationMsOf(message: ClaudeRawSdkMessage): number {
  return numberOrUndefined(message.duration_ms, message.durationMs) ?? 0
}

const SHOWN_INFORMATIONAL_LEVELS: ReadonlySet<string> = new Set(["warning", "suggestion"])

function isInformationalShown(message: ClaudeRawSdkMessage): boolean {
  if (message.prevent_continuation === true) return true
  return typeof message.level === "string" && SHOWN_INFORMATIONAL_LEVELS.has(message.level)
}

const LOST_WRITE_LABELS: Record<string, string> = {
  transcript: "the session transcript",
  global_config: "~/.claude.json",
}

function sessionWritesLostText(message: ClaudeRawSdkMessage): string {
  const lost = Array.isArray(message.lost) ? message.lost : []
  const labels = lost.map((item) => LOST_WRITE_LABELS[item] ?? item)
  const what = labels.length > 0 ? labels.join(" and ") : "session data"
  const code = typeof message.error_code === "string" ? message.error_code : "unknown error"
  const resumeNote = lost.includes("transcript")
    ? " Resuming this session may miss part of its conversation."
    : ""
  return `Claude Code could not save ${what} (${code}).${resumeNote}`
}

const OVERLOADED_STATUS = 529

function secondsOf(ms: number | undefined): number {
  return Math.ceil((numberOrUndefined(ms) ?? 0) / 1000)
}

function apiRetryCause(message: ClaudeRawSdkMessage): string {
  if (message.no_response) return `sent no response after ${secondsOf(message.no_response.waited_ms)} s`
  const status = numberOrUndefined(message.error_status)
  if (status === undefined) return "connection error"
  if (status === OVERLOADED_STATUS) return `overloaded (${status})`
  return `error (${status})`
}

function apiRetryText(message: ClaudeRawSdkMessage): string {
  const attempt = numberOrUndefined(message.attempt)
  const maxRetries = numberOrUndefined(message.max_retries)
  const attemptNote = attempt !== undefined && maxRetries !== undefined ? ` (attempt ${attempt} of ${maxRetries})` : ""
  return `Claude API ${apiRetryCause(message)}, retrying in ${secondsOf(message.retry_delay_ms)} s${attemptNote}`
}

function reachedMaxTurns(message: ClaudeRawSdkMessage): boolean {
  return message.subtype === "error_max_turns"
}

function turnLimitMark(message: ClaudeRawSdkMessage): { reachedMaxTurns?: true } {
  return reachedMaxTurns(message) ? { reachedMaxTurns: true } : {}
}

function isFailedResult(message: ClaudeRawSdkMessage): boolean {
  return Boolean(message.is_error) && !reachedMaxTurns(message)
}

export function parseCompactMetadata(
  message: ClaudeRawSdkMessage,
): CompactBoundaryMetadata | undefined {
  const raw = message.compact_metadata ?? message.compactMetadata
  if (!raw) return undefined
  const trigger = raw.trigger === "auto" || raw.trigger === "manual" ? raw.trigger : undefined
  const preTokens = numberOrUndefined(raw.pre_tokens, raw.preTokens)
  const postTokens = numberOrUndefined(raw.post_tokens, raw.postTokens)
  const durationMs = numberOrUndefined(raw.duration_ms, raw.durationMs)
  const metadata: CompactBoundaryMetadata = {
    ...(trigger !== undefined ? { trigger } : {}),
    ...(preTokens !== undefined ? { preTokens } : {}),
    ...(postTokens !== undefined ? { postTokens } : {}),
    ...(durationMs !== undefined ? { durationMs } : {}),
  }
  return Object.keys(metadata).length > 0 ? metadata : undefined
}


function parseApiErrorReason(message: ClaudeRawSdkMessage): string | undefined {
  return stringOrUndefined(message.api_error, message.apiError)
}


export function getClaudeAssistantMessageUsageId(message: ClaudeRawSdkMessage): string | null {
  if (typeof message?.message?.id === "string" && message.message.id) {
    return message.message.id
  }
  if (typeof message?.uuid === "string" && message.uuid) {
    return message.uuid
  }
  return null
}


const SYNTHETIC_NON_ERROR_PLACEHOLDERS: ReadonlySet<string> = new Set([
  "No response requested.",
  "No action needed.",
  "Nothing needed from you.",
])

const POLICY_REFUSAL_TEXT_MARKERS: readonly string[] = [
  "violate our Usage Policy",
  "unable to respond to this request",
]


export function normalizeToolContent<T>(c: T): string | JsonObject | JsonArray | null {
  if (c === null || c === undefined) return null
  if (typeof c === "string") return c
  if (Array.isArray(c)) return toJsonArray(c)
  if (isRecord(c)) return toJsonObject(c)
  return null
}

function isSdkToClaudeMessage(m: object): m is ClaudeRawSdkMessage {
  void m
  return true
}

export { isSdkToClaudeMessage }


function resultTextOf(message: ClaudeRawSdkMessage): string {
  if (message.startup_failure_reason === "sandbox_required_unavailable") return SANDBOX_UNAVAILABLE_MESSAGE
  return typeof message.result === "string" ? message.result : stringFromUnknown(message.result)
}

function messageIdsOf(ids: string[] | undefined): string[] {
  return Array.isArray(ids) ? ids.filter((id) => typeof id === "string") : []
}

export function normalizeClaudeStreamMessage(message: ClaudeRawSdkMessage): TranscriptEntry[] {
  const debugRaw = JSON.stringify(message)
  const messageId = typeof message.uuid === "string" ? message.uuid : undefined
  if (message.type === "assistant") {
    const retraction = retractionEntries(messageIdsOf(message.supersedes), { messageId, debugRaw })
    if (retraction.length > 0) return [...retraction, ...normalizeClaudeMessage(message, messageId, debugRaw)]
  }
  return normalizeClaudeMessage(message, messageId, debugRaw)
}

function normalizeClaudeMessage(
  message: ClaudeRawSdkMessage,
  messageId: string | undefined,
  debugRaw: string,
): TranscriptEntry[] {

  if (message.type === "system" && message.subtype === "init") {
    return [
      timestamped({
        kind: "system_init",
        messageId,
        provider: "claude",
        model: typeof message.model === "string" ? message.model : "unknown",
        tools: Array.isArray(message.tools) ? message.tools : [],
        agents: Array.isArray(message.agents) ? message.agents : [],
        slashCommands: Array.isArray(message.slash_commands)
          ? message.slash_commands.filter((entry: string) => !entry.startsWith("._"))
          : [],
        mcpServers: Array.isArray(message.mcp_servers)
          ? message.mcp_servers.map((s: JsonValue) => normalizeMcpServerEntry(s))
          : [],
        debugRaw,
      }),
    ]
  }

  if (message.type === "assistant" && Array.isArray(message.message?.content)) {
    const joinedText = message.message.content
      .filter((c): c is ClaudeRawContentBlock & { text: string } => c.type === "text" && typeof c.text === "string")
      .map((c) => c.text)
      .join("")
    const isSyntheticModel = message.message?.model === "<synthetic>"
    const isBenignSyntheticPlaceholder = isSyntheticModel
      && SYNTHETIC_NON_ERROR_PLACEHOLDERS.has(joinedText.trim())
    if (
      message.isApiErrorMessage === true
      || (isSyntheticModel && !isBenignSyntheticPlaceholder)
    ) {
      const statusFromField = typeof message.apiErrorStatus === "number" ? message.apiErrorStatus : undefined
      const statusFromText = (() => {
        const match = /API Error:\s*(\d{3})/i.exec(joinedText)
        return match ? Number.parseInt(match[1], 10) : undefined
      })()
      const requestId = stringOrUndefined(message.request_id, message.requestId)
      const isPolicyRefusal =
        message.message?.stop_reason === "refusal"
        || POLICY_REFUSAL_TEXT_MARKERS.some((marker) => joinedText.includes(marker))
      if (isPolicyRefusal) {
        return [timestamped({
          kind: "policy_refusal",
          messageId,
          text: joinedText,
          requestId,
          debugRaw,
        })]
      }
      const apiErrorReason = parseApiErrorReason(message)
      return [timestamped({
        kind: "api_error",
        messageId,
        status: statusFromField ?? statusFromText ?? 0,
        text: joinedText,
        requestId,
        ...(apiErrorReason !== undefined ? { apiErrorReason } : {}),
        debugRaw,
      })]
    }
    if (isBenignSyntheticPlaceholder) {
      return []
    }
    const entries: TranscriptEntry[] = []
    for (const content of message.message.content) {
      if (content.type === "thinking" && typeof content.thinking === "string" && content.thinking.length > 0) {
        entries.push(timestamped({
          kind: "assistant_thinking",
          messageId,
          text: content.thinking,
          signature: typeof content.signature === "string" ? content.signature : undefined,
          debugRaw,
        }))
      }
      if (content.type === "text" && typeof content.text === "string") {
        entries.push(timestamped({
          kind: "assistant_text",
          messageId,
          text: content.text,
          debugRaw,
        }))
      }
      if (content.type === "tool_use" && typeof content.name === "string" && typeof content.id === "string") {
        entries.push(timestamped({
          kind: "tool_call",
          messageId,
          tool: normalizeToolCall({
            toolName: content.name,
            toolId: content.id,
            input: content.input !== undefined && isJsonObject(content.input) ? content.input : {},
          }),
          debugRaw,
        }))
      }
    }
    return entries
  }

  if (message.type === "user" && Array.isArray(message.message?.content)) {
    const entries: TranscriptEntry[] = []
    for (const content of message.message.content) {
      if (content.type === "tool_result" && typeof content.tool_use_id === "string") {
        entries.push(timestamped({
          kind: "tool_result",
          messageId,
          toolId: content.tool_use_id,
          content: normalizeToolContent(content.content),
          isError: Boolean(content.is_error),
          debugRaw,
        }))
      }
    }
    return entries
  }

  if (message.type === "result") {
    if (message.subtype === "cancelled") {
      return [timestamped({ kind: "interrupted", messageId, debugRaw })]
    }
    const startupFailureReason = stringOrUndefined(message.startup_failure_reason)
    return [
      timestamped({
        kind: "result",
        messageId,
        subtype: isFailedResult(message) ? "error" : "success",
        isError: isFailedResult(message),
        durationMs: durationMsOf(message),
        result: resultTextOf(message),
        ...(startupFailureReason !== undefined ? { startupFailureReason } : {}),
        ...turnLimitMark(message),
        debugRaw,
      }),
    ]
  }

  if (message.type === "system" && message.subtype === "status" && typeof message.status === "string") {
    return [timestamped({ kind: "status", messageId, status: message.status, debugRaw })]
  }

  if (message.type === "system" && message.subtype === "informational") {
    if (!isInformationalShown(message)) return []
    const text = typeof message.content === "string" && message.content.length > 0
      ? message.content
      : "Claude Code stopped the turn"
    return [timestamped({ kind: "status", messageId, status: text, persistent: true, debugRaw })]
  }

  if (message.type === "system" && message.subtype === "session_writes_lost") {
    return [timestamped({ kind: "status", messageId, status: sessionWritesLostText(message), persistent: true, debugRaw })]
  }

  if (message.type === "system" && message.subtype === "api_retry") {
    return [timestamped({ kind: "status", messageId, status: apiRetryText(message), debugRaw })]
  }

  if (message.type === "system" && message.subtype === "task_notification") {
    const taskStatus = typeof message.status === "string" ? message.status : "completed"
    const summary = typeof message.summary === "string" && message.summary.length > 0
      ? message.summary
      : "(no summary)"
    const taskId = typeof message.task_id === "string" ? message.task_id : undefined
    return [timestamped({
      kind: "status",
      messageId,
      status: `Background task ${taskStatus}: ${summary}`,
      hidden: message.skip_transcript === true ? true : undefined,
      backgroundTaskId: taskId,
      debugRaw,
    })]
  }

  if (message.type === "system" && message.subtype === "background_tasks_changed") {
    const tasks = Array.isArray(message.tasks) ? message.tasks : []
    const ids: string[] = []
    const meta: { id: string; taskType: string | null; description: string | null }[] = []
    for (const task of tasks) {
      if (typeof task.task_id !== "string" || task.task_id.length === 0) continue
      if (task.task_type === "in_process_teammate") continue
      ids.push(task.task_id)
      meta.push({
        id: task.task_id,
        taskType: typeof task.task_type === "string" && task.task_type.length > 0 ? task.task_type : null,
        description: typeof task.description === "string" && task.description.length > 0 ? task.description : null,
      })
    }
    return [timestamped({
      kind: "status",
      messageId,
      status: `Background tasks: ${ids.length} running`,
      hidden: true,
      backgroundTaskIdsSnapshot: ids,
      backgroundTasksSnapshot: meta,
      debugRaw,
    })]
  }

  if (message.type === "system" && message.subtype === "turn_duration") {
    const pendingWorkflowCount = typeof message.pendingWorkflowCount === "number"
      ? message.pendingWorkflowCount
      : undefined
    return [
      timestamped({
        kind: "result",
        messageId,
        subtype: "success",
        isError: false,
        durationMs: durationMsOf(message),
        result: "",
        costUsd: undefined,
        ...(pendingWorkflowCount !== undefined ? { pendingWorkflowCount } : {}),
        debugRaw,
      }),
    ]
  }

  if (message.type === "system" && message.subtype === "compact_boundary") {
    const compactMetadata = parseCompactMetadata(message)
    return [timestamped({
      kind: "compact_boundary",
      messageId,
      ...(compactMetadata !== undefined ? { compactMetadata } : {}),
      debugRaw,
    })]
  }

  if (message.type === "system" && message.subtype === "model_refusal_fallback") {
    return retractionEntries(messageIdsOf(message.retracted_message_uuids), { messageId, debugRaw })
  }

  if (message.type === "system" && message.subtype === "context_cleared") {
    return [timestamped({ kind: "context_cleared", messageId, debugRaw })]
  }

  if (
    message.type === "user" &&
    message.message?.role === "user" &&
    typeof message.message.content === "string" &&
    message.message.content.startsWith("This session is being continued")
  ) {
    return [timestamped({ kind: "compact_summary", messageId, summary: message.message.content, debugRaw })]
  }

  return []
}
