import { isJsonObject, type JsonValue } from "#shared/json.ts"
import type { BusEnvelope } from "#shared/service-bus/envelope.ts"
import { BUS_SUBJECT_PREFIX } from "#shared/service-bus/envelope.ts"
import { namedBusSubject } from "#shared/service-bus/subjects.ts"
import { HARNESS_PROBLEM_KIND_LABELS, isHarnessProblemKind } from "#shared/harness-problem.ts"
import { INBOX_MESSAGE_TEXT_MAX_CHARS, INBOX_PREVIEW_MAX_CHARS } from "#shared/inbox/types.ts"

const HARNESS_PROBLEM = namedBusSubject("harnessProblem")
const CRON_RUN_OUTCOME = namedBusSubject("cronRunOutcome")
const LOOP_RUN_OUTCOME = namedBusSubject("loopRunOutcome")

const FIXED_TITLES: Readonly<Record<string, string>> = {
  [namedBusSubject("turnStarted")]: "Turn started",
  [namedBusSubject("turnFinished")]: "Turn finished",
  [namedBusSubject("turnFailed")]: "Turn failed",
  [namedBusSubject("turnCancelled")]: "Turn cancelled",
  [namedBusSubject("chatCreated")]: "Session created",
  [namedBusSubject("chatRenamed")]: "Session renamed",
  [namedBusSubject("chatDeleted")]: "Session deleted",
  [namedBusSubject("chatArchived")]: "Session archived",
  [namedBusSubject("projectOpened")]: "Project opened",
  [namedBusSubject("projectRemoved")]: "Project hidden",
  [namedBusSubject("projectDeleted")]: "Project deleted",
  [namedBusSubject("subagentStarted")]: "Subagent started",
  [namedBusSubject("subagentCompleted")]: "Subagent completed",
  [namedBusSubject("subagentFailed")]: "Subagent failed",
  [namedBusSubject("subagentCancelled")]: "Subagent cancelled",
  [namedBusSubject("toolRequestPut")]: "Tool approval needed",
  [namedBusSubject("toolRequestResolved")]: "Tool request resolved",
  [namedBusSubject("cronArmed")]: "Cron job armed",
  [namedBusSubject("cronDisarmed")]: "Cron job disarmed",
  [namedBusSubject("cronRunStarted")]: "Cron run started",
  [namedBusSubject("cronRunSkipped")]: "Cron run skipped",
  [namedBusSubject("loopArmed")]: "Loop armed",
  [namedBusSubject("loopDisarmed")]: "Loop disarmed",
  [namedBusSubject("harnessProblemRetried")]: "Problem retried",
  [namedBusSubject("queueEnqueued")]: "Message queued",
  [namedBusSubject("queueRemoved")]: "Queued message removed",
}

const PREVIEW_KEYS: readonly string[] = ["error", "title", "name", "content", "message", "instruction", "reason"]

function outcomeOk(payload: JsonValue): boolean | null {
  return isJsonObject(payload) && typeof payload.ok === "boolean" ? payload.ok : null
}

function harnessProblemTitle(payload: JsonValue): string {
  const kind = isJsonObject(payload) ? payload.problemKind : undefined
  return typeof kind === "string" && isHarnessProblemKind(kind) ? `${HARNESS_PROBLEM_KIND_LABELS[kind]} problem reported` : "Problem reported"
}

function harnessProblemSummary(payload: JsonValue): string | null {
  return isJsonObject(payload) && typeof payload.summary === "string" ? payload.summary : null
}

export function readableEventTitle(subject: string): string {
  const fixed = FIXED_TITLES[subject]
  if (fixed !== undefined) return fixed
  const suffix = subject.startsWith(`${BUS_SUBJECT_PREFIX}.`) ? subject.slice(BUS_SUBJECT_PREFIX.length + 1) : subject
  const words = suffix.split(/[._\s]+/).flatMap((part) => part.split(/(?=[A-Z])/)).filter((word) => word.length > 0).map((word) => word.toLowerCase())
  if (words.length === 0) return subject
  const sentence = words.join(" ")
  return sentence.charAt(0).toUpperCase() + sentence.slice(1)
}

function titleFor(envelope: BusEnvelope): string {
  if (envelope.subject === HARNESS_PROBLEM) return harnessProblemTitle(envelope.payload)
  if (envelope.subject === CRON_RUN_OUTCOME || envelope.subject === LOOP_RUN_OUTCOME) {
    const family = envelope.subject === CRON_RUN_OUTCOME ? "Cron run" : "Loop run"
    const ok = outcomeOk(envelope.payload)
    return ok === null ? family : `${family} ${ok ? "ok" : "failed"}`
  }
  return readableEventTitle(envelope.subject)
}

function truncate(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim()
  return flat.length > INBOX_PREVIEW_MAX_CHARS ? `${flat.slice(0, INBOX_PREVIEW_MAX_CHARS - 1)}…` : flat
}

function keyedText(payload: JsonValue): string | null {
  if (!isJsonObject(payload)) return null
  for (const key of PREVIEW_KEYS) {
    const value = payload[key]
    if (typeof value === "string" && value.trim().length > 0) return value
  }
  return null
}

function fullTextOf(payload: JsonValue): string {
  if (typeof payload === "string") return payload
  return keyedText(payload) ?? JSON.stringify(payload)
}

export function describeEnvelope(envelope: BusEnvelope): { title: string; preview: string } {
  const keyed = envelope.subject === HARNESS_PROBLEM ? harnessProblemSummary(envelope.payload) : keyedText(envelope.payload)
  return { title: titleFor(envelope), preview: keyed === null ? "" : truncate(keyed) }
}

export function describeMessageText(payload: JsonValue): { preview: string; text?: string } {
  const full = fullTextOf(payload).trim()
  const preview = truncate(full)
  const text = full.slice(0, INBOX_MESSAGE_TEXT_MAX_CHARS)
  return text === preview ? { preview } : { preview, text }
}
