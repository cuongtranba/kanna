
import type { TranscriptEntry } from "#shared/types.ts"
import { AUTO_CONTINUE_EVENT_VERSION, type ChatAutomationEvent, type ChatAutomationEventBase } from "#server/auto-continue/events.ts"
import type { LimitDetection } from "#server/auto-continue/limit-detector.ts"
import type { AuthErrorDetection } from "#server/auto-continue/auth-error-detector.ts"
import { deriveChatSchedules, deriveLoopState, type LoopState } from "#server/auto-continue/read-model.ts"
import { log } from "#shared/log.ts"
import type { OAuthTokenEntry } from "#shared/types.ts"
import type { ActiveTurn, ClaudeSessionState } from "#server/claude-session-state.ts"
import { timestamped } from "#shared/transcript-entry.ts"
import { AUTH_FAILURE_LABEL, RATE_LIMIT_FAILURE_LABEL } from "#server/claude-turn-failure.ts"


export const TOKEN_ROTATION_SCHEDULE_DELAY_MS = 100

export const TOKEN_ROTATION_HERD_STAGGER_MS = 250

export const TOKEN_ROTATION_DEDUPE_WINDOW_MS = 5_000

const ACCOUNT_SWITCH_NOTICE =
  "Continuing on another Claude account. The conversation is kept, but some models cannot read their earlier reasoning from the previous account."


export interface TokenRotationDedupeEntry {
  firstSeenAt: number
  staggerCount: number
}

interface ErrorHandlerOAuthPool {
  markLimited(id: string, resetAt: number): void
  markError(id: string, message: string): void
  pickActive(reservedFor?: string): OAuthTokenEntry | null
  earliestUnlimit(): number | null
}

interface ErrorHandlerStore {
  getAutoContinueEvents(chatId: string): ChatAutomationEvent[]
  appendAutoContinueEvent(event: ChatAutomationEvent): Promise<void>
  recordTurnFailed(chatId: string, error: string): Promise<void>
  appendMessage(chatId: string, entry: TranscriptEntry): Promise<void>
}


export interface SessionErrorHandlerDeps {
  tokenRotationDedupe: Map<string, TokenRotationDedupeEntry>

  claudeSessions: Pick<Map<string, ClaudeSessionState>, "get">

  activeTurns: Pick<Map<string, ActiveTurn>, "get" | "delete">

  oauthPool: ErrorHandlerOAuthPool | null

  store: ErrorHandlerStore

  resolveAutoResumeFor(chatId: string): boolean

  emitAutoContinueEvent(event: ChatAutomationEvent): Promise<void>

  closeClaudeSession(
    chatId: string,
    session: ClaudeSessionState,
    opts?: { keepReservation?: boolean },
  ): void

  now?: () => number
}

function nowOf(deps: SessionErrorHandlerDeps): number {
  return (deps.now ?? Date.now)()
}


export function acquireRotationSlot(
  deps: SessionErrorHandlerDeps,
  tokenId: string | null,
): { extraDelayMs: number; isFirst: boolean } {
  if (!tokenId) return { extraDelayMs: 0, isFirst: true }
  const now = nowOf(deps)
  const existing = deps.tokenRotationDedupe.get(tokenId)
  if (!existing || now - existing.firstSeenAt > TOKEN_ROTATION_DEDUPE_WINDOW_MS) {
    deps.tokenRotationDedupe.set(tokenId, { firstSeenAt: now, staggerCount: 0 })
    return { extraDelayMs: 0, isFirst: true }
  }
  existing.staggerCount += 1
  return { extraDelayMs: existing.staggerCount * TOKEN_ROTATION_HERD_STAGGER_MS, isFirst: false }
}

interface RotationFailure {
  chatId: string
  session: ClaudeSessionState | undefined
  markToken: (pool: ErrorHandlerOAuthPool, tokenId: string) => void
  logMessage: string
  logFields: (tokenId: string | null) => object
  tz: string
  rotationResetAt: (now: number) => number
  failureLabel: string
  fallbackEvent: (base: ChatAutomationEventBase, now: number) => ChatAutomationEvent
}

function hasLiveSchedule(deps: SessionErrorHandlerDeps, chatId: string): boolean {
  return deriveChatSchedules(deps.store.getAutoContinueEvents(chatId), chatId).liveScheduleId !== null
}

