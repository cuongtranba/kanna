import type { KannaStatus } from "#shared/core-types.ts"
import type { TranscriptEntry } from "#shared/transcript-types.ts"
import type { EventStore } from "#server/event-store.ts"
import type { EventFeed } from "#server/remote-mcp/remote-mcp-event-feed.ts"
import { clipText, pendingToolRequests, readChat, type PendingRequestView, type SnapshotReader } from "#server/remote-mcp/remote-mcp-views.ts"
import { HEARTBEAT_MS } from "#server/remote-mcp/send-and-wait.ts"

export const TERMINAL_OPERATION_STATUSES = ["completed", "failed", "cancelled"] as const

export const OPERATION_STATUSES = ["queued", "working", "input_required", ...TERMINAL_OPERATION_STATUSES] as const

export type OperationStatus = (typeof OPERATION_STATUSES)[number]

export const OPERATION_REASONS = ["interrupted", "turn_failed", "dequeued"] as const

export type OperationReason = (typeof OPERATION_REASONS)[number]

export interface OperationView {
  operationId: string
  chatId: string
  status: OperationStatus
  reason?: OperationReason
  updatedAt: number
  queuedMessageId?: string
  resultText?: string
  pendingToolRequests?: PendingRequestView[]
}

export interface OperationHost extends SnapshotReader {
  store: Pick<EventStore, "listPendingChatTools" | "getRecentMessagesPage" | "getMessagesPageBefore">
}

export interface OperationWaitHost extends OperationHost {
  eventFeed: Pick<EventFeed, "read" | "waitFor">
}

export interface OperationWaitRequest {
  operationId: string
  timeoutMs: number
  signal?: AbortSignal
  onProgress?: (message: string) => void
}

export interface OperationWaitResult {
  view: OperationView
  timedOut: boolean
}

const TERMINAL_STATUSES: ReadonlySet<OperationStatus> = new Set<OperationStatus>(TERMINAL_OPERATION_STATUSES)

const OPERATION_ID_PATTERN = /^op\.([^.]+)\.([^.]+)$/
const SCAN_PAGE_ENTRIES = 200
const SCAN_MAX_PAGES = 10
const SNAPSHOT_RECENT_ENTRIES = 200
const RESULT_TEXT_CHARS = 2000
const WAKE_SLICE_MS = 2000

export function operationIdOf(chatId: string, callId: string): string {
  return `op.${chatId}.${callId}`
}

export function parseOperationId(operationId: string): { chatId: string; callId: string } | null {
  const match = OPERATION_ID_PATTERN.exec(operationId)
  const chatId = match?.[1]
  const callId = match?.[2]
  return chatId !== undefined && callId !== undefined ? { chatId, callId } : null
}

export function isTerminalOperation(status: OperationStatus): boolean {
  return TERMINAL_STATUSES.has(status)
}

function isPromptOf(entry: TranscriptEntry, callId: string): boolean {
  return entry.kind === "user_prompt" && entry.origin?.kind === "remote_mcp" && entry.origin.callId === callId
}

function transcriptFromPrompt(host: OperationHost, chatId: string, callId: string): TranscriptEntry[] | null {
  let page = host.store.getRecentMessagesPage(chatId, SCAN_PAGE_ENTRIES)
  let entries = page.messages
  for (let pages = 1; ; pages += 1) {
    const start = entries.findIndex((entry) => isPromptOf(entry, callId))
    if (start >= 0) return entries.slice(start)
    if (!page.hasOlder || page.olderCursor === null || pages >= SCAN_MAX_PAGES) return null
    page = host.store.getMessagesPageBefore(chatId, page.olderCursor, SCAN_PAGE_ENTRIES)
    entries = [...page.messages, ...entries]
  }
}

type Verdict = Pick<OperationView, "status" | "reason">

function verdictOfEnding(entry: TranscriptEntry): { verdict: Verdict; resultText?: string } | null {
  if (entry.kind === "interrupted") return { verdict: { status: "cancelled", reason: "interrupted" } }
  if (entry.kind !== "result") return null
  const resultText = entry.result.length > 0 ? clipText(entry.result, RESULT_TEXT_CHARS) : undefined
  const extras = resultText === undefined ? {} : { resultText }
  if (entry.subtype === "cancelled") return { verdict: { status: "cancelled" }, ...extras }
  if (entry.subtype === "error" || entry.isError) return { verdict: { status: "failed", reason: "turn_failed" }, ...extras }
  return { verdict: { status: "completed" }, ...extras }
}

function verdictOfRuntime(status: KannaStatus): Verdict {
  if (status === "waiting_for_user") return { status: "input_required" }
  if (status === "failed") return { status: "failed", reason: "turn_failed" }
  return { status: "working" }
}

export function readOperation(host: OperationHost, operationId: string): OperationView | null {
  const parsed = parseOperationId(operationId)
  if (parsed === null) return null
  const { chatId, callId } = parsed
  const snapshot = readChat(host, chatId, SNAPSHOT_RECENT_ENTRIES)
  if (snapshot === null) return null

  const queued = snapshot.queuedMessages.find((message) => message.origin?.kind === "remote_mcp" && message.origin.callId === callId)
  if (queued) return { operationId, chatId, status: "queued", updatedAt: queued.createdAt, queuedMessageId: queued.id }

  const entries = transcriptFromPrompt(host, chatId, callId)
  if (entries === null) return null
  const nextPrompt = entries.findIndex((entry, index) => index > 0 && entry.kind === "user_prompt" && entry.steered !== true)
  const turn = nextPrompt === -1 ? entries : entries.slice(0, nextPrompt)

  for (const entry of turn) {
    const ending = verdictOfEnding(entry)
    if (ending) return { operationId, chatId, ...ending.verdict, updatedAt: entry.createdAt, ...(ending.resultText === undefined ? {} : { resultText: ending.resultText }) }
  }

  const updatedAt = turn.at(-1)?.createdAt ?? 0
  if (nextPrompt !== -1) return { operationId, chatId, status: "failed", reason: "interrupted", updatedAt }
  const verdict = verdictOfRuntime(snapshot.runtime.status)
  const pending = verdict.status === "input_required" ? pendingToolRequests(snapshot.messages, host.store.listPendingChatTools(chatId)) : undefined
  return { operationId, chatId, ...verdict, updatedAt, ...(pending ? { pendingToolRequests: pending } : {}) }
}

export async function waitForOperation(host: OperationWaitHost, request: OperationWaitRequest): Promise<OperationWaitResult | null> {
  let cursor = host.eventFeed.read(null, 1).cursor
  const first = readOperation(host, request.operationId)
  if (first === null) return null
  const deadline = Date.now() + request.timeoutMs
  let view = first
  let lastReportAt = Date.now()
  for (;;) {
    if (isTerminalOperation(view.status) || view.status === "input_required" || view.status !== first.status) return { view, timedOut: false }
    const remaining = deadline - Date.now()
    if (remaining <= 0 || request.signal?.aborted) return { view, timedOut: true }
    const page = await host.eventFeed.waitFor(cursor, Math.min(remaining, WAKE_SLICE_MS))
    cursor = page.cursor
    view = readOperation(host, request.operationId) ?? view
    if (Date.now() - lastReportAt >= HEARTBEAT_MS) {
      lastReportAt = Date.now()
      request.onProgress?.(`Operation is still ${view.status}`)
    }
  }
}
