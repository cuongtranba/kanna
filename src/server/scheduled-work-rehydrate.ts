import { isAutoContinueScheduleEvent } from "#server/auto-continue/events.ts"
import type { ScheduleManager } from "#server/auto-continue/schedule-manager.ts"
import type { AgentCoordinator } from "#server/agent-coordinator.ts"
import type { CronScheduler } from "#server/cron/scheduler.ts"
import type { EventStore } from "#server/event-store.ts"
import { queueResumeForCrashedTurns } from "#server/restart-resume.ts"
import { recoverQueuedMessages } from "#server/queued-message-recovery.ts"
import { log } from "#shared/log.ts"

export function rehydrateScheduledWork(services: {
  store: EventStore
  agent: AgentCoordinator
  scheduleManager: ScheduleManager
  cronScheduler: CronScheduler
}): void {
  const { store, agent, scheduleManager, cronScheduler } = services
  scheduleManager.rehydrate(
    store
      .listAutoContinueChats()
      .flatMap((chatId) => store.getAutoContinueEvents(chatId))
      .filter(isAutoContinueScheduleEvent),
  )
  const cronChatIds = store.listAutoContinueChats()
  const missedCronFires = cronScheduler.rehydrate(
    cronChatIds.flatMap((chatId) => store.getAutoContinueEvents(chatId)),
  )
  void agent.reconcileCronRunsAtBoot(missedCronFires, cronChatIds).catch((error) => {
    log.error("[kanna/cron] boot reconciliation failed:", String(error))
  })

  void agent.placement.resumeCloudTurns().then(async () => {
    agent.placement.followCloudSessions()
    const crashed = await queueResumeForCrashedTurns({ store, now: () => Date.now() })
    if (crashed.length > 0) {
      log.info("[kanna] resuming turns cut off by a crash", { chats: crashed.length })
    }
  }).then(() => recoverQueuedMessages({
    listChatsWithQueuedMessages: () => store.listChatsWithQueuedMessages(),
    maybeStartNextQueuedMessage: (chatId, opts) => agent.maybeStartNextQueuedMessage(chatId, opts),
  })).then(async (recovered) => {
    if (recovered.length > 0) {
      log.info("[kanna] resumed queued messages after restart", { chats: recovered.length })
    }
    const rearmed = await agent.recoverArmedLoopWakes()
    if (rearmed.length > 0) {
      log.info("[kanna] re-fired lost loop wakes after restart", { chats: rearmed.length })
    }
  })
}
