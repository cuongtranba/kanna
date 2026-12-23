import type { JsonObject } from "#shared/json.ts"
import { log } from "#shared/log.ts"


export interface SendToStartingProfile {
  traceId: string
  startedAt: number
}

export function isClaudeSteerLoggingEnabled() {
  return process.env.KANNA_LOG_CLAUDE_STEER === "1"
}

export function logClaudeSteer(stage: string, details?: JsonObject) {
  if (!isClaudeSteerLoggingEnabled()) return
  log.info("[kanna/claude-steer]", JSON.stringify({
    stage,
    ...details,
  }))
}

export function isSendToStartingProfilingEnabled() {
  return process.env.KANNA_PROFILE_SEND_TO_STARTING === "1"
}

export function elapsedProfileMs(startedAt: number) {
  return Number((performance.now() - startedAt).toFixed(1))
}

export function logSendToStartingProfile(
  profile: SendToStartingProfile | null | undefined,
  stage: string,
  details?: JsonObject
) {
  if (!profile || !isSendToStartingProfilingEnabled()) {
    return
  }

  log.info("[kanna/send->starting][server]", JSON.stringify({
    traceId: profile.traceId,
    stage,
    elapsedMs: elapsedProfileMs(profile.startedAt),
    ...details,
  }))
}
