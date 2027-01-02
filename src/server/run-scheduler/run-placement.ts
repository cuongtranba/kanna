import { errorMessage, toError } from "#shared/errors.ts"
import { log } from "#shared/log.ts"
import type { AgentProvider } from "#shared/core-types.ts"
import type { RunOrigin } from "#shared/run-environments/run-origin.ts"
import type { CloudRun } from "#shared/run-environments/cloud-run.ts"
import { CLOUD_ENVIRONMENT_ID, type RunEnvironmentPublic } from "#shared/run-environments/settings.ts"
import type { AgentCoordinatorArgs } from "#server/agent-coordinator-types.ts"
import type { ActiveTurn, ClaudeSessionState } from "#server/claude-session-state.ts"
import { recordTurnError } from "#server/claude-turn-outcome.ts"
import type { CloudRuns } from "#server/cloud-runs/cloud-runs.ts"
import type { EventStore } from "#server/event-store.ts"
import { askInChat, type PendingToolSlots } from "#server/pending-tool-slot.ts"
import { chatEnvironment, chatRun } from "#server/run-scheduler/chat-runs.ts"
import type { LiveRun, OccupiedSlot, RunScheduler } from "#server/run-scheduler/run-scheduler.ts"
import type { RunQuotas } from "#server/run-quotas/run-quotas.ts"
import type { RunQuotasSnapshot, RunsSnapshot } from "#shared/run-environments/runs-snapshot.ts"

type PlacementArgs = Pick<
  AgentCoordinatorArgs,
  "store" | "getAppSettingsSnapshot" | "getRunVariables" | "chatWorktrees" | "cloudRuns" | "runQuotas"
>

const LOST_LAUNCH =
  "Kanna restarted while it was handing this run to Claude cloud, so it cannot tell whether the session started. Look at claude.ai/code before you send it again."

export interface PlacedChats {
  store: EventStore
  cloudRuns: CloudRuns | null
  runQuotas: RunQuotas | null
  runs: Pick<RunScheduler, "close" | "closed" | "notify" | "whileBlocked" | "runningRuns" | "waitingRuns" | "blockedRuns">
  activeTurns: Map<string, ActiveTurn>
  pendingTools: PendingToolSlots
  environmentOf: (chatId: string) => Pick<RunEnvironmentPublic, "id">
  findLastUserMessageId: (chatId: string) => string | null
  runTurn: (active: ActiveTurn) => void
  emitStateChange: (chatId: string) => void
  claudeSessions: ReadonlyMap<string, ClaudeSessionState>
  closeClaudeSession: (chatId: string, session: ClaudeSessionState) => void
  stopCodexSession: (chatId: string) => void
  stopAntigravitySession: (chatId: string) => void
  isChatBusy: (chatId: string) => boolean
}

export function createRunPlacement(args: PlacementArgs, chats: () => PlacedChats) {
  const environmentOf = (chatId: string): RunEnvironmentPublic =>
    chatEnvironment(args.store.getChat(chatId), args.getAppSettingsSnapshot?.().runEnvironments)
  return {
    environmentOf,
    describeTurn: (chatId: string, provider: AgentProvider, origin: RunOrigin): LiveRun =>
      chatRun(args.store, chatId, { provider, origin, environmentId: environmentOf(chatId).id }),
    getRunVariables: args.getRunVariables ?? (() => ({})),
    chatWorktrees: args.chatWorktrees ?? null,
    cloudRuns: args.cloudRuns ?? null,
    runQuotas: args.runQuotas ?? null,
    closeLocalSession: (chatId: string): void => {
      const { claudeSessions, closeClaudeSession, stopCodexSession, stopAntigravitySession } = chats()
      const session = claudeSessions.get(chatId)
      if (session) closeClaudeSession(chatId, session)
      stopCodexSession(chatId)
      stopAntigravitySession(chatId)
    },
  }
}

async function resumeCloudTurns(chats: PlacedChats): Promise<void> {
  const { store, cloudRuns } = chats
  if (!cloudRuns) return
  for (const chat of store.state.chatsById.values()) {
    const run = chat.cloudRun
    if (!run || run.state === "ended" || chat.deletedAt !== undefined) continue
    if (run.state === "launching") {
      try {
        await store.setCloudRun(chat.id, null)
        await recordTurnError(store, chat.id, LOST_LAUNCH)
      } catch (error) {
        log.warn("[kanna/cloud] closing an interrupted launch failed", { chatId: chat.id, error: errorMessage(error) })
      }
      continue
    }
    startCloudTurn(chats, attachCloudTurn(chats, cloudRuns, chat.id, run))
  }
}

