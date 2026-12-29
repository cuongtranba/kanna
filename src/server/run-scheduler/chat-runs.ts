import type { Subagent } from "#shared/types.ts"
import { FALLBACK_AGENT_PROVIDER } from "#shared/types.ts"
import type { RunHarness } from "#shared/run-environments/provider-traits.ts"
import {
  defaultRunEnvironment,
  LOCAL_ENVIRONMENT_ID,
  localEnvironmentOf,
  RUN_QUOTA_PAUSE_BOUND,
  RUN_QUOTA_PAUSE_DEFAULTS,
  type RunEnvironmentPublic,
  type RunQuotaPause,
} from "#shared/run-environments/settings.ts"
import type { AgentCoordinatorArgs } from "#server/agent-coordinator-types.ts"
import type { ActiveTurn, StartingTurn } from "#server/claude-session-state.ts"
import { resolveChatCwd, type ChatCwdStore } from "#server/claude-session-config.ts"
import type { ChatRecord } from "#server/events.ts"
import { resolveSubagentRoots, type RealpathFn } from "#server/paths.ts"
import { RunScheduler, type LiveRun, type RunSchedulerPorts } from "#server/run-scheduler/run-scheduler.ts"
import { recordTurnError, type TurnErrorStore } from "#server/claude-turn-outcome.ts"
import { defaultSchedule } from "#server/service-bus/scheduler.ts"
import { log } from "#shared/log.ts"

const THIS_MACHINE: RunEnvironmentPublic = defaultRunEnvironment("local")

export function chatEnvironment(
  chat: Pick<ChatRecord, "environmentId"> | null | undefined,
  environments: readonly RunEnvironmentPublic[] = [],
): RunEnvironmentPublic {
  return environments.find((environment) => environment.id === chat?.environmentId)
    ?? localEnvironmentOf(environments)
    ?? THIS_MACHINE
}

interface ChatRunStore extends ChatCwdStore {
  getChat(chatId: string): Pick<ChatRecord, "id" | "projectId" | "stackBindings" | "provider"> | null | undefined
}

export function chatRun(
  store: ChatRunStore,
  chatId: string,
  { provider, origin, environmentId }: Pick<LiveRun, "provider" | "origin" | "environmentId">,
): LiveRun {
  return {
    runId: chatId,
    chatId,
    environmentId,
    provider,
    folder: environmentId === LOCAL_ENVIRONMENT_ID ? resolveChatCwd(store, chatId) ?? null : null,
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
  readonly activeTurns: ReadonlyMap<string, Pick<ActiveTurn, "provider" | "runOrigin" | "environmentId">>
  readonly startingTurns: ReadonlyMap<string, Pick<StartingTurn, "provider" | "runOrigin" | "environmentId">>
  readonly claudeSessions: ReadonlyMap<string, { selfWakeActive: boolean; injectedPromptIds: ReadonlySet<string> }>
}

function liveChatRuns(chats: LiveChats): LiveRun[] {
  const turns = new Map<string, Pick<LiveRun, "provider" | "origin" | "environmentId">>()
  for (const [chatId, session] of chats.claudeSessions) {
    if (!session.selfWakeActive && session.injectedPromptIds.size === 0) continue
    turns.set(chatId, { provider: chats.store.getChat(chatId)?.provider ?? FALLBACK_AGENT_PROVIDER, origin: "agent", environmentId: LOCAL_ENVIRONMENT_ID })
  }
  for (const [chatId, turn] of [...chats.startingTurns, ...chats.activeTurns]) {
    turns.set(chatId, {
      provider: turn.provider,
      origin: turn.runOrigin ?? "agent",
      environmentId: turn.environmentId ?? LOCAL_ENVIRONMENT_ID,
    })
  }
  return [...turns].map(([chatId, turn]) => chatRun(chats.store, chatId, turn))
}

function pausePercent(harness: RunHarness, pause: RunQuotaPause = RUN_QUOTA_PAUSE_DEFAULTS): number {
  return harness === "antigravity" ? RUN_QUOTA_PAUSE_BOUND.max : pause[harness]
}

export function createChatRunScheduler(
  { getAppSettingsSnapshot = () => ({}), onAppSettingsChange, runQuotas, onStateChange }: Pick<AgentCoordinatorArgs, "getAppSettingsSnapshot" | "onAppSettingsChange" | "runQuotas" | "onStateChange">,
  { chats, nextTurn }: { readonly chats: () => LiveChats; readonly nextTurn: RunSchedulerPorts["nextTurn"] },
): RunScheduler {
  const scheduler = new RunScheduler({
    environments: () => getAppSettingsSnapshot().runEnvironments ?? [THIS_MACHINE],
    quotaOf: (harness, kind) => {
      const windows = runQuotas?.covering(harness, kind) ?? []
      return windows.length === 0 ? null : { pauseAtPercent: pausePercent(harness, getAppSettingsSnapshot().runQuotaPause), windows }
    },
    liveTurns: () => liveChatRuns(chats()),
    nextTurn,
    onRunsChanged: (chatId) => { onStateChange(chatId) },
    onStartFailed: (chatId, error) => {
      recordTurnError(chats().store, chatId, error.message)
        .then(() => { onStateChange(chatId) })
        .catch((failure: Error) => { log.error("[kanna/runs] recording a failed start failed", { chatId, message: failure.message }) })
    },
    now: Date.now,
    after: (delayMs, run) => defaultSchedule(run, delayMs),
  })
  onAppSettingsChange?.(() => { scheduler.notify() })
  runQuotas?.onChange(() => {
    scheduler.notify()
    onStateChange()
  })
  return scheduler
}
