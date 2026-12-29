
import type { AgentProvider, TranscriptEntry } from "#shared/types.ts"
import { billedUsageOfResult } from "#shared/token-pricing.ts"
import { errorMessage, toError } from "#shared/errors.ts"
import type { HarnessTurn } from "#server/harness-types.ts"
import { markTurnStarted, type ActiveTurn } from "#server/claude-session-state.ts"
import type { LimitDetection } from "#server/auto-continue/limit-detector.ts"
import type { StartTurnForChatArgs } from "#server/claude-turn-starter.ts"
import { timestamped } from "#shared/transcript-entry.ts"
import { recordTurnError } from "#server/claude-turn-outcome.ts"
import { ToolCallMeter } from "#server/tool-call-meter.ts"
import { RATE_LIMIT_FAILURE_LABEL, TURN_FAILED_FALLBACK_REASON } from "#server/claude-turn-failure.ts"
import type { TurnEndGuard } from "#server/turn-end-guard.ts"
import { createLiveBlockPublisher, type LiveBlockSink } from "#server/claude-live-publisher.ts"


interface RunTurnStore {
  setSessionTokenForProvider(
    chatId: string,
    provider: AgentProvider,
    sessionToken: string | null,
  ): Promise<void>
  getChat(chatId: string): { pendingForkSessionToken?: { provider: AgentProvider; token: string } | null } | null | undefined
  setPendingForkSessionToken(
    chatId: string,
    value: { provider: AgentProvider; token: string } | null,
  ): Promise<void>
  appendMessage(chatId: string, entry: TranscriptEntry): Promise<void>
  recordTurnFailed(chatId: string, error: string): Promise<void>
  recordTurnFinished(chatId: string): Promise<void>
  recordTurnCancelled(chatId: string): Promise<void>
}

interface RunTurnOAuthPool {
  release(chatId: string): void
}


export interface RunTurnDeps {
  store: RunTurnStore
  activeTurns: Map<string, ActiveTurn>
  drainingStreams: Map<string, { turn: HarnessTurn }>
  oauthPool: RunTurnOAuthPool | null
  handleLimitDetection: (chatId: string, detection: LimitDetection) => Promise<boolean>
  emitStateChange: (chatId: string) => void
  clearDrainingStream: (chatId: string) => void
  startTurnForChat: (args: StartTurnForChatArgs) => Promise<void>
  maybeStartNextQueuedMessage: (chatId: string) => Promise<boolean | void>
  onChatSettled?: (chatId: string) => Promise<void>
  stopCodexSession: (chatId: string) => void
  turnEndGuard?: TurnEndGuard
  onLiveBlock?: LiveBlockSink
}


async function finalizeCodexSummary(
  deps: RunTurnDeps,
  active: ActiveTurn,
  summaryParts: readonly string[],
): Promise<void> {
  if (active.compactionTurn !== "codex_summary") return
  const summary = summaryParts.join("\n\n").trim()
  if (!summary) return

  await deps.store.appendMessage(active.chatId, timestamped({ kind: "compact_boundary" }))
  await deps.store.appendMessage(active.chatId, timestamped({ kind: "compact_summary", summary }))
  await deps.store.setSessionTokenForProvider(active.chatId, "codex", null)
  deps.stopCodexSession(active.chatId)
}

