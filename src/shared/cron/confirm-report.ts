import { formatCronArmSummary } from "#shared/cron/arm-summary.ts"
import { CRON_UPDATE_FIELDS, type CronArmSummary, type CronUpdateField } from "#shared/cron/types.ts"

const CONFIRM_CHANGE_FIELDS = ["schedule", "instruction"] as const satisfies readonly CronUpdateField[]

const CHANGE_OPTIONS = CONFIRM_CHANGE_FIELDS.map((field) => `Change ${field}`)
const CONFIRM_OPTIONS = ["Confirm", ...CHANGE_OPTIONS, "Disarm"]

function isConfirmChangeField(field: CronUpdateField): boolean {
  return CONFIRM_CHANGE_FIELDS.some((changeField) => changeField === field)
}

export function formatCronConfirmChoices(jobId: string): string {
  const otherFields = CRON_UPDATE_FIELDS.filter((field) => !isConfirmChangeField(field)).join(", ")
  return [
    `Call AskUserQuestion with one question and these exact options: ${CONFIRM_OPTIONS.join(" / ")}.`,
    "- Confirm: acknowledge and stop — the job is live.",
    `- ${CHANGE_OPTIONS.join(" or ")}: call update_cron with jobId "${jobId}" and that field — no need to remove and re-arm.`,
    `- Other (free text): the user describes any other change; map it to the matching update_cron field (${otherFields}) and call update_cron with jobId "${jobId}".`,
    `- Disarm: remove the job with \`/cron remove ${jobId}\` and tell them it was removed.`,
  ].join("\n")
}

export function formatCronConfirmRequest(summary: CronArmSummary): string {
  return [
    "The user just armed a cron job by typing a `/cron` command. Present the full configuration and ask them to confirm:",
    formatCronArmSummary(summary),
    formatCronConfirmChoices(summary.jobId ?? "<jobId>"),
    "Note: the job is already running. If it fires before the user answers, the Disarm option removes it.",
  ].join("\n\n")
}
