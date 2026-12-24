import { oneOf } from "#shared/vocab.ts"
import { kannaToolName } from "#shared/tools.ts"
import type { AgentProvider } from "#shared/core-types.ts"
import type { CronRunTag } from "#shared/cron/types.ts"
import type { InboxActivityItem } from "#shared/inbox/types.ts"
import { isJsonObject, type JsonValue } from "#shared/json.ts"
import { providerUsesSdkSession } from "#shared/provider-model-types.ts"
import { cronTimeBudgetNotice } from "#shared/run-time.ts"

export const HARNESS_PROBLEM_KINDS = ["missing_file", "credential", "tool_failure", "environment", "task_unclear", "other"] as const
export type HarnessProblemKind = (typeof HARNESS_PROBLEM_KINDS)[number]
export const isHarnessProblemKind = oneOf(HARNESS_PROBLEM_KINDS)

export const HARNESS_PROBLEM_ORIGINS = ["chat", "subagent", "cron", "loop", "inbox"] as const
export type HarnessProblemOrigin = (typeof HARNESS_PROBLEM_ORIGINS)[number]
const isHarnessProblemOrigin = oneOf(HARNESS_PROBLEM_ORIGINS)

export const HARNESS_PROBLEM_SUMMARY_MAX_CHARS = 300
export const HARNESS_PROBLEM_DETAIL_MAX_CHARS = 4000
export const HARNESS_PROBLEM_PATH_MAX_CHARS = 1000

export const HARNESS_PROBLEM_KIND_LABELS: Readonly<Record<HarnessProblemKind, string>> = {
  missing_file: "Missing file",
  credential: "Credential",
  tool_failure: "Tool failure",
  environment: "Environment",
  task_unclear: "Task unclear",
  other: "Problem",
}

export const REPORT_PROBLEM_TOOL_NAME = kannaToolName("report_problem")

export interface HarnessProblemInput {
  kind: HarnessProblemKind
  summary: string
  detail?: string
  path?: string
}

export interface HarnessProblemReport extends HarnessProblemInput {
  origin: HarnessProblemOrigin
  runId?: string
  cronRun?: CronRunTag
}

export const HARNESS_PROBLEM_RETRY_ROUTES = ["chat", "cron", "cron_chat_fallback", "loop_resumed", "loop_running"] as const
export type HarnessProblemRetryRoute = (typeof HARNESS_PROBLEM_RETRY_ROUTES)[number]
export const isHarnessProblemRetryRoute = oneOf(HARNESS_PROBLEM_RETRY_ROUTES)

export const HARNESS_PROBLEM_RETRY_NOTE_MAX_CHARS = 200

export type HarnessProblemRetryMark = NonNullable<InboxActivityItem["retried"]>

const RETRY_ROUTE_LINES: Readonly<Record<HarnessProblemRetryRoute, string>> = {
  chat: "Sent to the chat.",
  cron: "Ran the cron job again.",
  cron_chat_fallback: "The cron job could not run now, so this went to the chat.",
  loop_resumed: "Resumed the loop.",
  loop_running: "The loop is running and will pick it up.",
}

export function harnessProblemRetryLine(route: HarnessProblemRetryRoute): string {
  return RETRY_ROUTE_LINES[route]
}

export function harnessProblemRetryTakesNote(origin: HarnessProblemOrigin): boolean {
  return origin !== "loop"
}

export function cleanHarnessProblemRetryNote(note: string | undefined): string | undefined {
  const flat = (note ?? "").replace(/\s+/g, " ").trim().slice(0, HARNESS_PROBLEM_RETRY_NOTE_MAX_CHARS)
  return flat.length === 0 ? undefined : flat
}

export function renderHarnessProblemRetryNote(note: string): string {
  return `Note from the user: ${note}`
}

export function renderHarnessProblemRetryMessage(problem: Pick<ReportedHarnessProblem, "kind" | "summary">, note: string | undefined): string {
  return [
    `You reported ${HARNESS_PROBLEM_KIND_LABELS[problem.kind]}: ${problem.summary}`,
    ...(note === undefined ? [] : [renderHarnessProblemRetryNote(note)]),
    "Retry the work that it blocked.",
  ].join("\n\n")
}

export interface ReportedHarnessProblem {
  chatId: string
  reportedAt: number
  origin: HarnessProblemOrigin
  kind: HarnessProblemKind
  summary: string
  cronRun?: CronRunTag
}

function cronRunTagOf(value: JsonValue | undefined): CronRunTag | undefined {
  if (value === undefined || !isJsonObject(value)) return undefined
  const { jobId, runId, originChatId } = value
  if (typeof jobId !== "string" || typeof runId !== "string" || typeof originChatId !== "string") return undefined
  return { jobId, runId, originChatId }
}

export function reportedHarnessProblem(payload: JsonValue): ReportedHarnessProblem | null {
  if (!isJsonObject(payload)) return null
  const { chatId, timestamp, origin, problemKind, summary } = payload
  if (typeof chatId !== "string" || typeof timestamp !== "number" || typeof summary !== "string") return null
  if (typeof origin !== "string" || !isHarnessProblemOrigin(origin)) return null
  if (typeof problemKind !== "string" || !isHarnessProblemKind(problemKind)) return null
  const cronRun = cronRunTagOf(payload.cronRun)
  return { chatId, reportedAt: timestamp, origin, kind: problemKind, summary, ...(cronRun === undefined ? {} : { cronRun }) }
}

export interface RetriedHarnessProblem {
  chatId: string
  reportedAt: number
  route: HarnessProblemRetryRoute
}

export function retriedHarnessProblem(payload: JsonValue): RetriedHarnessProblem | null {
  if (!isJsonObject(payload)) return null
  const { chatId, reportedAt, route } = payload
  if (typeof chatId !== "string" || typeof reportedAt !== "number") return null
  if (typeof route !== "string" || !isHarnessProblemRetryRoute(route)) return null
  return { chatId, reportedAt, route }
}

export type UnattendedRunKind = "cron" | "loop_worker" | "background_subagent"

const DONE_MEANS: Readonly<Record<UnattendedRunKind, string>> = {
  cron: "the instruction is carried out",
  loop_worker: "your task is completed and committed",
  background_subagent: "the delegated task is finished",
}

export function unattendedFraming(run: UnattendedRunKind, provider: AgentProvider, timeBudgetMinutes?: number): string {
  const whenStopped = providerUsesSdkSession(provider)
    ? `call ${REPORT_PROBLEM_TOOL_NAME} with what stopped it`
    : "state the problem plainly at the top of your final reply"
  return [
    "This run is unattended, so no one is watching it live.",
    `It is done when ${DONE_MEANS[run]}.`,
    `If something in the task or environment stops the work, such as a missing file or a credential that does not work, ${whenStopped}.`,
    ...(timeBudgetMinutes === undefined ? [] : [cronTimeBudgetNotice(timeBudgetMinutes)]),
  ].join(" ")
}
