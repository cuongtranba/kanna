import { oneOf } from "#shared/vocab.ts"

export const RUN_ORIGINS = ["user", "loop", "cron", "subagent", "webhook", "board", "peer", "agent"] as const
export type RunOrigin = (typeof RUN_ORIGINS)[number]
export const isRunOrigin = oneOf(RUN_ORIGINS)

export function isTypedRun(origin: RunOrigin): boolean {
  return origin === "user"
}
