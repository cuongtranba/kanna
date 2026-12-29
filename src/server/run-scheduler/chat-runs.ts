import type { AgentProvider, Subagent } from "#shared/types.ts"
import { FALLBACK_AGENT_PROVIDER } from "#shared/types.ts"
import type { RunOrigin } from "#shared/run-environments/run-origin.ts"
import { defaultRunEnvironment, LOCAL_ENVIRONMENT_ID, type RunEnvironmentPublic } from "#shared/run-environments/settings.ts"
import type { ActiveTurn, StartingTurn } from "#server/claude-session-state.ts"
import { resolveChatCwd, type ChatCwdStore } from "#server/claude-session-config.ts"
import type { ChatRecord } from "#server/events.ts"
import { resolveSubagentRoots, type RealpathFn } from "#server/paths.ts"
import { RunScheduler, type LiveRun, type RunSchedulerPorts } from "#server/run-scheduler/run-scheduler.ts"
import { recordTurnError, type TurnErrorStore } from "#server/claude-turn-outcome.ts"
import { defaultSchedule } from "#server/service-bus/scheduler.ts"
import { log } from "#shared/log.ts"

const BUILT_IN_ENVIRONMENTS: readonly RunEnvironmentPublic[] = [defaultRunEnvironment("local")]

interface ChatRunStore extends ChatCwdStore {
  getChat(chatId: string): Pick<ChatRecord, "id" | "projectId" | "stackBindings" | "provider"> | null | undefined
}

export function chatRun(store: ChatRunStore, chatId: string, provider: AgentProvider, origin: RunOrigin): LiveRun {
  return {
    runId: chatId,
    chatId,
    environmentId: LOCAL_ENVIRONMENT_ID,
    provider,
    folder: resolveChatCwd(store, chatId) ?? null,
    origin,
  }
}

export function subagentRun(
  { store, realpath }: { store: ChatRunStore; realpath: RealpathFn },
  args: { runId: string; chatId: string; subagent: Subagent; worktree?: string },
): LiveRun {
  const chatFolder = args.worktree ?? resolveChatCwd(store, args.chatId)
  return {
    runId: args.runId,
    chatId: args.chatId,
    environmentId: LOCAL_ENVIRONMENT_ID,
    provider: args.subagent.provider,
    folder: chatFolder === undefined ? null : subagentFolder(chatFolder, args.subagent, realpath),
    origin: "subagent",
  }
}

function subagentFolder(chatFolder: string, subagent: Subagent, realpath: RealpathFn): string {
  if (subagent.workingDir === undefined) return chatFolder
  try {
    return resolveSubagentRoots(chatFolder, subagent.workingDir, subagent.allowedPaths, realpath).cwd
  } catch {
    return chatFolder
  }
}

interface LiveChats {
  readonly store: ChatRunStore & TurnErrorStore
  readonly activeTurns: ReadonlyMap<string, Pick<ActiveTurn, "provider" | "runOrigin">>
  readonly startingTurns: ReadonlyMap<string, Pick<StartingTurn, "provider" | "runOrigin">>
  readonly claudeSessions: ReadonlyMap<string, { selfWakeActive: boolean; injectedPromptIds: ReadonlySet<string> }>
}

function liveChatRuns(chats: LiveChats): LiveRun[] {
  const turns = new Map<string, { provider: AgentProvider; origin: RunOrigin }>()
  for (const [chatId, session] of chats.claudeSessions) {
    if (!session.selfWakeActive && session.injectedPromptIds.size === 0) continue
    turns.set(chatId, { provider: chats.store.getChat(chatId)?.provider ?? FALLBACK_AGENT_PROVIDER, origin: "agent" })
  }
  for (const [chatId, turn] of [...chats.startingTurns, ...chats.activeTurns]) {
    turns.set(chatId, { provider: turn.provider, origin: turn.runOrigin ?? "agent" })
  }
  return [...turns].map(([chatId, { provider, origin }]) => chatRun(chats.store, chatId, provider, origin))
}

export function createChatRunScheduler(args: {
  readonly chats: () => LiveChats
  readonly settings: () => { runEnvironments?: readonly RunEnvironmentPublic[] }
  readonly nextTurn: RunSchedulerPorts["nextTurn"]
  readonly emitStateChange: (chatId: string) => void
}): RunScheduler {
  return new RunScheduler({
    environments: () => args.settings().runEnvironments ?? BUILT_IN_ENVIRONMENTS,
    quotas: () => ({}),
    liveTurns: () => liveChatRuns(args.chats()),
    nextTurn: args.nextTurn,
    onWaitChanged: args.emitStateChange,
    onStartFailed: (chatId, error) => {
      recordTurnError(args.chats().store, chatId, error.message)
        .then(() => { args.emitStateChange(chatId) })
        .catch((failure: Error) => { log.error("[kanna/runs] recording a failed start failed", { chatId, message: failure.message }) })
    },
    now: Date.now,
    after: (delayMs, run) => defaultSchedule(run, delayMs),
  })
}
