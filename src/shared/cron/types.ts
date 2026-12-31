import type { z } from "zod"
import type { cronFieldSchema, cronJobPatchSchema, cronScheduleSchema } from "#shared/cron/types.schema.ts"
import { FALLBACK_AGENT_PROVIDER, type AgentProvider } from "#shared/core-types.ts"
import type { ModelOptions } from "#shared/provider-model-types.ts"
import { oneOf } from "#shared/vocab.ts"

export const CRON_MODES = ["inline", "spawn"] as const
export type CronMode = (typeof CRON_MODES)[number]
export const isCronMode = oneOf(CRON_MODES)

export const CRON_UPDATE_FIELDS = ["schedule", "mode", "instruction", "model", "effort", "time_budget"] as const
export type CronUpdateField = (typeof CRON_UPDATE_FIELDS)[number]

export type CronField = z.output<typeof cronFieldSchema>

export type CronSchedule = z.output<typeof cronScheduleSchema>

export type CronParsePart =
  | "subcommand"
  | "multiline"
  | "instruction"
  | "mode"
  | "schedule"
  | "schedule_field"

export interface CronParseError {
  part: CronParsePart
  message: string
  input: string
  suggestion?: string
}

export type CronJobPatch = z.output<typeof cronJobPatchSchema>

export type CronCommand =
  | { sub: "help" }
  | { sub: "list" }
  | { sub: "remove"; jobId: string }
  | { sub: "pause"; jobId: string }
  | { sub: "resume"; jobId: string }
  | {
      sub: "arm"
      instruction: string
      mode: CronMode
      schedule: CronSchedule
      scheduleText: string
    }
  | { sub: "update"; jobId: string; patch: CronJobPatch }

export type CronParseResult =
  | { ok: true; command: CronCommand }
  | { ok: false; error: CronParseError }

export type CronSkipReason = "chat_busy" | "previous_run_active" | "background_work_pending" | "server_offline"

export type CronRunStatus = "running" | "completed" | "failed" | "skipped"

export interface CronRunSnapshot {
  runId: string
  firedAt: number
  status: CronRunStatus
  spawnedChatId?: string
  skipReason?: CronSkipReason
  missedCount?: number
  errorCode?: string
}

export interface CronJobSnapshot {
  jobId: string
  instruction: string
  mode: CronMode
  scheduleText: string
  schedule: CronSchedule
  paused: boolean
  armedAt: number
  provider?: AgentProvider
  model?: string
  modelOptions?: ModelOptions
  environmentId?: string
  timeBudgetMinutes?: number
  nextFireAt: number | null
  lastRun: CronRunSnapshot | null
  recentRuns: readonly CronRunSnapshot[]
}

export const MAX_RECENT_CRON_RUNS = 20

export const CRON_TIME_BUDGET_ERROR_CODE = "time_budget"

export function cronJobRunProvider(
  job: Pick<CronJobSnapshot, "provider">,
  chatProvider: AgentProvider | null,
): AgentProvider {
  return job.provider ?? chatProvider ?? FALLBACK_AGENT_PROVIDER
}

export interface CronJobChat {
  provider: AgentProvider | null
  environmentId?: string
}

export function cronJobAsRunIn(job: CronJobSnapshot, chat: CronJobChat): CronJobSnapshot {
  const environmentId = job.environmentId ?? chat.environmentId
  return {
    ...job,
    provider: cronJobRunProvider(job, chat.provider),
    ...(environmentId === undefined ? {} : { environmentId }),
  }
}

export function hasActiveRun(job: CronJobSnapshot): boolean {
  for (const run of job.recentRuns) {
    if (run.status === "skipped") continue
    return run.status === "running"
  }
  return false
}

export interface CronJobsGlobalRow {
  projectId: string
  projectPath: string
  chatId: string
  chatTitle: string
  job: CronJobSnapshot
}

export interface CronJobsGlobalSnapshot {
  rows: readonly CronJobsGlobalRow[]
}

export interface CronRunTag {
  jobId: string
  runId: string
  originChatId: string
}

export interface CronArmSummary {
  jobId: string | null
  instruction: string
  mode: CronMode
  modeConsequence: string
  scheduleText: string
  scheduleHuman: string
  upcomingFires: readonly number[]
  model: string | null
  cwd: string | null
}
