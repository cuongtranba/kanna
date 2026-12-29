import { errorMessage } from "#shared/errors.ts"
import { log } from "#shared/log.ts"
import type { AgentProvider } from "#shared/core-types.ts"
import type { RunOrigin } from "#shared/run-environments/run-origin.ts"
import type { RunEnvironmentPublic } from "#shared/run-environments/settings.ts"
import type { AgentCoordinatorArgs } from "#server/agent-coordinator-types.ts"
import type { ActiveTurn, ClaudeSessionState } from "#server/claude-session-state.ts"
import { recordTurnError } from "#server/claude-turn-outcome.ts"
import type { CloudRuns } from "#server/cloud-runs/cloud-runs.ts"
import type { EventStore } from "#server/event-store.ts"
import { chatEnvironment, chatRun } from "#server/run-scheduler/chat-runs.ts"
import type { LiveRun } from "#server/run-scheduler/run-scheduler.ts"

type PlacementArgs = Pick<
  AgentCoordinatorArgs,
  "store" | "getAppSettingsSnapshot" | "getRunVariables" | "chatWorktrees" | "cloudRuns"
>

const LOST_LAUNCH =
  "Kanna restarted while it was handing this run to Claude cloud, so it cannot tell whether the session started. Look at claude.ai/code before you send it again."

interface PlacedChats {
  store: EventStore
  cloudRuns: CloudRuns | null
  activeTurns: Map<string, ActiveTurn>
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
    const active: ActiveTurn = {
      chatId: chat.id,
      provider: "claude",
      turn: cloudRuns.resumeTurn(chat.id, run),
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
      environmentId: chats.environmentOf(chat.id).id,
      userMessageId: chats.findLastUserMessageId(chat.id),
    }
    chats.activeTurns.set(chat.id, active)
    chats.runTurn(active)
    chats.emitStateChange(chat.id)
  }
}

export interface ChatPlacement {
  localTurnChatIds(): string[]
  choose(chatId: string, environmentId: string): Promise<void>
  resumeCloudTurns(): Promise<void>
  continueHere(chatId: string): Promise<void>
}

export function createChatPlacement(chats: () => PlacedChats): ChatPlacement {
  return {
    async choose(chatId, environmentId) {
      const { store, emitStateChange } = chats()
      await store.setChatEnvironment(chatId, environmentId)
      emitStateChange(chatId)
    },
    localTurnChatIds() {
      const { activeTurns, store } = chats()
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
