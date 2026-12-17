
import type { TranscriptEntry } from "#shared/types.ts"
import type { ActiveTurn, ClaudeSessionState, StartingTurn } from "#server/claude-session-state.ts"
import { discardedToolResult, type PendingToolSlots } from "#server/pending-tool-slot.ts"
import {
  interruptWithGrace,
  type HarnessTurn,
} from "#server/harness-types.ts"
import { logClaudeSteer } from "#server/claude-steer-log.ts"
import { timestamped } from "#shared/transcript-entry.ts"


interface DrainingStreamsMap {
  get(chatId: string): { turn: HarnessTurn } | undefined
  delete(chatId: string): boolean
}

interface CancelStore {
  appendMessage(chatId: string, entry: TranscriptEntry): Promise<void>
  recordTurnCancelled(chatId: string): Promise<void>
}

interface ActiveTurnsMap {
  get(chatId: string): ActiveTurn | undefined
  delete(chatId: string): boolean
}

interface StartingTurnsMap {
  get(chatId: string): StartingTurn | undefined
  delete(chatId: string): boolean
}

interface ClaudeSessionsMap {
  get(chatId: string): ClaudeSessionState | undefined
}


export interface CancelHandlerDeps {
  drainingStreams: DrainingStreamsMap

  rejectPendingResolversForChat(chatId: string): void

  cancelChatInOrchestrator(chatId: string): void

  activeTurns: ActiveTurnsMap

  pendingTools: PendingToolSlots

  startingTurns: StartingTurnsMap

  store: CancelStore

  claudeSessions: ClaudeSessionsMap

  closeClaudeSession(chatId: string, session: ClaudeSessionState): void

  emitStateChange(chatId: string): void
}


export async function cancelChat(
  deps: CancelHandlerDeps,
  chatId: string,
  options?: { hideInterrupted?: boolean },
): Promise<void> {
  const draining = deps.drainingStreams.get(chatId)
  if (draining) {
    draining.turn.close()
    deps.drainingStreams.delete(chatId)
  }

  deps.rejectPendingResolversForChat(chatId)
  deps.cancelChatInOrchestrator(chatId)

  const parked = deps.pendingTools.takeAny(chatId)
  if (parked) {
    const result = discardedToolResult(parked.tool)
    await deps.store.appendMessage(
      chatId,
      timestamped({
        kind: "tool_result",
        toolId: parked.toolUseId,
        content: result,
      }),
    )
    parked.resolve(result)
  }

  const active = deps.activeTurns.get(chatId)
  if (!active) {
    const starting = deps.startingTurns.get(chatId)
    if (starting) {
      starting.cancelRequested = true
      deps.startingTurns.delete(chatId)
      await deps.store.appendMessage(
        chatId,
        timestamped({ kind: "interrupted", hidden: options?.hideInterrupted }),
      )
      await deps.store.recordTurnCancelled(chatId)
      deps.emitStateChange(chatId)
      return
    }

    const session = deps.claudeSessions.get(chatId)
    if (session?.selfWakeActive) {
      session.cancelSelfWake()
      await deps.store.appendMessage(
        chatId,
        timestamped({ kind: "interrupted", hidden: options?.hideInterrupted }),
      )
      deps.emitStateChange(chatId)
      await interruptWithGrace(session.session)
    }
    return
  }

  logClaudeSteer("cancel_requested", {
    chatId,
    provider: active.provider,
    activePromptSeq: active.claudePromptSeq ?? null,
  })

  if (active.cancelRequested) return
  active.cancelRequested = true

  await deps.store.appendMessage(
    chatId,
    timestamped({ kind: "interrupted", hidden: options?.hideInterrupted }),
  )
  await deps.store.recordTurnCancelled(chatId)
  active.cancelRecorded = true
  active.hasFinalResult = true

  deps.activeTurns.delete(chatId)

  if (active.provider === "claude") {
    deps.claudeSessions.get(chatId)?.suppressBackgroundWake()
  }

  if (active.provider === "claude" && active.claudePromptSeq != null) {
    const session = deps.claudeSessions.get(chatId)
    session?.cancelPrompt(active.claudePromptSeq)
  }

  deps.emitStateChange(chatId)
  logClaudeSteer("cancel_active_turn_deleted", {
    chatId,
    provider: active.provider,
    activePromptSeq: active.claudePromptSeq ?? null,
  })

  await interruptWithGrace(active.turn)
  active.turn.close()

  const session = deps.claudeSessions.get(chatId)
  if (session && session.injectedPromptIds.size > 0) deps.closeClaudeSession(chatId, session)
}
