
import { log } from "#shared/log.ts"
import { billedUsageOfResult } from "#shared/token-pricing.ts"
import { toError } from "#shared/errors.ts"
import type { AgentProvider, Subagent, TranscriptEntry } from "#shared/types.ts"
import type { LimitDetector, LimitDetection } from "#server/auto-continue/limit-detector.ts"
import type { AuthErrorDetection } from "#server/auto-continue/auth-error-detector.ts"
import { backgroundTaskLaunchesFromToolResult, toolCallDescription } from "#server/claude-prompt-helpers.ts"
import { settleFailedTurn, STREAM_ENDED_WITHOUT_RESULT_REASON, type AuthErrorDetectable, type FailureOutcome, type FailureSettlement } from "#server/claude-turn-failure.ts"
import { recordTurnError } from "#server/claude-turn-outcome.ts"
import { logClaudeSteer } from "#server/claude-steer-log.ts"
import { ToolCallMeter } from "#server/tool-call-meter.ts"
import { providerOfEndpointKey } from "#server/sdk-endpoint.ts"
import type { ClaudeSessionState, ActiveTurn } from "#server/claude-session-state.ts"
import type { HarnessEvent } from "#server/harness-types.ts"
import { isProactiveCompactTurn, markTurnStarted } from "#server/claude-session-state.ts"
import type { PendingToolSlots } from "#server/pending-tool-slot.ts"
import type { TurnEndGuard } from "#server/turn-end-guard.ts"
import { createLiveBlockPublisher, type LiveBlockSink } from "#server/claude-live-publisher.ts"

const RECENT_TOOL_DESCRIPTION_LIMIT = 64

const SELF_WAKE_ARMING_KINDS: ReadonlySet<TranscriptEntry["kind"]> = new Set([
  "assistant_text",
  "assistant_thinking",
  "tool_call",
  "tool_result",
])


interface RunClaudeSessionStore {
  appendMessage(chatId: string, entry: TranscriptEntry): Promise<void>
  recordTurnFailed(chatId: string, reason: string): Promise<void>
  setSessionTokenForProvider(chatId: string, provider: AgentProvider, token: string | null): Promise<void>
  setPendingForkSessionToken(
    chatId: string,
    token: { provider: AgentProvider; token: string } | null,
  ): Promise<void>
  recordTurnFinished(chatId: string): Promise<void>
  setCompactFailureCount(chatId: string, count: number): Promise<void>
  recordTurnCancelled(chatId: string): Promise<void>
  getChat(chatId: string): { compactFailureCount?: number; pendingForkSessionToken?: { token: string } | null } | null | undefined
}


interface OAuthPoolReleaseable {
  release(chatId: string): void
}


export interface RunClaudeSessionDeps {
  endpointFirstEntryTimeoutMs: number
  claudeSessions: Map<string, ClaudeSessionState>
  activeTurns: Map<string, ActiveTurn>
  pendingTools: PendingToolSlots
  oauthPool: OAuthPoolReleaseable | null
  claudeLimitDetector: LimitDetector
  claudeAuthErrorDetector: AuthErrorDetectable
  store: RunClaudeSessionStore
  emitStateChange(chatId?: string): void
  handleLimitDetection(chatId: string, detection: LimitDetection): Promise<boolean>
  maybeRegisterSdkWorkflowsDir(session: ClaudeSessionState): void
  getSubagents(): Subagent[]
  resolveBackgroundTaskMaxMs(): number
  handleAuthFailure(session: ClaudeSessionState, detection: AuthErrorDetection): Promise<boolean>
  closeClaudeSession(chatId: string, session: ClaudeSessionState): void
  maybeStartNextQueuedMessage(chatId: string): Promise<boolean | void>
  onChatSettled?(chatId: string): Promise<void>
  onPromptDelivered?(session: ClaudeSessionState, promptId: string): Promise<void>
  onTurnResult?(session: ClaudeSessionState): void
  turnEndGuard?: TurnEndGuard
  onLiveBlock?: LiveBlockSink
  onBackgroundTaskLaunch?(chatId: string, taskId: string, outputPath: string | null): void
  onBackgroundTaskSettle?(chatId: string, taskId: string): void
}


