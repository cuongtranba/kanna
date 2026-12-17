import {
  MAX_SUBAGENT_ENTRIES_PER_RUN,
  MAX_SUBAGENT_RUNS_PER_CHAT,
  SUBAGENT_ENTRIES_PAGE_DEFAULT_LIMIT,
} from "#shared/subagent-types.ts"
import type { ChatHistoryPage, SubagentRunSnapshot, TranscriptEntry } from "#shared/types.ts"
import type { ChatRecord, SubagentRunEvent } from "#server/events.ts"
import { decodeHistoryCursor, fitLimitToByteBudget, getMessagesPageFromEntries } from "#server/history-paging.ts"
import { capTranscriptEntry } from "#server/subagent-entry-cap.adapter.ts"


export interface AppendSubagentDeps {
  readonly chatsById: Map<string, ChatRecord>
  readonly dataDir: string
  applyEvent: (event: SubagentRunEvent) => void
  persistDetached: (event: SubagentRunEvent) => void
}

export type SubagentRunMap = Map<string, SubagentRunSnapshot>

function sumDefined(a: number | undefined, b: number | undefined): number | undefined {
  if (a === undefined) return b
  if (b === undefined) return a
  return a + b
}

export function applySubagentEvent(
  subagentRunsByChatId: Map<string, SubagentRunMap>,
  event: SubagentRunEvent,
): void {
  switch (event.type) {
    case "subagent_run_started": {
      const map = subagentRunsByChatId.get(event.chatId)
      if (!map) break
      map.set(event.runId, {
        runId: event.runId,
        chatId: event.chatId,
        subagentId: event.subagentId,
        subagentName: event.subagentName,
        label: event.label ?? null,
        provider: event.provider,
        model: event.model,
        status: "running",
        parentUserMessageId: event.parentUserMessageId,
        parentRunId: event.parentRunId,
        depth: event.depth,
        startedAt: event.timestamp,
        finishedAt: null,
        finalText: null,
        error: null,
        usage: null,
        entries: [],
        entriesDropped: 0,
        pendingTool: null,
      })
      break
    }
    case "subagent_message_delta": {
      const run = subagentRunsByChatId.get(event.chatId)?.get(event.runId)
      if (!run) break
      run.finalText = (run.finalText ?? "") + event.content
      break
    }
    case "subagent_entry_appended": {
      const run = subagentRunsByChatId.get(event.chatId)?.get(event.runId)
      if (!run) break
      run.entries.push(event.entry)
      trimEntries(run)
      if (event.entry.kind === "result") {
        const usage = event.entry.usage
        const prior = run.usage
        run.usage = {
          inputTokens: sumDefined(prior?.inputTokens, usage?.inputTokens),
          outputTokens: sumDefined(prior?.outputTokens, usage?.outputTokens),
          cachedInputTokens: sumDefined(prior?.cachedInputTokens, usage?.cachedInputTokens),
          costUsd: sumDefined(prior?.costUsd, event.entry.costUsd),
        }
      }
      break
    }
    case "subagent_run_completed": {
      const chatMap = subagentRunsByChatId.get(event.chatId)
      const run = chatMap?.get(event.runId)
      if (!run || !chatMap) break
      run.status = "completed"
      run.finishedAt = event.timestamp
      run.finalText = event.finalContent
      run.usage = event.usage ?? run.usage ?? null
      evictSettledRuns(chatMap)
      break
    }
    case "subagent_run_failed": {
      const chatMap = subagentRunsByChatId.get(event.chatId)
      const run = chatMap?.get(event.runId)
      if (!run || !chatMap) break
      run.status = "failed"
      run.finishedAt = event.timestamp
      run.error = event.error
      run.pendingTool = null
      evictSettledRuns(chatMap)
      break
    }
    case "subagent_run_cancelled": {
      const chatMap = subagentRunsByChatId.get(event.chatId)
      const run = chatMap?.get(event.runId)
      if (!run || !chatMap) break
      run.status = "cancelled"
      run.finishedAt = event.timestamp
      run.pendingTool = null
      evictSettledRuns(chatMap)
      break
    }
    case "subagent_tool_pending": {
      const run = subagentRunsByChatId.get(event.chatId)?.get(event.runId)
      if (!run) break
      run.pendingTool = {
        toolUseId: event.toolUseId,
        toolKind: event.toolKind,
        input: event.input,
        requestedAt: event.timestamp,
      }
      break
    }
    case "subagent_tool_resolved": {
      const run = subagentRunsByChatId.get(event.chatId)?.get(event.runId)
      if (!run) break
      run.pendingTool = null
      const syntheticEntry: TranscriptEntry = {
        kind: "tool_result",
        _id: `${event.runId}:${event.toolUseId}:resolved`,
        createdAt: event.timestamp,
        toolId: event.toolUseId,
        content: event.result,
      }
      run.entries.push(syntheticEntry)
      trimEntries(run)
      break
    }
  }
}

