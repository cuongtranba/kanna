import { isJsonObject, type JsonPrimitive, type JsonValue } from "#shared/json.ts"
import type { ClientCommand, ServerEnvelope, ServerSnapshot, SubscriptionTopic } from "#shared/protocol.ts"
import type { ChatSnapshot, InteractiveToolKind, SidebarChatRow, SidebarData, SidebarProjectGroup } from "#shared/types.ts"
import type { TranscriptEntry } from "#shared/transcript-types.ts"
import type { EventStore } from "#server/event-store.ts"
import type { PendingChatTool } from "#server/events.ts"
import { toJsonValue } from "#server/json-boundary.ts"
import { fail, ok, type ToolResult } from "#server/kanna-mcp-tool.ts"
import type { RemoteMcpHost } from "#server/remote-mcp/remote-mcp-server.ts"

const MAX_SUMMARY_CHARS = 160

const INTERACTIVE_TOOL_NAMES: Record<InteractiveToolKind, string> = {
  ask_user_question: "AskUserQuestion",
  exit_plan_mode: "ExitPlanMode",
}

export type CommandRunner = Pick<RemoteMcpHost, "dispatchCommand">
export type SnapshotReader = Pick<RemoteMcpHost, "readSnapshot">

export type CommandOutcome = { ok: true; result: JsonValue } | { ok: false; message: string }

export interface ProjectRow {
  projectId: string
  title: string
  localPath: string
  starred: boolean
  chatCount: number
}

export interface ChatRow {
  chatId: string
  projectId: string
  title: string
  status: string
  lastMessageAt: number | null
  unread: boolean
  archived: boolean
}

export interface EntryView {
  kind: string
  role?: "user" | "assistant"
  text?: string
  toolName?: string
  at?: number
}

export interface PendingRequestView {
  kind: "tool_request" | "interactive_tool"
  toolRequestId?: string
  toolUseId?: string
  tool: string
  input: JsonValue
}

export function stringFieldOf(value: JsonValue, key: string): string | undefined {
  if (!isJsonObject(value)) return undefined
  const found = value[key]
  return typeof found === "string" ? found : undefined
}

export function jsonResult(value: JsonPrimitive | object): ToolResult {
  return ok(JSON.stringify(value))
}

export function envelopeOutcome(envelope: ServerEnvelope): CommandOutcome {
  if (envelope.type === "error") return { ok: false, message: envelope.message }
  if (envelope.type === "ack") return { ok: true, result: envelope.result === undefined ? { ok: true } : toJsonValue(envelope.result) }
  if (envelope.type === "snapshot") return { ok: true, result: toJsonValue(envelope.snapshot) }
  return { ok: true, result: toJsonValue(envelope.event) }
}

export function toToolResult(outcome: CommandOutcome): ToolResult {
  return outcome.ok ? jsonResult(outcome.result) : fail(outcome.message)
}

export function envelopeToToolResult(envelope: ServerEnvelope): ToolResult {
  return toToolResult(envelopeOutcome(envelope))
}

export async function runCommand(host: CommandRunner, command: ClientCommand): Promise<CommandOutcome> {
  return envelopeOutcome(await host.dispatchCommand(command))
}

export async function commandResult(host: CommandRunner, command: ClientCommand): Promise<ToolResult> {
  return toToolResult(await runCommand(host, command))
}

type SnapshotOf<K extends ServerSnapshot["type"]> = Extract<ServerSnapshot, { type: K }>

export function snapshotDataOf<K extends ServerSnapshot["type"]>(envelope: ServerEnvelope, type: K): SnapshotOf<K>["data"] | undefined
export function snapshotDataOf(envelope: ServerEnvelope, type: ServerSnapshot["type"]): ServerSnapshot["data"] | undefined {
  return envelope.type === "snapshot" && envelope.snapshot.type === type ? envelope.snapshot.data : undefined
}

export function readTopic<T extends SubscriptionTopic>(host: SnapshotReader, topic: T): SnapshotOf<T["type"]>["data"] | undefined
export function readTopic(host: SnapshotReader, topic: SubscriptionTopic): ServerSnapshot["data"] | undefined {
  return snapshotDataOf(host.readSnapshot(topic), topic.type)
}

export function readChat(host: SnapshotReader, chatId: string, recentLimit: number): ChatSnapshot | null {
  return readTopic(host, { type: "chat", chatId, recentLimit }) ?? null
}

export function readSidebar(host: SnapshotReader): SidebarData | null {
  return readTopic(host, { type: "sidebar" }) ?? null
}

function allGroups(data: SidebarData): SidebarProjectGroup[] {
  return [...data.starredProjectGroups, ...data.projectGroups]
}

function lastPathSegment(localPath: string): string {
  const segments = localPath.split(/[\\/]/).filter((segment) => segment.length > 0)
  return segments.at(-1) ?? localPath
}