async function rotateOrPropose(deps: SessionErrorHandlerDeps, failure: RotationFailure): Promise<boolean> {
  const { chatId, session } = failure
  const failedTokenId = session?.activeTokenId ?? null
  const slot = acquireRotationSlot(deps, failedTokenId)
  if (deps.oauthPool && failedTokenId && slot.isFirst) {
    failure.markToken(deps.oauthPool, failedTokenId)
  }
  const rotationTarget = deps.oauthPool?.pickActive(chatId) ?? null
  const canRotate = rotationTarget !== null
    && (!failedTokenId || rotationTarget.id !== failedTokenId)

  if (deps.oauthPool) {
    log.info(failure.logMessage, {
      chatId,
      ...failure.logFields(failedTokenId),
      nextTokenId: rotationTarget?.id ?? null,
      canRotate,
      herdSlot: slot,
    })
  }

  const now = nowOf(deps)
  const base = eventBase(chatId, now)

  const event: ChatAutomationEvent = canRotate
    ? {
        ...base,
        kind: "auto_continue_accepted",
        scheduledAt: now + TOKEN_ROTATION_SCHEDULE_DELAY_MS + slot.extraDelayMs,
        tz: failure.tz,
        source: "token_rotation",
        resetAt: failure.rotationResetAt(now),
        detectedAt: now,
      }
    : failure.fallbackEvent(base, now)

  if (!canRotate) return proposeOrSchedule(deps, event)

  await deps.emitAutoContinueEvent(event)
  await deps.store.appendMessage(chatId, timestamped({
    kind: "status",
    status: ACCOUNT_SWITCH_NOTICE,
    persistent: true,
    tone: "info",
  }))
  if (session) {
    deps.closeClaudeSession(chatId, session, { keepReservation: true })
    const active = deps.activeTurns.get(chatId)
    if (active) {
      await deps.store.recordTurnFailed(chatId, failure.failureLabel)
      deps.activeTurns.delete(chatId)
    }
  }
  return true
}

function eventBase(chatId: string, now: number): ChatAutomationEventBase {
  return { v: AUTO_CONTINUE_EVENT_VERSION, timestamp: now, chatId, scheduleId: crypto.randomUUID() }
}

async function proposeOrSchedule(deps: SessionErrorHandlerDeps, event: ChatAutomationEvent): Promise<boolean> {
  await deps.emitAutoContinueEvent(event)
  await deps.store.appendMessage(event.chatId, timestamped({
    kind: "auto_continue_prompt",
    scheduleId: event.scheduleId,
  }))
  return true
}

export async function handleLimitDetection(
  deps: SessionErrorHandlerDeps,
  chatId: string,
  detection: LimitDetection,
): Promise<boolean> {
  if (hasLiveSchedule(deps, chatId)) return true
  const loop = deriveLoopState(deps.store.getAutoContinueEvents(chatId), chatId)
  return rotateOrPropose(deps, {
    chatId,
    session: deps.claudeSessions.get(chatId),
    markToken: (pool, tokenId) => { pool.markLimited(tokenId, detection.resetAt) },
    logMessage: "[oauth-pool] rate-limit detected",
    logFields: (tokenId) => ({
      markedLimitedTokenId: tokenId,
      resetAt: new Date(detection.resetAt).toISOString(),
      tz: detection.tz,
    }),
    tz: detection.tz,
    rotationResetAt: () => detection.resetAt,
    failureLabel: RATE_LIMIT_FAILURE_LABEL,
    fallbackEvent: (base, now) => {
      const earliestPoolUnlimit = deps.oauthPool?.earliestUnlimit() ?? null
      const waitUntil = earliestPoolUnlimit !== null
        ? Math.min(detection.resetAt, earliestPoolUnlimit)
        : detection.resetAt
      return limitWaitEvent(deps, { ...detection, resetAt: waitUntil }, loop, base, now)
    },
  })
}

export async function handleLimitDetectionWithoutPool(
  deps: SessionErrorHandlerDeps,
  chatId: string,
  detection: LimitDetection,
): Promise<boolean> {
  if (hasLiveSchedule(deps, chatId)) return true
  const loop = deriveLoopState(deps.store.getAutoContinueEvents(chatId), chatId)
  const now = nowOf(deps)
  return proposeOrSchedule(deps, limitWaitEvent(deps, detection, loop, eventBase(chatId, now), now))
}

function limitWaitEvent(
  deps: SessionErrorHandlerDeps,
  detection: LimitDetection,
  loop: LoopState | null,
  base: ChatAutomationEventBase,
  now: number,
): ChatAutomationEvent {
  if (deps.resolveAutoResumeFor(base.chatId) || loop !== null) {
    return {
      ...base,
      kind: "auto_continue_accepted",
      scheduledAt: detection.resetAt,
      tz: detection.tz,
      source: "auto_setting",
      resetAt: detection.resetAt,
      detectedAt: now,
      ...(loop !== null ? { prompt: loop.prompt } : {}),
    }
  }
  return {
    ...base,
    kind: "auto_continue_proposed",
    detectedAt: now,
    resetAt: detection.resetAt,
    tz: detection.tz,
  }
}

export async function handleAuthFailure(
  deps: SessionErrorHandlerDeps,
  session: ClaudeSessionState,
  detection: AuthErrorDetection,
): Promise<boolean> {
  const chatId = session.chatId
  if (hasLiveSchedule(deps, chatId)) return true
  return rotateOrPropose(deps, {
    chatId,
    session,
    markToken: (pool, tokenId) => { pool.markError(tokenId, detection.reason) },
    logMessage: "[oauth-pool] auth-error detected",
    logFields: (tokenId) => ({ markedErrorTokenId: tokenId, reason: detection.reason }),
    tz: "system",
    rotationResetAt: (now) => now,
    failureLabel: AUTH_FAILURE_LABEL,
    fallbackEvent: (base, now) => ({
      ...base,
      kind: "auto_continue_proposed",
      detectedAt: now,
      resetAt: now,
      tz: "system",
    }),
  })
}
