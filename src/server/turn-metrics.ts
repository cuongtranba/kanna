import { classifyCodexFailure, type CodexErrorInfoTag, type CodexFailureClass } from "#shared/codex-error-classification.ts"
import { splitBilledTokens } from "#shared/token-pricing.ts"
import { isAuthErrorText } from "#server/auto-continue/auth-error-detector.ts"
import {
  AUTH_FAILURE_LABEL,
  RATE_LIMIT_FAILURE_LABEL,
  STREAM_ENDED_WITHOUT_RESULT_REASON,
  TURN_FAILED_FALLBACK_REASON,
} from "#server/claude-turn-failure.ts"
import { isPromptTooLongMessage, isUnresumableSessionMessage } from "#server/claude-prompt-helpers.ts"
import type { ActiveTurn } from "#server/claude-session-state.ts"
import type { TurnOutcome } from "#server/event-store.ts"
import { OAUTH_POOL_UNAVAILABLE_PREFIX } from "#server/oauth-errors.ts"
import { addCounter, recordHistogram, TURN_COST_USD, TURN_DURATION_MS, TURN_TOKENS } from "#server/observability.ts"

export type TurnFailureKind =
  | "rate_limit"
  | "auth"
  | "provider_unavailable"
  | "provider_rejected"
  | "context"
  | "session_unresumable"
  | "oauth_pool_unavailable"
  | "stream_ended"
  | "process_exit"
  | "disk_full"
  | "empty_result"
  | "other"

const CODEX_FAILURE_KINDS: Record<Exclude<CodexFailureClass, "unknown">, TurnFailureKind> = {
  quota: "rate_limit",
  auth: "auth",
  transient: "provider_unavailable",
  fatal: "provider_rejected",
}

const REASON_RULES: readonly (readonly [TurnFailureKind, (reason: string) => boolean])[] = [
  ["empty_result", (reason) => reason === "" || reason === TURN_FAILED_FALLBACK_REASON],
  ["rate_limit", (reason) => reason === RATE_LIMIT_FAILURE_LABEL],
  ["auth", (reason) => reason === AUTH_FAILURE_LABEL || isAuthErrorText(reason)],
  ["context", isPromptTooLongMessage],
  ["session_unresumable", isUnresumableSessionMessage],
  ["oauth_pool_unavailable", (reason) => reason.startsWith(OAUTH_POOL_UNAVAILABLE_PREFIX)],
  ["stream_ended", (reason) => reason === STREAM_ENDED_WITHOUT_RESULT_REASON],
  ["process_exit", (reason) => /^Claude Code process exited with code \d+/.test(reason)],
  ["disk_full", (reason) => reason.includes("ENOSPC")],
]

function codexFailureKind(tag: CodexErrorInfoTag | undefined): TurnFailureKind | null {
  if (tag === undefined) return null
  if (tag === "contextWindowExceeded") return "context"
  const failureClass = classifyCodexFailure(tag)
  return failureClass === "unknown" ? null : CODEX_FAILURE_KINDS[failureClass]
}

export function classifyTurnFailure(reason: string, codexErrorInfo?: CodexErrorInfoTag): TurnFailureKind {
  const fromCodex = codexFailureKind(codexErrorInfo)
  if (fromCodex !== null) return fromCodex
  const trimmed = reason.trim()
  return REASON_RULES.find(([, matches]) => matches(trimmed))?.[0] ?? "other"
}

function recordTurnSpend(active: ActiveTurn): void {
  const usage = active.usage
  if (!usage) return
  const attributes = { provider: active.provider, model: active.model }
  for (const [kind, count] of splitBilledTokens(usage)) {
    addCounter(TURN_TOKENS, count, { ...attributes, kind })
  }
  const cost = usage.costUsd
  if (cost !== undefined && Number.isFinite(cost) && cost >= 0) {
    addCounter(TURN_COST_USD, cost, attributes)
  }
}

export function recordTurnTerminalMetrics(
  active: ActiveTurn,
  outcome: TurnOutcome,
  error: string | undefined,
): void {
  const attributes = { provider: active.provider, model: active.model, outcome }
  recordHistogram(
    TURN_DURATION_MS,
    Date.now() - active.startedAt,
    outcome === "failed"
      ? { ...attributes, failure_kind: classifyTurnFailure(error ?? "", active.codexErrorInfo) }
      : attributes,
  )
  recordTurnSpend(active)
}