export function readProjectTitles(host: SnapshotReader): Map<string, string> {
  const titles = new Map<string, string>()
  const projects = readTopic(host, { type: "local-projects" })?.projects ?? []
  for (const project of projects) titles.set(project.localPath, project.title)
  return titles
}

export function projectRows(data: SidebarData, titles: ReadonlyMap<string, string>): ProjectRow[] {
  return allGroups(data).map((group) => ({
    projectId: group.groupKey,
    title: titles.get(group.localPath) ?? lastPathSegment(group.localPath),
    localPath: group.localPath,
    starred: group.starredAt !== undefined,
    chatCount: group.chats.length,
  }))
}

function chatRow(group: SidebarProjectGroup, chat: SidebarChatRow, archived: boolean): ChatRow {
  return {
    chatId: chat.chatId,
    projectId: group.groupKey,
    title: chat.title,
    status: chat.status,
    lastMessageAt: chat.lastMessageAt ?? null,
    unread: chat.unread,
    archived,
  }
}

export function chatRows(data: SidebarData, filter: { projectId?: string; includeArchived?: boolean }): ChatRow[] {
  const rows: ChatRow[] = []
  for (const group of allGroups(data)) {
    if (filter.projectId !== undefined && group.groupKey !== filter.projectId) continue
    for (const chat of group.chats) rows.push(chatRow(group, chat, false))
    if (!filter.includeArchived) continue
    for (const chat of group.archivedChats ?? []) rows.push(chatRow(group, chat, true))
  }
  return rows
}

export function clipText(text: string, maxChars: number): string {
  const oneLine = text.replace(/\s+/g, " ").trim()
  return oneLine.length > maxChars ? `${oneLine.slice(0, maxChars)}...` : oneLine
}

function clip(text: string): string {
  return clipText(text, MAX_SUMMARY_CHARS)
}

function summarizeToolInput(input: object): string {
  for (const value of Object.values(input)) {
    if (typeof value === "string" && value.length > 0) return clip(value)
  }
  return ""
}

function entryView(entry: TranscriptEntry): EntryView | null {
  if (entry.hidden) return null
  const at = entry.createdAt
  switch (entry.kind) {
    case "user_prompt":
      return { kind: entry.kind, role: "user", text: entry.content, at }
    case "assistant_text":
      return { kind: entry.kind, role: "assistant", text: entry.text, at }
    case "tool_call":
      return { kind: entry.kind, toolName: entry.tool.toolName, text: summarizeToolInput(entry.tool.input), at }
    case "result":
      return { kind: entry.kind, text: entry.isError ? `error: ${entry.result}` : entry.result, at }
    case "api_error":
    case "policy_refusal":
      return { kind: entry.kind, text: entry.text, at }
    case "pending_tool_request":
      return { kind: entry.kind, toolName: entry.toolName, text: clip(JSON.stringify(entry.arguments)), at }
    case "tool_request_resolved":
    case "interrupted":
      return { kind: entry.kind, at }
    default:
      return null
  }
}

export function flattenEntries(entries: readonly TranscriptEntry[]): EntryView[] {
  const views: EntryView[] = []
  for (const entry of entries) {
    const view = entryView(entry)
    if (view) views.push(view)
  }
  return views
}

export interface InteractiveToolSource {
  store: Pick<EventStore, "listPendingChatTools">
}

export function pendingToolRequests(
  entries: readonly TranscriptEntry[],
  interactive: readonly PendingChatTool[],
): PendingRequestView[] {
  const resolved = new Set<string>()
  for (const entry of entries) {
    if (entry.kind === "tool_request_resolved") resolved.add(entry.toolRequestId)
  }
  const pending: PendingRequestView[] = []
  for (const entry of entries) {
    if (entry.kind === "pending_tool_request" && !resolved.has(entry.toolRequestId)) {
      pending.push({ kind: "tool_request", toolRequestId: entry.toolRequestId, tool: entry.toolName, input: entry.arguments })
    }
  }
  for (const tool of interactive) {
    pending.push({ kind: "interactive_tool", toolUseId: tool.toolUseId, tool: INTERACTIVE_TOOL_NAMES[tool.toolKind], input: tool.input })
  }
  return pending
}

export function assistantTextAfter(entries: readonly TranscriptEntry[], baseline: number): string {
  return entries
    .filter((entry) => entry.kind === "assistant_text" && !entry.hidden && entry.createdAt > baseline)
    .map((entry) => (entry.kind === "assistant_text" ? entry.text : ""))
    .join("\n\n")
}

export function newestEntryTime(entries: readonly TranscriptEntry[]): number {
  return entries.reduce((newest, entry) => Math.max(newest, entry.createdAt), 0)
}

export function latestModel(entries: readonly TranscriptEntry[]): string | undefined {
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const entry = entries[index]
    if (entry?.kind === "system_init") return entry.model
  }
  return undefined
}