function trimEntries(run: SubagentRunSnapshot): void {
  const excess = run.entries.length - MAX_SUBAGENT_ENTRIES_PER_RUN
  if (excess <= 0) return
  run.entries.splice(0, excess)
  run.entriesDropped += excess
}

function evictSettledRuns(map: SubagentRunMap): void {
  let settled = 0
  for (const run of map.values()) {
    if (run.status !== "running") settled++
  }
  if (settled <= MAX_SUBAGENT_RUNS_PER_CHAT) return
  for (const [runId, run] of map) {
    if (run.status === "running") continue
    map.delete(runId)
    settled--
    if (settled <= MAX_SUBAGENT_RUNS_PER_CHAT) break
  }
}

export function getSubagentRuns(
  subagentRunsByChatId: Map<string, SubagentRunMap>,
  chatId: string,
): Record<string, SubagentRunSnapshot> {
  const map = subagentRunsByChatId.get(chatId)
  if (!map) return {}
  return Object.fromEntries(map.entries())
}

export interface SubagentEntriesPageQuery {
  beforeCursor?: string
  limit?: number
}

export function getSubagentRunEntriesPage(
  subagentRunsByChatId: Map<string, SubagentRunMap>,
  chatId: string,
  runId: string,
  query: SubagentEntriesPageQuery,
): ChatHistoryPage {
  const run = subagentRunsByChatId.get(chatId)?.get(runId)
  if (!run) return { messages: [], hasOlder: false, olderCursor: null }
  const cursor = query.beforeCursor === undefined ? undefined : decodeHistoryCursor(query.beforeCursor)
  if (cursor?.kind === "byte") throw new Error("Invalid history cursor")
  const beforeIndex = cursor === undefined ? undefined : cursor.index - run.entriesDropped
  const windowEnd = beforeIndex === undefined ? run.entries.length : Math.max(0, Math.min(beforeIndex, run.entries.length))
  const limit = fitLimitToByteBudget(
    run.entries.slice(0, windowEnd),
    query.limit ?? SUBAGENT_ENTRIES_PAGE_DEFAULT_LIMIT,
  )
  return getMessagesPageFromEntries(run.entries, limit, beforeIndex, run.entriesDropped)
}

export function* runningSubagentRuns(
  subagentRunsByChatId: Map<string, SubagentRunMap>,
): Iterable<SubagentRunSnapshot> {
  for (const map of subagentRunsByChatId.values()) {
    for (const run of map.values()) {
      if (run.status === "running") yield run
    }
  }
}


export async function appendSubagentEvent(
  deps: AppendSubagentDeps,
  event: SubagentRunEvent,
): Promise<void> {
  let effectiveEvent = event
  if (event.type === "subagent_entry_appended" && event.entry.kind === "tool_result") {
    const chat = deps.chatsById.get(event.chatId)
    if (chat) {
      effectiveEvent = {
        ...event,
        entry: await capTranscriptEntry({
          entry: event.entry,
          chatId: event.chatId,
          runId: event.runId,
          projectId: chat.projectId,
          kannaRoot: deps.dataDir,
        }),
      }
    }
  }
  deps.applyEvent(effectiveEvent)
  deps.persistDetached(effectiveEvent)
}