function attachCloudTurn(chats: PlacedChats, cloudRuns: CloudRuns, chatId: string, run: CloudRun): ActiveTurn {
  const active: ActiveTurn = {
    chatId,
    provider: "claude",
    turn: cloudRuns.resumeTurn(chatId, run, askInChat(chats, chatId, "claude")),
    startedAt: run.startedAt,
    model: run.model,
    planMode: false,
    status: "running",
    postToolFollowUp: null,
    hasFinalResult: false,
    cancelRequested: false,
    cancelRecorded: false,
    waitStartedAt: null,
    runOrigin: run.runOrigin,
    environmentId: chats.environmentOf(chatId).id,
    userMessageId: chats.findLastUserMessageId(chatId),
  }
  chats.activeTurns.set(chatId, active)
  return active
}

function startCloudTurn(chats: PlacedChats, active: ActiveTurn): void {
  chats.runTurn(active)
  chats.emitStateChange(active.chatId)
}

async function followCloudSessions(placed: () => PlacedChats, signal: AbortSignal): Promise<void> {
  const { cloudRuns } = placed()
  if (!cloudRuns) return
  for (;;) {
    await cloudRuns.untilNextLook(signal)
    if (signal.aborted) return
    const chats = placed()
    for (const chat of [...chats.store.state.chatsById.values()]) {
      if (chat.cloudRun?.state !== "ended" || chat.deletedAt !== undefined || chats.isChatBusy(chat.id)) continue
      if (chats.environmentOf(chat.id).id !== CLOUD_ENVIRONMENT_ID) continue
      try {
        const run = await cloudRuns.turnStartedInClaude(chat.id)
        if (signal.aborted) return
        if (!run || chats.isChatBusy(chat.id)) continue
        const active = attachCloudTurn(chats, cloudRuns, chat.id, run)
        await chats.store.recordTurnStarted(chat.id, { provider: "claude", model: run.model, planMode: false, runOrigin: run.runOrigin })
        startCloudTurn(chats, active)
      } catch (error) {
        log.warn("[kanna/cloud] following the cloud session failed, trying again", { chatId: chat.id, error: errorMessage(toError(error)) })
      }
    }
  }
}

function chatsInFolderOf(run: OccupiedSlot, running: readonly OccupiedSlot[]): string[] {
  if (run.folder === null) return []
  const beside = running.filter((other) => other.folder === run.folder && other.chatId !== run.chatId)
  return [...new Set(beside.map((other) => other.chatId))]
}

export interface ChatPlacement {
  beginShutdown(): string[]
  runsSnapshot(): RunsSnapshot
  quotasSnapshot(): RunQuotasSnapshot
  choose(chatId: string, environmentId: string): Promise<void>
  resumeCloudTurns(): Promise<void>
  followCloudSessions(): void
  continueHere(chatId: string): Promise<void>
}

export function createChatPlacement(chats: () => PlacedChats): ChatPlacement {
  return {
    followCloudSessions() {
      void followCloudSessions(chats, chats().runs.closed)
    },
    async choose(chatId, environmentId) {
      const { store, runs, emitStateChange } = chats()
      await store.setChatEnvironment(chatId, environmentId)
      runs.notify()
      emitStateChange(chatId)
    },
    runsSnapshot() {
      const { store, runs } = chats()
      const row = ({ runId, chatId, provider, origin, environmentId }: LiveRun) =>
        ({ runId, chatId, title: store.getChat(chatId)?.title ?? "", provider, origin, environmentId })
      const running = runs.runningRuns()
      const started = new Set(running.map((run) => run.runId))
      return {
        running: running.map((run) => ({ ...row(run), slot: run.slot, startedAt: run.startedAt, sharesFolderWith: chatsInFolderOf(run, running) })),
        waiting: [
          ...runs.blockedRuns().map((run) => ({ ...row(run), resuming: true, reason: run.reason, startsAt: null })),
          ...runs.waitingRuns().filter((run) => !started.has(run.runId)).map((run) => ({ ...row({ ...run, folder: null }), resuming: run.resuming, reason: run.reason, startsAt: run.startsAt })),
        ],
      }
    },
    quotasSnapshot() {
      const { runQuotas } = chats()
      return runQuotas === null ? {} : {
        claude: runQuotas.signedInAccount("claude"),
        codex: runQuotas.signedInAccount("codex"),
      }
    },
    beginShutdown() {
      const { activeTurns, runs, store } = chats()
      runs.close()
      return [...activeTurns.keys()].filter((chatId) => store.getChat(chatId)?.cloudRun?.state !== "working")
    },
    resumeCloudTurns: () => resumeCloudTurns(chats()),
    async continueHere(chatId) {
      const { cloudRuns, isChatBusy, emitStateChange } = chats()
      if (!cloudRuns) throw new Error("Claude cloud is not available in this Kanna.")
      if (isChatBusy(chatId)) throw new Error("Wait for this chat to finish, or stop it, before you continue here.")
      await cloudRuns.continueHere(chatId)
      emitStateChange(chatId)
    },
  }
}
