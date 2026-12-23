import type { LimitDetection, LimitDetector } from "#server/auto-continue/limit-detector.ts"
import type { AuthErrorDetection } from "#server/auto-continue/auth-error-detector.ts"
import { isUnresumableSessionMessage, isPromptTooLongMessage } from "#server/claude-prompt-helpers.ts"
import type { ClaudeSessionState } from "#server/claude-session-state.ts"

export interface AuthErrorDetectable {
  detect(chatId: string, error: Error): AuthErrorDetection | null
  detectFromResultText(chatId: string, text: string): AuthErrorDetection | null
}

export interface FailureDetectors {
  limit: LimitDetector
  auth: AuthErrorDetectable
}

export interface TurnFailure {
  limit: LimitDetection | null
  auth: AuthErrorDetection | null
  sessionUnresumable: boolean
  promptTooLong: boolean
}

export type FailureOutcome = "handled" | "unhandled" | "retry_on_fresh_session"

interface FailedResult {
  kind: "result"
  text: string
  debugRaw: string
  startupFailureReason?: string
}

type FailedTurn = FailedResult | { kind: "thrown"; error: Error }

const RESUME_TARGET_NOT_FOUND = "resume_target_not_found"

export const RATE_LIMIT_FAILURE_LABEL = "rate_limit"
export const AUTH_FAILURE_LABEL = "auth_error"
export const TURN_FAILED_FALLBACK_REASON = "Turn failed"
export const STREAM_ENDED_WITHOUT_RESULT_REASON = "session stream ended without a result"

type HandledFailureLabel = typeof RATE_LIMIT_FAILURE_LABEL | typeof AUTH_FAILURE_LABEL

function classifyResultFailure(
  detectors: FailureDetectors,
  chatId: string,
  failed: FailedResult,
): TurnFailure {
  const limit = detectors.limit.detectFromResultText?.(chatId, failed.text) ?? null
  const auth = limit
    ? null
    : detectors.auth.detectFromResultText(chatId, failed.text)
      ?? detectors.auth.detectFromResultText(chatId, failed.debugRaw)
  const texts = [failed.text, failed.debugRaw]
  return {
    limit,
    auth,
    sessionUnresumable: failed.startupFailureReason === RESUME_TARGET_NOT_FOUND
      || texts.some(isUnresumableSessionMessage),
    promptTooLong: texts.some(isPromptTooLongMessage),
  }
}

function classifyThrownFailure(
  detectors: FailureDetectors,
  chatId: string,
  error: Error,
): TurnFailure {
  const limit = detectors.limit.detect(chatId, error)
  const auth = limit ? null : detectors.auth.detect(chatId, error)
  return {
    limit,
    auth,
    sessionUnresumable: isUnresumableSessionMessage(error.message),
    promptTooLong: isPromptTooLongMessage(error.message),
  }
}

export interface FailureHandlers {
  handleLimitDetection(chatId: string, detection: LimitDetection): Promise<boolean>
  handleAuthFailure(session: ClaudeSessionState, detection: AuthErrorDetection): Promise<boolean>
}

export interface FailureSettlement extends FailureDetectors, FailureHandlers {
  recordTurnFailed(chatId: string, reason: string): Promise<void>
  recordTurnError(chatId: string, message: string): Promise<void>
  discardInvalidSession(session: ClaudeSessionState): Promise<void>
}

async function handleDetectedFailure(
  handlers: FailureHandlers,
  session: ClaudeSessionState,
  failure: TurnFailure,
): Promise<HandledFailureLabel | null> {
  if (failure.limit) return (await handlers.handleLimitDetection(session.chatId, failure.limit)) ? RATE_LIMIT_FAILURE_LABEL : null
  if (failure.auth) return (await handlers.handleAuthFailure(session, failure.auth)) ? AUTH_FAILURE_LABEL : null
  return null
}

export async function settleFailedTurn(
  settlement: FailureSettlement,
  session: ClaudeSessionState,
  failed: FailedTurn,
  recordOutcome: boolean,
  freshSessionRetryAvailable = false,
): Promise<FailureOutcome> {
  const failure = failed.kind === "result"
    ? classifyResultFailure(settlement, session.chatId, failed)
    : classifyThrownFailure(settlement, session.chatId, failed.error)
  const label = await handleDetectedFailure(settlement, session, failure)
  if (!recordOutcome) return label !== null ? "handled" : "unhandled"
  if (label !== null) {
    await settlement.recordTurnFailed(session.chatId, label)
    return "handled"
  }
  if (failure.sessionUnresumable && freshSessionRetryAvailable) {
    await settlement.discardInvalidSession(session)
    return "retry_on_fresh_session"
  }
  if (failed.kind === "result") await settlement.recordTurnFailed(session.chatId, failed.text)
  else await settlement.recordTurnError(session.chatId, failed.error.message)
  if (failure.sessionUnresumable || failure.promptTooLong) await settlement.discardInvalidSession(session)
  return "unhandled"
}
