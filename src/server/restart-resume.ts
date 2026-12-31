import { deriveLoopState } from "#server/auto-continue/read-model.ts"
import type { EventStore } from "#server/event-store.ts"
import type { UnfinishedTurn } from "#server/events.ts"
import { addCounter, TURN_RESUMED_AFTER_RESTART } from "#server/observability.ts"
import { log } from "#shared/log.ts"

export const RESTART_RESUME_PROMPT =
  "Kanna restarted while this turn was running (for example for a deploy), so the turn was cut off"
  + " before it finished. Continue the work from where it stopped. A command, edit or subagent that"
  + " was in flight may not have completed, so check its state before you rely on it."

export const RESTART_RESUME_WINDOW_MS = 6 * 60 * 60 * 1000

type ResumeStore = Pick<
  EventStore,
  "getChat" | "getQueuedMessages" | "getAutoContinueEvents" | "enqueueMessage" | "listUnfinishedTurns"
>

type RestartCause = "shutdown" | "crash"

async function queueResume(store: ResumeStore, turn: UnfinishedTurn, cause: RestartCause): Promise<boolean> {
  const { chatId, runOrigin } = turn
  if (runOrigin === "cron") return false
  if (store.getChat(chatId)?.cloudRun?.state === "working") return false
  if (store.getQueuedMessages(chatId).length > 0) return false
  if (deriveLoopState(store.getAutoContinueEvents(chatId), chatId) !== null) return false
  await store.enqueueMessage(chatId, { content: RESTART_RESUME_PROMPT, attachments: [], runOrigin })
  addCounter(TURN_RESUMED_AFTER_RESTART, 1, { cause })
  return true
}

export async function stopTurnsForShutdown(
  deps: { store: ResumeStore },
  chatIds: readonly string[],
  cancel: (chatId: string) => Promise<void>,
): Promise<void> {
  const unfinished = new Map(deps.store.listUnfinishedTurns().map((turn) => [turn.chatId, turn]))
  for (const chatId of chatIds) {
    const turn = unfinished.get(chatId)
    try {
      if (turn) await queueResume(deps.store, turn, "shutdown")
    } catch (error) {
      log.warn("[kanna] could not queue a resume for an interrupted turn", { chatId, error: String(error) })
    }
    await cancel(chatId)
  }
}

export async function queueResumeForCrashedTurns(
  deps: { store: ResumeStore; now: () => number },
): Promise<string[]> {
  const resumed: string[] = []
  const oldestResumable = deps.now() - RESTART_RESUME_WINDOW_MS
  for (const turn of deps.store.listUnfinishedTurns()) {
    if (turn.lastActivityAt < oldestResumable) continue
    try {
      if (await queueResume(deps.store, turn, "crash")) resumed.push(turn.chatId)
    } catch (error) {
      log.warn("[kanna] could not queue a resume for a crashed turn", { chatId: turn.chatId, error: String(error) })
    }
  }
  return resumed
}
