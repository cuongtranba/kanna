import { type JsonObject } from "#shared/json.ts"
import { oneOf } from "#shared/vocab.ts"

import type { AgentProvider } from "#shared/core-types.ts"
import type { AntigravityModelOptions, ClaudeModelOptions, CodexModelOptions, OpenRouterModelOptions } from "#shared/provider-model-types.ts"
import type { TranscriptEntry } from "#shared/transcript-types.ts"

export const SUBAGENT_CONTEXT_SCOPES = ["previous-assistant-reply", "full-transcript"] as const
export type SubagentContextScope = (typeof SUBAGENT_CONTEXT_SCOPES)[number]

export const SUBAGENT_TRIGGER_MODES = ["auto", "manual"] as const
export type SubagentTriggerMode = (typeof SUBAGENT_TRIGGER_MODES)[number]

export interface SubagentRestriction {
  workingDir?: string
  allowedPaths?: string[]
}

export interface Subagent {
  id: string
  name: string
  description?: string
  provider: AgentProvider
  model: string
  modelOptions: ClaudeModelOptions | CodexModelOptions | AntigravityModelOptions | OpenRouterModelOptions
  systemPrompt: string
  contextScope: SubagentContextScope
  triggerMode: SubagentTriggerMode
  workingDir?: string
  allowedPaths?: string[]
  maxTurns?: number
  allowBeaconTools?: boolean
  createdAt: number
  updatedAt: number
}

export interface SubagentInput {
  name: string
  description?: string
  provider: AgentProvider
  model: string
  modelOptions: ClaudeModelOptions | CodexModelOptions | AntigravityModelOptions | OpenRouterModelOptions
  systemPrompt: string
  contextScope: SubagentContextScope
  triggerMode?: SubagentTriggerMode
  workingDir?: string
  allowedPaths?: string[]
  maxTurns?: number
  allowBeaconTools?: boolean
}

export interface SubagentPatch {
  name?: string
  description?: string | null
  provider?: AgentProvider
  model?: string
  modelOptions?: Partial<ClaudeModelOptions> | Partial<CodexModelOptions> | Partial<AntigravityModelOptions> | OpenRouterModelOptions
  systemPrompt?: string
  contextScope?: SubagentContextScope
  triggerMode?: SubagentTriggerMode
  workingDir?: string | null
  allowedPaths?: string[] | null
  maxTurns?: number | null
  allowBeaconTools?: boolean
}

export type SubagentValidationErrorCode =
  | "EMPTY_NAME"
  | "INVALID_CHAR"
  | "RESERVED_NAME"
  | "DUPLICATE_NAME"
  | "TOO_LONG"
  | "NOT_FOUND"
  | "RESTRICTION_NOT_SUPPORTED"
  | "INVALID_PATH"
  | "PATH_ESCAPE"
  | "EMPTY_ALLOWED_PATHS"

export interface SubagentValidationError {
  code: SubagentValidationErrorCode
  message: string
}

export type SubagentErrorCode =
  | "AUTH_REQUIRED"
  | "UNKNOWN_SUBAGENT"
  | "MANUAL_ONLY"
  | "LOOP_DETECTED"
  | "DEPTH_EXCEEDED"
  | "TIMEOUT"
  | "MAX_TURNS"
  | "PROVIDER_ERROR"
  | "INTERRUPTED"
  | "USER_CANCELLED"
  | "CAP_EXCEEDED"
  | "NO_LIVE_SESSION"

export type SubagentRunStatus = "running" | "completed" | "failed" | "cancelled"

export const MAX_SUBAGENT_RUNS_PER_CHAT = 200
export const MAX_SUBAGENT_ENTRIES_PER_RUN = 2000
export const SUBAGENT_ENTRIES_PAGE_DEFAULT_LIMIT = 100
export const SUBAGENT_ENTRIES_PAGE_MAX_LIMIT = 500

export interface ProviderUsage {
  inputTokens?: number
  outputTokens?: number
  cachedInputTokens?: number
  costUsd?: number
}

export interface SubagentPendingTool {
  toolUseId: string
  toolKind: "ask_user_question" | "exit_plan_mode"
  input: JsonObject
  requestedAt: number
}

export interface SubagentRunSnapshot {
  runId: string
  chatId: string
  subagentId: string | null
  subagentName: string
  label: string | null
  provider: AgentProvider
  model: string
  status: SubagentRunStatus
  parentUserMessageId: string
  parentRunId: string | null
  depth: number
  startedAt: number
  finishedAt: number | null
  finalText: string | null
  error: { code: SubagentErrorCode; message: string } | null
  usage: ProviderUsage | null
  entries: TranscriptEntry[]
  entriesDropped: number
  pendingTool: SubagentPendingTool | null
}

export const SUBAGENT_RECENT_ENTRY_LIMIT = 8

export type SubagentRunSummary = Omit<SubagentRunSnapshot, "entries" | "entriesDropped"> & {
  entryCount: number
  recentEntries: TranscriptEntry[]
}

export type LoopRowStatus = "pending" | "blocked" | "running" | "done" | "failed" | "missing"

export interface LoopRow {
  runId: string
  label: string
  status: LoopRowStatus
  startedAt: number
  finishedAt: number | null
}

export interface LoopRateLimitInfo {
  scheduleId: string
  resetAt: number
  tz: string
  scheduled: boolean
}

export interface LoopProgressSnapshot {
  chatId: string
  armed: boolean
  rows: LoopRow[]
  rateLimit: LoopRateLimitInfo | null
  completed: number
  total: number
  legacyUnfinished: number
}


export const isSubagentContextScope = oneOf(SUBAGENT_CONTEXT_SCOPES)

export const isSubagentTriggerMode = oneOf(SUBAGENT_TRIGGER_MODES)
