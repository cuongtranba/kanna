import { formatCronConfirmRequest } from "#shared/cron/confirm-report.ts"
import type { CronArmSummary } from "#shared/cron/types.ts"
import type { ModelEscalation } from "#server/model-escalation.ts"

export interface CronConfirmDeps {
  escalation: ModelEscalation
}

export interface CronConfirm {
  offer: (chatId: string, jobId: string, summary: CronArmSummary) => Promise<void>
}

export function createCronConfirm(deps: CronConfirmDeps): CronConfirm {
  return {
    offer: async (chatId, jobId, summary) => {
      await deps.escalation.offer(
        chatId,
        jobId,
        formatCronConfirmRequest(summary),
        `cron-confirm-${jobId}`,
      )
    },
  }
}