async function drainQueueThenSettle(deps: RunClaudeSessionDeps, chatId: string): Promise<void> {
  await deps.maybeStartNextQueuedMessage(chatId)
  await deps.onChatSettled?.(chatId)
}

async function continueAfterTurn(
  deps: RunClaudeSessionDeps,
  chatId: string,
  outcome: FailureOutcome,
  retryOnFreshSession: (() => Promise<void>) | undefined,
): Promise<void> {
  if (outcome === "retry_on_fresh_session" && retryOnFreshSession) await retryOnFreshSession()
  else await drainQueueThenSettle(deps, chatId)
}

function activeTurnOwnedBy(deps: RunClaudeSessionDeps, session: ClaudeSessionState) {
  const active = deps.activeTurns.get(session.chatId)
  if (!active) return undefined
  const isCurrentSession = deps.claudeSessions.get(session.chatId) === session
  const owns = active.sessionId === undefined ? isCurrentSession : active.sessionId === session.id
  return owns ? active : undefined
}

async function settleThrownFailure(
  deps: RunClaudeSessionDeps,
  session: ClaudeSessionState,
  error: Error,
): Promise<(() => Promise<void>) | undefined> {
  const active = activeTurnOwnedBy(deps, session)
  if (!active || active.cancelRequested) return undefined
  const outcome = await settleFailedTurn(
    failureSettlement(deps),
    session,
    { kind: "thrown", error },
    true,
    active.retryOnFreshSession !== undefined,
  )
  if (outcome !== "retry_on_fresh_session") return undefined
  active.hasFinalResult = true
  return active.retryOnFreshSession
}

async function discardInvalidSession(deps: RunClaudeSessionDeps, session: ClaudeSessionState): Promise<void> {
  deps.closeClaudeSession(session.chatId, session)
  await deps.store.setSessionTokenForProvider(session.chatId, "claude", null)
  await deps.store.setPendingForkSessionToken(session.chatId, null)
}

function failureSettlement(deps: RunClaudeSessionDeps): FailureSettlement {
  return {
    limit: deps.claudeLimitDetector,
    auth: deps.claudeAuthErrorDetector,
    handleLimitDetection: (chatId, detection) => deps.handleLimitDetection(chatId, detection),
    handleAuthFailure: (session, detection) => deps.handleAuthFailure(session, detection),
    recordTurnFailed: (chatId, reason) => deps.store.recordTurnFailed(chatId, reason),
    recordTurnError: (chatId, message) => recordTurnError(deps.store, chatId, message),
    discardInvalidSession: (session) => discardInvalidSession(deps, session),
  }
}

function firstEntryTimeoutMessage(session: ClaudeSessionState, timeoutMs: number): string {
  const label = session.endpointLabel ?? "The endpoint"
  return `${label} produced no response within ${timeoutMs}ms — the selected model may be invalid or the upstream stalled.`
}

type StreamEvent = Exclude<HarnessEvent, { type: "prompt_delivered" } | { type: "cli_capabilities" }>

async function* withoutPromptDeliveries(
  stream: AsyncIterable<HarnessEvent>,
  onPromptDelivered: (promptId: string) => Promise<void> | undefined,
  onTurnResult: () => void,
  onCliCapabilities: (capabilities: readonly string[]) => void,
): AsyncGenerator<StreamEvent> {
  for await (const event of stream) {
    if (event.type === "prompt_delivered") {
      await onPromptDelivered(event.promptId)
      continue
    }
    if (event.type === "cli_capabilities") {
      onCliCapabilities(event.capabilities)
      continue
    }
    if (event.type === "transcript" && event.entry.kind === "result") onTurnResult()
    yield event
  }
}

