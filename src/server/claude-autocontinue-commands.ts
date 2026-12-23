
import type { ChatAttachment, QueuedChatMessage, TranscriptEntry } from "#shared/types.ts"
import { AUTO_CONTINUE_EVENT_VERSION, isAutoContinueScheduleEvent, type AutoContinueScheduleEvent, type ChatAutomationEvent } from "#server/auto-continue/events.ts"
import { deriveChatSchedules } from "#server/auto-continue/read-model.ts"
import type { SendMessageOptions } from "#server/claude-turn-starter-types.ts"
import { appendTurnError } from "#server/claude-turn-outcome.ts"
import { errorMessage } from "#shared/errors.ts"
import { addCounter, AUTOCONTINUE_FIRED } from "#server/observability.ts"


interface AutoContinueScheduleManager {
  onEvent(event: AutoContinueScheduleEvent): void
}

interface AutoContinueCommandStore {
  appendAutoContinueEvent(event: ChatAutomationEvent): Promise<void>
  getAutoContinueEvents(chatId: string): ChatAutomationEvent[]
  getChat(chatId: string): { id: string } | null | undefined
  appendMessage(chatId: string, entry: TranscriptEntry): Promise<void>
}


export interface AutoContinueCommandDeps {
  autoResumeByChat: Pick<Map<string, boolean>, "get">

  getAutoResumePreference(): boolean

  store: AutoContinueCommandStore

  scheduleManager: AutoContinueScheduleManager | null

  emitStateChange(chatId: string): void

  deliverPrompt(
    chatId: string,
    content: string,
    attachments: ChatAttachment[],
    options?: SendMessageOptions,
  ): Promise<QueuedChatMessage>
}


export function resolveAutoResumeFor(deps: AutoContinueCommandDeps, chatId: string): boolean {
  const cached = deps.autoResumeByChat.get(chatId)
  if (typeof cached === "boolean") return cached
  return deps.getAutoResumePreference()
}

export async function emitAutoContinueEvent(
  deps: AutoContinueCommandDeps,
  event: ChatAutomationEvent,
): Promise<void> {
  await deps.store.appendAutoContinueEvent(event)
  if (isAutoContinueScheduleEvent(event)) deps.scheduleManager?.onEvent(event)
  deps.emitStateChange(event.chatId)
}

export function getChatSchedule(
  deps: AutoContinueCommandDeps,
  chatId: string,
  scheduleId: string,
) {
  const events = deps.store.getAutoContinueEvents(chatId)
  return deriveChatSchedules(events, chatId).schedules[scheduleId]
}

export function requireFuture(scheduledAt: number, now: number = Date.now()): void {
  if (scheduledAt <= now) throw new Error("scheduledAt must be in the future")
}

export async function fireAutoContinue(
  deps: AutoContinueCommandDeps,
  chatId: string,
  scheduleId: string,
): Promise<void> {
  if (!deps.store.getChat(chatId)) return

  const schedule = getChatSchedule(deps, chatId, scheduleId)
  if (schedule?.state === "fired" || schedule?.state === "cancelled") return
  const promptToReplay = schedule?.prompt ?? "continue"

  const event: AutoContinueScheduleEvent = {
    v: AUTO_CONTINUE_EVENT_VERSION,
    kind: "auto_continue_fired",
    timestamp: Date.now(),
    chatId,
    scheduleId,
  }
  try {
    await deps.store.appendAutoContinueEvent(event)
    deps.scheduleManager?.onEvent(event)
    await deps.deliverPrompt(chatId, promptToReplay, [], { autoContinue: { scheduleId } })
    addCounter(AUTOCONTINUE_FIRED, 1)
  } catch (error) {
    await appendTurnError(deps.store, chatId, `Auto-continue failed: ${errorMessage(error)}`)
  }

  deps.emitStateChange(chatId)
}

export async function acceptAutoContinue(
  deps: AutoContinueCommandDeps,
  chatId: string,
  scheduleId: string,
  scheduledAt: number,
): Promise<void> {
  const schedule = getChatSchedule(deps, chatId, scheduleId)
  if (!schedule) throw new Error("Schedule not found")
  if (schedule.state !== "proposed") throw new Error("Schedule not pending")
  requireFuture(scheduledAt)

  await emitAutoContinueEvent(deps, {
    v: AUTO_CONTINUE_EVENT_VERSION,
    kind: "auto_continue_accepted",
    timestamp: Date.now(),
    chatId,
    scheduleId,
    scheduledAt,
    tz: schedule.tz,
    source: "user",
    resetAt: schedule.resetAt,
    detectedAt: schedule.detectedAt,
  })
}

export async function rescheduleAutoContinue(
  deps: AutoContinueCommandDeps,
  chatId: string,
  scheduleId: string,
  scheduledAt: number,
): Promise<void> {
  const schedule = getChatSchedule(deps, chatId, scheduleId)
  if (!schedule || schedule.state !== "scheduled") throw new Error("Schedule not active")
  requireFuture(scheduledAt)

  await emitAutoContinueEvent(deps, {
    v: AUTO_CONTINUE_EVENT_VERSION,
    kind: "auto_continue_rescheduled",
    timestamp: Date.now(),
    chatId,
    scheduleId,
    scheduledAt,
  })
}

export async function cancelAutoContinue(
  deps: AutoContinueCommandDeps,
  chatId: string,
  scheduleId: string,
  reason: "user" | "chat_deleted",
): Promise<void> {
  const schedule = getChatSchedule(deps, chatId, scheduleId)
  if (!schedule) return
  if (schedule.state !== "proposed" && schedule.state !== "scheduled") return

  await emitAutoContinueEvent(deps, {
    v: AUTO_CONTINUE_EVENT_VERSION,
    kind: "auto_continue_cancelled",
    timestamp: Date.now(),
    chatId,
    scheduleId,
    reason,
  })
}
