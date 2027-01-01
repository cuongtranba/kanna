import { HARNESS_TRAITS, PROVIDER_RUN_TRAITS, RUN_HARNESSES, type RunHarness } from "#shared/run-environments/provider-traits.ts"
import type { RunOrigin } from "#shared/run-environments/run-origin.ts"
import type { RunningRunRow, WaitingRunRow } from "#shared/run-environments/runs-snapshot.ts"
import type { RunEnvironmentPublic } from "#shared/run-environments/settings.ts"
import type { QuotaWindowId } from "#shared/run-environments/wait-reason.ts"
import { formatStartedClock } from "#client/lib/formatters.ts"

const DAY_MS = 24 * 60 * 60_000
const FREE_TILES_SHOWN = 12

const ORIGIN_LABELS: Readonly<Record<RunOrigin, string | null>> = {
  user: null,
  loop: "Loop run",
  cron: "Scheduled run",
  subagent: "Subagent run",
  webhook: "Webhook run",
  board: "Board run",
  peer: "Message from another session",
  agent: "Automatic run",
}

const QUOTA_WINDOW_NAMES: Readonly<Record<QuotaWindowId, string>> = { fiveHour: "5-hour", weekly: "weekly" }

export function runOriginLabel(origin: RunOrigin): string | null {
  return ORIGIN_LABELS[origin]
}

export function momentLabel(at: number, now: number): string {
  const clock = formatStartedClock(at)
  const date = new Date(at)
  if (date.toDateString() === new Date(now).toDateString()) return clock
  if (at - now < 6 * DAY_MS) return `${date.toLocaleDateString("en-US", { weekday: "long" })} ${clock}`
  return `${date.toLocaleDateString("en-US", { month: "short", day: "numeric" })} ${clock}`
}

function slotsFullText(sharedSlots: number, environmentName: string): string {
  if (sharedSlots === 1) return `The shared slot on ${environmentName} is in use.`
  const all = sharedSlots === 2 ? "Both" : `All ${sharedSlots}`
  return `${all} shared slots on ${environmentName} are in use.`
}

export function waitReasonText({ reason, origin }: Pick<WaitingRunRow, "origin" | "reason">, environmentName: string): string {
  switch (reason.kind) {
    case "slots_full":
      return origin === "user" ? `Every slot on ${environmentName} is in use.` : slotsFullText(reason.sharedSlots, environmentName)
    case "provider_limit": return `${HARNESS_TRAITS[reason.harness].label} is at its limit of ${reason.limit} on ${environmentName}.`
    case "provider_not_allowed": return `${HARNESS_TRAITS[reason.harness].label} may not run on ${environmentName}.`
    case "quota_paused":
      return `${HARNESS_TRAITS[reason.harness].label} has used ${Math.round(reason.usedPercent)}% of its ${QUOTA_WINDOW_NAMES[reason.window]} quota.`
    case "quota_reached": return `${HARNESS_TRAITS[reason.harness].label} has used all of its ${QUOTA_WINDOW_NAMES[reason.window]} quota.`
    case "needs_answer": return "Needs your approval. Its slot is released; it goes first in line once you answer."
    case "needs_run": return "Waits for a subagent or another session. Its slot is released; it goes first in line afterwards."
  }
}

export function waitingLine(run: WaitingRunRow, environmentName: string, now: number): string {
  const parts = [
    runOriginLabel(run.origin) && `${runOriginLabel(run.origin)}.`,
    waitReasonText(run, environmentName),
    run.startsAt !== null && `Starts ${momentLabel(run.startsAt, now)}.`,
  ]
  return parts.filter(Boolean).join(" ")
}

export function sharedFolderWarning(running: readonly RunningRunRow[], chatId: string): string | null {
  const beside = new Set(running.filter((run) => run.chatId === chatId).flatMap((run) => run.sharesFolderWith))
  const [first] = beside
  if (first === undefined) return null
  const title = running.find((run) => run.chatId === first)?.title
  const name = title ? `"${title}"` : "Another session"
  const others = beside.size - 1
  const who = others === 0 ? `${name} is` : `${name} and ${others} other ${others === 1 ? "chat" : "chats"} are`
  return `${who} working in the same folder. You can overwrite each other's files.`
}

const FREED_BY_MOVING: ReadonlySet<WaitingRunRow["reason"]["kind"]> = new Set(["slots_full", "provider_limit", "provider_not_allowed"])

export function cloudForWaitingRun(
  run: WaitingRunRow,
  environments: readonly RunEnvironmentPublic[],
): RunEnvironmentPublic | null {
  const { harness, runsInCloud } = PROVIDER_RUN_TRAITS[run.provider]
  const movable = runsInCloud && !run.resuming && run.origin !== "subagent" && FREED_BY_MOVING.has(run.reason.kind)
  if (!movable) return null
  return environments.find((environment) =>
    environment.kind === "cloud" && environment.enabled && environment.id !== run.environmentId && environment.providers[harness].allowed) ?? null
}

export interface SlotOverview {
  readonly inUse: readonly RunningRunRow[]
  readonly freeKept: number
  readonly freeShared: number
  readonly hiddenFree: number
}

export function slotOverview(environment: RunEnvironmentPublic, running: readonly RunningRunRow[]): SlotOverview {
  const inUse = running.filter((run) => run.environmentId === environment.id)
  const keptInUse = inUse.filter((run) => run.slot === "kept").length
  const free = Math.max(0, environment.slots - inUse.length)
  const freeKept = Math.min(free, Math.max(0, environment.keptSlots - keptInUse))
  const freeShared = free - freeKept
  const shownKept = Math.min(freeKept, FREE_TILES_SHOWN)
  const shownShared = Math.min(freeShared, FREE_TILES_SHOWN - shownKept)
  return { inUse, freeKept: shownKept, freeShared: shownShared, hiddenFree: free - shownKept - shownShared }
}

export function allowedHarnesses(environment: RunEnvironmentPublic): RunHarness[] {
  return RUN_HARNESSES.filter((harness) => environment.providers[harness].allowed)
}

export function canStartText(environment: RunEnvironmentPublic): string {
  const labels = allowedHarnesses(environment).map((harness) => HARNESS_TRAITS[harness].label)
  const last = labels.pop()
  if (last === undefined) return "No provider is allowed here"
  return `${labels.length > 0 ? `${labels.join(", ")} or ${last}` : last} can start`
}

export function environmentDescription({ kind, folderPolicy }: Pick<RunEnvironmentPublic, "kind" | "folderPolicy">): string {
  if (kind === "cloud") return "Runs on Anthropic's servers. Claude Code only, needs a GitHub remote."
  return folderPolicy === "worktree" ? "Local processes. One worktree per run." : "Local processes. Runs work in the project folder."
}