export async function runClaudeSession(
  deps: RunClaudeSessionDeps,
  session: ClaudeSessionState,
): Promise<void> {
  const isEndpointSession = session.endpointModel !== null
  let turnAssistantText: string[] = []
  const toolCalls = new ToolCallMeter({ provider: providerOfEndpointKey(session.endpointKey), scope: "chat" })
  let retryAfterTeardown: (() => Promise<void>) | undefined
  let firstEntrySeen = false
  let firstEntryWatchdog: ReturnType<typeof setTimeout> | null = null
  const clearFirstEntryWatchdog = () => {
    if (firstEntryWatchdog !== null) {
      clearTimeout(firstEntryWatchdog)
      firstEntryWatchdog = null
    }
  }
  const markStreamAlive = () => {
    firstEntrySeen = true
    clearFirstEntryWatchdog()
  }
  const livePublisher = createLiveBlockPublisher(
    session.chatId,
    () => deps.claudeSessions.get(session.chatId) === session,
    deps.onLiveBlock,
  )
  if (isEndpointSession) {
    firstEntryWatchdog = setTimeout(() => {
      if (firstEntrySeen) return
      if (deps.claudeSessions.get(session.chatId) !== session) return
      firstEntrySeen = true
      const message = firstEntryTimeoutMessage(session, deps.endpointFirstEntryTimeoutMs)
      log.warn("[kanna/agent] endpoint stream produced no entry within watchdog window — failing turn", {
        chatId: session.chatId,
        sessionId: session.id,
        endpoint: session.endpointKey,
        model: session.endpointModel,
        timeoutMs: deps.endpointFirstEntryTimeoutMs,
      })
      void (async () => {
        await recordTurnError(deps.store, session.chatId, message, deps.endpointFirstEntryTimeoutMs)
        const active = deps.activeTurns.get(session.chatId)
        if (active) deps.activeTurns.delete(session.chatId)
        deps.emitStateChange(session.chatId)
        void session.session.interrupt().catch(() => {})
        session.session.close()
      })()
    }, deps.endpointFirstEntryTimeoutMs)
  }
  try {
    loop: for await (const event of withoutPromptDeliveries(
      session.session.stream,
      (promptId) => deps.onPromptDelivered?.(session, promptId),
      () => { deps.onTurnResult?.(session) },
      (capabilities) => { session.noteCliCapabilities(capabilities) },
    )) {
      switch (event.type) {
        case "session_token": {
          session.sessionToken = event.sessionToken
          const isCurrentSession = deps.claudeSessions.get(session.chatId) === session
          if (isCurrentSession && session.persistsSessionToken()) {
            await deps.store.setSessionTokenForProvider(session.chatId, "claude", event.sessionToken)
          }
          deps.maybeRegisterSdkWorkflowsDir(session)
          deps.emitStateChange(session.chatId)
          continue
        }

        case "rate_limit": {
          if (deps.claudeSessions.get(session.chatId) !== session) continue
          await deps.handleLimitDetection(session.chatId, {
            chatId: session.chatId,
            resetAt: event.rateLimit.resetAt,
            tz: event.rateLimit.tz,
            raw: event,
          })
          if (deps.claudeSessions.get(session.chatId) !== session) break loop
          continue
        }

        case "live": {
          markStreamAlive()
          livePublisher.show(event.block)
          continue
        }

        case "transcript": {
          markStreamAlive()
          livePublisher.settle(event.entry.kind)
          if (deps.claudeSessions.get(session.chatId) !== session) break loop
      if (event.entry.kind === "result" && event.entry.isError && session.swallowCancelledErrorResult()) {
        continue
      }
      if (event.entry.kind === "system_init") {
        const kannaNames = deps.getSubagents().map((s) => s.name)
        if (kannaNames.length > 0) {
          const entry = event.entry
          const existing = new Set(entry.agents)
          const extra = kannaNames.filter((n) => !existing.has(n))
          if (extra.length > 0) {
            entry.agents = [...entry.agents, ...extra]
          }
        }
      }
      await deps.store.appendMessage(session.chatId, event.entry)
      toolCalls.observe(event.entry)
      session.lastUsedAt = Date.now()
      if (event.entry.kind === "assistant_text") {
        turnAssistantText.push(event.entry.text)
      }
      if (event.entry.kind === "tool_call") {
        const description = toolCallDescription(event.entry.tool)
        if (description) {
          session.recentToolDescriptions.set(event.entry.tool.toolId, description)
          while (session.recentToolDescriptions.size > RECENT_TOOL_DESCRIPTION_LIMIT) {
            const oldest = session.recentToolDescriptions.keys().next().value
            if (oldest === undefined) break
            session.recentToolDescriptions.delete(oldest)
          }
        }
        const tool = event.entry.tool
        if (
          tool.toolKind === "bash" ||
          tool.toolKind === "subagent_task" ||
          tool.toolKind === "workflow"
        ) {
          session.backgroundLaunchToolIds.add(tool.toolId)
        }
      }
      if (!deps.activeTurns.has(session.chatId)) {
        if (event.entry.kind === "result") {
          if (session.selfWakeActive) {
            session.selfWakeActive = false
            deps.pendingTools.discard(session.chatId)
            deps.emitStateChange(session.chatId)
            await drainQueueThenSettle(deps, session.chatId)
          }
        } else if (SELF_WAKE_ARMING_KINDS.has(event.entry.kind) && !session.selfWakeActive) {
          if (session.canArmSelfWake()) {
            session.selfWakeActive = true
            deps.emitStateChange(session.chatId)
          }
        }
      }
      if (event.entry.kind === "tool_result") {
        const isLaunchResult = session.backgroundLaunchToolIds.has(event.entry.toolId)
        session.backgroundLaunchToolIds.delete(event.entry.toolId)
        if (isLaunchResult) {
          const launches = backgroundTaskLaunchesFromToolResult(event.entry.content)
          if (launches.length > 0) {
            const launchDescription = session.recentToolDescriptions.get(event.entry.toolId) ?? null
            const added = session.noteLaunch(launches, launchDescription, deps.resolveBackgroundTaskMaxMs(), Date.now())
            for (const { id, outputPath } of added) {
              deps.onBackgroundTaskLaunch?.(session.chatId, id, outputPath)
            }
            deps.emitStateChange(session.chatId)
          }
        }
      }
      if (event.entry.kind === "status" && event.entry.backgroundTaskIdsSnapshot) {
        session.applyLevelSnapshot(
          event.entry.backgroundTaskIdsSnapshot,
          event.entry.backgroundTasksSnapshot,
          deps.resolveBackgroundTaskMaxMs(),
          Date.now(),
        )
        deps.emitStateChange(session.chatId)
      } else if (event.entry.kind === "status" && event.entry.backgroundTaskId) {
        const settledId = event.entry.backgroundTaskId
        session.noteSettle(settledId, deps.resolveBackgroundTaskMaxMs(), Date.now())
        deps.onBackgroundTaskSettle?.(session.chatId, settledId)
        deps.emitStateChange(session.chatId)
      }
      const active = deps.activeTurns.get(session.chatId)
      if (event.entry.kind === "system_init" && active) {
        markTurnStarted(active)
        const chat = deps.store.getChat(session.chatId)
        if (
          chat?.pendingForkSessionToken
          && session.sessionToken
          && session.sessionToken !== chat.pendingForkSessionToken.token
        ) {
          await deps.store.setPendingForkSessionToken(session.chatId, null)
        }
        logClaudeSteer("claude_event_system_init", {
          chatId: session.chatId,
          sessionId: session.id,
          activePromptSeq: active.claudePromptSeq ?? null,
          pendingPromptSeqs: [...session.pendingPromptSeqs],
        })
      }

      const completedClaudePromptSeq = event.entry.kind === "result" || event.entry.kind === "interrupted"
        ? session.completePrompt()
        : null
      if (completedClaudePromptSeq !== null) {
        session.lastUsedAt = Date.now()
      }

      logClaudeSteer("claude_event", {
        chatId: session.chatId,
        sessionId: session.id,
        entryKind: event.entry.kind,
        activePromptSeq: active?.claudePromptSeq ?? null,
        completedPromptSeq: completedClaudePromptSeq,
        activeStatus: active?.status ?? null,
        pendingPromptSeqs: [...session.pendingPromptSeqs],
      })

      if (
        event.entry.kind === "result"
        && active
        && active.claudePromptSeq != null
        && completedClaudePromptSeq === active.claudePromptSeq
      ) {
        active.hasFinalResult = true
        active.usage = billedUsageOfResult(event.entry)
        let failureOutcome: FailureOutcome = "unhandled"
        if (event.entry.isError) {
          const resultText = event.entry.result || "Turn failed"
          failureOutcome = await settleFailedTurn(
            failureSettlement(deps),
            session,
            {
              kind: "result",
              text: resultText,
              debugRaw: event.entry.debugRaw ?? "",
              startupFailureReason: event.entry.startupFailureReason,
            },
            true,
            active.retryOnFreshSession !== undefined,
          )
          if (isProactiveCompactTurn(active)) {
            const prev = deps.store.getChat(session.chatId)?.compactFailureCount ?? 0
            await deps.store.setCompactFailureCount(session.chatId, prev + 1)
          }
        } else if (!active.cancelRequested) {
          await deps.store.recordTurnFinished(session.chatId)
          if (isProactiveCompactTurn(active)) {
            await deps.store.setCompactFailureCount(session.chatId, 0)
          }
          await deps.turnEndGuard?.check(session.chatId, turnAssistantText)
        }
        deps.pendingTools.discard(session.chatId)
        deps.activeTurns.delete(session.chatId)
        if (failureOutcome !== "handled") {
          deps.oauthPool?.release(session.chatId)
        }
        if (!active.cancelRequested) {
          await continueAfterTurn(deps, session.chatId, failureOutcome, active.retryOnFreshSession)
        }
      } else if (event.entry.kind === "result" && event.entry.isError) {
        await settleFailedTurn(
          failureSettlement(deps),
          session,
          {
            kind: "result",
            text: event.entry.result || "",
            debugRaw: event.entry.debugRaw ?? "",
            startupFailureReason: event.entry.startupFailureReason,
          },
          false,
        )
      }

          if (event.entry.kind === "result") turnAssistantText = []

          deps.emitStateChange(session.chatId)
          break
        }

        default: {
          const _never: never = event
          void _never
        }
      }
    }
  } catch (caught) {
    retryAfterTeardown = await settleThrownFailure(deps, session, toError(caught))
  } finally {
    clearFirstEntryWatchdog()
    livePublisher.clear()
    const active = deps.activeTurns.get(session.chatId)
    const ownedTurn = activeTurnOwnedBy(deps, session)
    const resident = deps.claudeSessions.get(session.chatId)
    const isCurrentSession = resident === session
    const supersededBySession = resident !== undefined && !isCurrentSession
    log.info("[kanna/agent] runClaudeSession stream ended", {
      chatId: session.chatId,
      sessionId: session.id,
      sessionToken: session.sessionToken,
      isCurrentSession,
      hasActiveTurn: Boolean(active),
      activeStatus: active?.status,
      cancelRequested: active?.cancelRequested,
      hasFinalResult: active?.hasFinalResult,
    })
    if (isCurrentSession) {
      deps.claudeSessions.delete(session.chatId)
      deps.oauthPool?.release(session.chatId)
    }
    if (ownedTurn?.provider === "claude") {
      if (ownedTurn.cancelRequested && !ownedTurn.cancelRecorded) {
        await deps.store.recordTurnCancelled(session.chatId)
      } else if (!ownedTurn.hasFinalResult) {
        log.warn("[kanna/agent] stream ended with no final result — recording turn failure", { chatId: session.chatId, sessionId: session.id })
        await deps.store.recordTurnFailed(session.chatId, STREAM_ENDED_WITHOUT_RESULT_REASON)
      }
      deps.activeTurns.delete(session.chatId)
    }
    if (!supersededBySession) {
      deps.pendingTools.discard(session.chatId)
    }
    session.selfWakeActive = false
    session.injectedPromptIds.clear()
    session.session.close()
    deps.emitStateChange(session.chatId)
    await retryAfterTeardown?.()
  }
}
