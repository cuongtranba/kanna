import { oneOf } from "./vocab"
import { kannaToolName } from "./tools"
import type { AgentProvider } from "./core-types"
import { providerUsesSdkSession } from "./provider-model-types"
import { cronTimeBudgetNotice } from "./run-time"

export const HARNESS_PROBLEM_KINDS = ["missing_file", "credential", "tool_failure", "environment", "task_unclear", "other"] as const
export type HarnessProblemKind = (typeof HARNESS_PROBLEM_KINDS)[number]
export const isHarnessProblemKind = oneOf(HARNESS_PROBLEM_KINDS)

export const HARNESS_PROBLEM_ORIGINS = ["chat", "subagent", "cron", "loop", "inbox"] as const
export type HarnessProblemOrigin = (typeof HARNESS_PROBLEM_ORIGINS)[number]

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
