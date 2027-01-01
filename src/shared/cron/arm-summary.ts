import type { CronArmSummary, CronMode } from "#shared/cron/types.ts"

export function cronModeConsequence(mode: CronMode): string {
  return mode === "inline" ? "runs in this session, context cleared each cycle" : "a new session per run"
}

export function formatCronArmSummary(summary: CronArmSummary): string {
  const fires = summary.upcomingFires
  return [
    `VALID — ${summary.scheduleHuman}`,
    `instruction: ${summary.instruction}`,
    `mode: ${summary.mode} (${summary.modeConsequence})`,
    `next ${String(fires.length)} runs: ${fires.map((at) => new Date(at).toISOString()).join(", ")}`,
  ].join("\n")
}
