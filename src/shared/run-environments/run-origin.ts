import type { CommandOrigin } from "#shared/command-origin.ts"
import type { CronRunTag } from "#shared/cron/types.ts"
import { oneOf } from "#shared/vocab.ts"

export const RUN_ORIGINS = ["user", "loop", "cron", "subagent", "webhook", "board", "peer", "agent"] as const
export type RunOrigin = (typeof RUN_ORIGINS)[number]
export const isRunOrigin = oneOf(RUN_ORIGINS)

export function runOriginOf(message: {
  readonly runOrigin?: RunOrigin
  readonly origin?: CommandOrigin
  readonly autoContinue?: { readonly scheduleId: string }
  readonly cronRun?: CronRunTag
}): RunOrigin {
  if (message.runOrigin) return message.runOrigin
  if (message.cronRun) return "cron"
  if (message.autoContinue) return "loop"
  if (message.origin) return message.origin.kind === "peer_chat" ? "peer" : "agent"
  return "user"
}

export function isTypedRun(origin: RunOrigin): boolean {
  return origin === "user"
}
