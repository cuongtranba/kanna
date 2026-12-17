import type { ChatActivity } from "#shared/types.ts"

export function chatHasPendingWork(activity: ChatActivity): boolean {
  return activity.backgroundTasks > 0
    || activity.agents > 0
    || activity.workflow !== null
    || activity.loop !== null
}