export async function runTurn(deps: RunTurnDeps, active: ActiveTurn): Promise<void> {
  const isCodexSummary = active.compactionTurn === "codex_summary"
  const summaryParts: string[] = []
  const assistantText: string[] = []
  const toolCalls = new ToolCallMeter({ provider: active.provider, scope: "chat" })
  const livePublisher = createLiveBlockPublisher(
    active.chatId,
    () => deps.activeTurns.get(active.chatId) === active,
    isCodexSummary ? undefined : deps.onLiveBlock,
  )
  let limitHandled = false
  try {
    for await (const event of active.turn.stream) {
      if (active.cancelRequested) break

      switch (event.type) {
        case "session_token": {
          await deps.store.setSessionTokenForProvider(active.chatId, active.provider, event.sessionToken)
          const chat = deps.store.getChat(active.chatId)
          if (
            chat?.pendingForkSessionToken
            && event.sessionToken !== chat.pendingForkSessionToken.token
          ) {
            await deps.store.setPendingForkSessionToken(active.chatId, null)
          }
          deps.emitStateChange(active.chatId)
          continue
        }

        case "rate_limit": {
          const detection = { chatId: active.chatId, resetAt: event.rateLimit.resetAt, tz: event.rateLimit.tz, raw: event }
          limitHandled = await deps.handleLimitDetection(active.chatId, detection) || limitHandled
          break
        }

        case "live": {
          livePublisher.show(event.block)
          break
        }

        case "prompt_delivered": break

        case "cli_capabilities": break

        case "transcript": {
          livePublisher.settle(event.entry.kind)
          if (isCodexSummary && event.entry.kind === "assistant_text") {
            summaryParts.push(event.entry.text)
            continue
          }
          if (isCodexSummary && event.entry.kind === "assistant_thinking") continue

          await deps.store.appendMessage(active.chatId, event.entry)
          toolCalls.observe(event.entry)
          if (event.entry.kind === "assistant_text") assistantText.push(event.entry.text)

          if (event.entry.kind === "system_init") {
            markTurnStarted(active)
          }

          if (event.entry.kind === "result") {
            active.hasFinalResult = true
            active.usage = billedUsageOfResult(event.entry)
            active.codexErrorInfo = event.entry.codexErrorInfo
            if (event.entry.isError) {
              await deps.store.recordTurnFailed(
                active.chatId,
                limitHandled ? RATE_LIMIT_FAILURE_LABEL : event.entry.result || TURN_FAILED_FALLBACK_REASON,
              )
            } else if (!active.cancelRequested) {
              await deps.store.recordTurnFinished(active.chatId)
              await finalizeCodexSummary(deps, active, summaryParts)
              if (!isCodexSummary) await deps.turnEndGuard?.check(active.chatId, assistantText)
            }
            deps.activeTurns.delete(active.chatId)
            deps.drainingStreams.set(active.chatId, { turn: active.turn })
          }

          deps.emitStateChange(active.chatId)
          break
        }

        default: {
          const _never: never = event
          void _never
        }
      }
    }
  } catch (caught) {
    if (!active.cancelRequested) {
      await recordTurnError(deps.store, active.chatId, toError(caught).message)
    }
  } finally {
    livePublisher.clear()
    if (active.cancelRequested && !active.cancelRecorded) {
      await deps.store.recordTurnCancelled(active.chatId)
    }
    active.turn.close()
    if (deps.activeTurns.get(active.chatId) === active) {
      deps.activeTurns.delete(active.chatId)
    }
    deps.clearDrainingStream(active.chatId)
    deps.oauthPool?.release(active.chatId)
    deps.emitStateChange(active.chatId)

    if (active.postToolFollowUp && !active.cancelRequested) {
      try {
        await deps.startTurnForChat({
          chatId: active.chatId,
          provider: active.provider,
          content: active.postToolFollowUp.content,
          attachments: [],
          model: active.model,
          effort: active.effort,
          serviceTier: active.serviceTier,
          planMode: active.postToolFollowUp.planMode,
          appendUserPrompt: false,
          runOrigin: active.runOrigin,
        })
      } catch (error) {
        const message = errorMessage(error)
        await recordTurnError(deps.store, active.chatId, message)
        deps.emitStateChange(active.chatId)
      }
    } else if (!active.cancelRequested) {
      try {
        await deps.maybeStartNextQueuedMessage(active.chatId)
        await deps.onChatSettled?.(active.chatId)
      } catch (error) {
        const message = errorMessage(error)
        await recordTurnError(deps.store, active.chatId, message)
        deps.emitStateChange(active.chatId)
      }
    }
  }
}
