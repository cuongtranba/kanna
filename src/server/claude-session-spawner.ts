import { claudeAutoCompactWindowOf, claudeCodeModeOf, type AgentAppSettingsView } from "#server/agent-app-settings-view.ts"
import type { SlashCommand } from "@anthropic-ai/claude-agent-sdk"
import type { LoopTaskPort } from "#server/kanna-mcp.ts"

import type { JsonValue } from "#shared/json.ts"
import type {
  AgentProvider,
  LlmProviderSnapshot,
  McpServerConfig,
  OpenRouterModel,
  ResolvedProjectBinding,
  Subagent,
} from "#shared/types.ts"
import { buildKannaSystemPromptAppend, type KannaSystemPromptOptions } from "#shared/kanna-system-prompt.ts"
import { resolveModelPrice, stripModelVariantSuffix } from "#shared/token-pricing.ts"
import type { ModelPrice } from "#shared/token-pricing.ts"
import { maskOauthKey } from "#shared/mask-oauth-key.ts"
import { log } from "#shared/log.ts"
import { pickOAuthTokenOrRefuse } from "#server/oauth-errors.ts"
import type { ClaudeSessionHandle, HarnessTurn, HarnessToolRequest } from "#server/harness-types.ts"
import { inboxToolPolicyOf } from "#server/claude-inbox-guard.ts"
import type { PeerMessenger } from "#server/peer-messaging/peer-messenger.ts"
import { ClaudeSessionState } from "#server/claude-session-state.ts"
import type { ActiveTurn, SessionBackgroundTask } from "#server/claude-session-state.ts"
import type { KannaMcpArgs, KannaMcpDelegationContext, SetupLoopHandlerResult } from "#server/kanna-mcp.ts"
import type { LoopSetupInput } from "#server/loop-template.ts"
import type { BoardRegistry } from "#server/board-registry.ts"
import type { InboxRegistry } from "#server/inbox/inbox-registry.ts"
import type { BeaconRegistry } from "#server/beacon-registry.ts"
import type { BeaconConfig } from "#shared/beacon-config.ts"
import type { LoopState } from "#server/auto-continue/read-model.ts"
import { toArmedLoopInfo } from "#server/claude-loop-commands.ts"
import type { ChatPermissionPolicy } from "#shared/permission-policy.ts"
import type { SubagentOrchestrator } from "#server/subagent-orchestrator.ts"
import type { TunnelGateway } from "#server/cloudflare-tunnel/gateway.ts"
import type { ToolCallbackService } from "#server/tool-callback.ts"
import type { startClaudeSession as StartClaudeSessionFn, CompactionEvent } from "#server/claude-session-start.ts"
import { FULL_ACCESS_HARNESS } from "#shared/harness-profile.ts"
import { harnessSpawnKey, type HarnessBoundary } from "#server/harness-boundary.ts"
import type { OAuthBearers } from "#server/claude-session-config-helpers.ts"
import { isGenUIEnabled } from "#server/genui/genui-config.ts"
import { chatProblemContext, reportHarnessProblem, type HarnessProblemPort } from "#server/harness-problem-reporter.ts"
import { endpointEnvOf, endpointKeyOf, endpointSpawnFingerprint, resolveSdkEndpoint } from "#server/sdk-endpoint.ts"
import type { CustomProviderCredential } from "#shared/custom-providers.ts"
import type { McpSkillAccess } from "#server/mcp-skills/mcp-skill-access.ts"

const SELF_WAKE_PROVENANCE_PREFIX = "self-wake:"

interface SpawnOAuthPool {
  pickActive(chatId: string): { id: string; token: string; label: string; baseUrl?: string } | null | undefined
  hasAnyToken(): boolean
  markUsed(tokenId: string): void
  release(chatId: string): void
}


export interface SpawnClaudeTurnArgs {
  chatId: string
  projectId: string
  localPath: string
  additionalDirectories?: string[]
  boundProjects?: ResolvedProjectBinding[]
  instructions?: Omit<KannaSystemPromptOptions, "boundProjects">
  boundary?: HarnessBoundary
  model: string
  effort?: string
  planMode: boolean
  sessionToken: string | null
  forkSession: boolean
  onToolRequest: (request: HarnessToolRequest) => Promise<JsonValue>
  provider: AgentProvider
}


export interface SpawnClaudeTurnDeps {
  store: HarnessProblemPort["store"]
  claudeSessions: Map<string, ClaudeSessionState>
  activeTurns: Map<string, ActiveTurn>
  mentionedSubagentIdsByChat: Map<string, string[]>

  oauthPool: SpawnOAuthPool | null

  startClaudeSessionFn: typeof StartClaudeSessionFn

  subagentOrchestrator: SubagentOrchestrator
  toolCallback: ToolCallbackService | null
  tunnelGateway: TunnelGateway | null

  isLoopArmed: (chatId: string) => LoopState | null
  loopTasks?: LoopTaskPort
  boardRegistry?: BoardRegistry
  inboxRegistry?: InboxRegistry
  beaconRegistry?: BeaconRegistry
  peerMessenger?: PeerMessenger
  chatgpt?: KannaMcpArgs["chatgpt"]
  mcpSkills?: McpSkillAccess
  getBeacons?: () => readonly BeaconConfig[]
  closeClaudeSession: (chatId: string, session: ClaudeSessionState) => void
  enforceClaudeSessionBudget: (protectedChatId?: string) => void
  readLlmProvider: () => Promise<LlmProviderSnapshot>
  getCustomProviderCredential: (id: string) => CustomProviderCredential | null
  buildPoolUnavailableMessage: (reservedFor: string, scopeSuffix: string) => string
  listOpenRouterModelsFn: (() => Promise<OpenRouterModel[]>) | null
  getSubagents: () => Subagent[]
  getAppSettingsSnapshot: () => Partial<Pick<AgentAppSettingsView, "globalPromptAppend" | "mcpSources" | "customMcpServers" | "claudeCodeMode" | "claudeAutoCompactWindow">>
  getEnabledCustomMcpServers: () => readonly McpServerConfig[]
  buildOAuthBearers: (servers: readonly McpServerConfig[]) => Promise<OAuthBearers>
  setupLoop: (chatId: string, input: LoopSetupInput) => Promise<SetupLoopHandlerResult>
  armCron: (chatId: string, command: string) => Promise<{ jobId: string }>
  updateCron?: (chatId: string, jobId: string, patch: import("#shared/cron/types.ts").CronJobPatch) => Promise<void>
  stopLoop: (chatId: string, reason: "goal_met" | "user_send" | "chat_deleted") => Promise<void>
  resumeLoop: (chatId: string) => Promise<import("#server/loop-wake-recovery.ts").ResumeLoopResult>
  resolveChatPolicy: (chatId: string) => ChatPermissionPolicy
  getCostBaselineUsd: (chatId: string) => number | undefined
  runClaudeSession: (session: ClaudeSessionState) => void
  emitStateChange: (chatId: string) => void
  onCompaction: (event: CompactionEvent) => void
  onCliCommands?: (commands: SlashCommand[]) => void
}


async function retuneReusedSession(
  session: ClaudeSessionState,
  args: SpawnClaudeTurnArgs,
  sdkModel: string,
): Promise<boolean> {
  session.lastUsedAt = Date.now()
  if (session.model !== args.model) {
    await session.session.setModel(sdkModel)
    session.model = args.model
  }
  if (session.effort !== args.effort && !(await setEffortInPlace(session, args.effort))) {
    return false
  }
  if (session.planMode !== args.planMode) {
    await session.session.setPermissionMode(args.planMode)
    session.planMode = args.planMode
  }
  return true
}

async function keepMcpBearersFresh(deps: SpawnClaudeTurnDeps, session: ClaudeSessionState): Promise<boolean> {
  const now = Date.now()
  if (!session.mcpBearersExpired(now)) return true
  if (await refreshMcpBearersInPlace(deps, session)) return true
  return session.isHoldingWork(now)
}

async function refreshMcpBearersInPlace(deps: SpawnClaudeTurnDeps, session: ClaudeSessionState): Promise<boolean> {
  if (!session.session.setMcpBearers) return false
  try {
    const { byServerId, usableUntil } = await deps.buildOAuthBearers(deps.getEnabledCustomMcpServers())
    await session.session.setMcpBearers(byServerId)
    session.mcpBearersUsableUntil = usableUntil
    return true
  } catch (err) {
    log.warn("[kanna/agent] in-place MCP bearer refresh failed; respawning when idle, else keeping the old header", String(err))
    return false
  }
}

async function setEffortInPlace(session: ClaudeSessionState, effort: string | undefined): Promise<boolean> {
  if (!session.session.setEffort) return false
  try {
    await session.session.setEffort(effort)
  } catch (err) {
    log.warn("[kanna/agent] in-place effort change refused; respawning the session", String(err))
    return false
  }
  session.effort = effort
  return true
}


export async function spawnClaudeTurn(
  deps: SpawnClaudeTurnDeps,
  args: SpawnClaudeTurnArgs,
): Promise<HarnessTurn> {
  let session = deps.claudeSessions.get(args.chatId)

  const loopArmedNow = deps.isLoopArmed(args.chatId) !== null
  const endpoint = await resolveSdkEndpoint(args.provider, args.model, deps)
  const endpointKey = endpointKeyOf(endpoint)
  const endpointFingerprint = endpointSpawnFingerprint(endpoint)
  const sdkModel = endpoint?.vendorModel ?? args.model
  const harness = args.instructions?.harness ?? FULL_ACCESS_HARNESS
  const harnessKey = harnessSpawnKey(harness, args.boundary)

  if (
    !session ||
    session.endpointFingerprint !== endpointFingerprint ||
    session.localPath !== args.localPath ||
    args.forkSession ||
    session.additionalDirectories.join("|") !== (args.additionalDirectories ?? []).join("|") ||
    session.loopArmedAtSpawn !== loopArmedNow ||
    session.harnessKey !== harnessKey ||
    session.contextClearPending ||
    !(await keepMcpBearersFresh(deps, session)) ||
    !(await retuneReusedSession(session, args, sdkModel))
  ) {
    if (session) {
      deps.closeClaudeSession(args.chatId, session)
    }

    deps.enforceClaudeSessionBudget(args.chatId)
    const picked = endpoint
      ? null
      : pickOAuthTokenOrRefuse(deps.oauthPool, args.chatId, () => deps.buildPoolUnavailableMessage(args.chatId, ""))

    let openrouterTurnPrice: ModelPrice | null = null
    let openrouterContextWindow: number | undefined
    if (endpoint?.key === "openrouter" && deps.listOpenRouterModelsFn) {
      try {
        const models = await deps.listOpenRouterModelsFn()
        const baseModelId = stripModelVariantSuffix(args.model)
        const m = models.find((x) => x.id === args.model)
          ?? models.find((x) => x.id === baseModelId)
        openrouterTurnPrice = resolveModelPrice(baseModelId, m?.pricing ?? null)
        if (m && m.contextLength > 0) openrouterContextWindow = m.contextLength
      } catch (err) {
        log.warn("[kanna/agent] openrouter pricing lookup failed", String(err))
      }
    }

    const systemPromptAppend = buildKannaSystemPromptAppend(deps.getSubagents(), {
      globalPromptAppend: deps.getAppSettingsSnapshot().globalPromptAppend,
      ...args.instructions,
      boundProjects: args.boundProjects,
      genui: isGenUIEnabled(),
      peerMessaging: deps.peerMessenger !== undefined,
      chatgpt: deps.chatgpt?.toolsVisible() === true,
      mcpSkills: await deps.mcpSkills?.roster(args.chatId),
    })
    const chatIdForCtx = args.chatId
    const delegationContext: KannaMcpDelegationContext = {
      parentSubagentId: null,
      parentRunId: null,
      ancestorSubagentIds: [],
      depth: 0,
      getParentUserMessageId: () => {
        const turn = deps.activeTurns.get(chatIdForCtx)
        if (turn) return turn.userMessageId
        const session = deps.claudeSessions.get(chatIdForCtx)
        return session?.selfWakeActive ? `${SELF_WAKE_PROVENANCE_PREFIX}${session.id}` : null
      },
      getMentionedSubagentIds: () => deps.mentionedSubagentIdsByChat.get(chatIdForCtx) ?? [],
    }
    const enabledMcpServers = deps.getEnabledCustomMcpServers()
    const { byServerId: oauthBearers, usableUntil: mcpBearersUsableUntil } =
      await deps.buildOAuthBearers(enabledMcpServers)
    let started: ClaudeSessionHandle
    try {
      started = await deps.startClaudeSessionFn({
        projectId: args.projectId,
        localPath: args.localPath,
        model: sdkModel,
        effort: args.effort,
        planMode: args.planMode,
        codeMode: claudeCodeModeOf(deps.getAppSettingsSnapshot()),
        autoCompactWindow: claudeAutoCompactWindowOf(deps.getAppSettingsSnapshot()),
        sessionToken: args.sessionToken,
        forkSession: args.forkSession,
        oauthToken: picked?.token ?? null,
        oauthBaseUrl: picked?.baseUrl ?? null,
        endpoint: endpointEnvOf(endpoint),
        additionalDirectories: args.additionalDirectories,
        boundary: args.boundary,
        chatId: args.chatId,
        streamLiveBlocks: true,
        onToolRequest: args.onToolRequest,
        systemPromptAppend,
        isLoopArmed: () => deps.isLoopArmed(chatIdForCtx) !== null,
        inboxToolPolicy: () => {
          const settings = deps.getAppSettingsSnapshot()
          return inboxToolPolicyOf(deps.activeTurns.get(chatIdForCtx)?.scheduleId, settings.mcpSources ?? [], settings.customMcpServers ?? [])
        },
        kannaMcp: {
          tunnelGateway: deps.tunnelGateway,
          subagentOrchestrator: deps.subagentOrchestrator,
          delegationContext,
          setupLoop: (input) => deps.setupLoop(chatIdForCtx, input),
          armCron: (command: string) => deps.armCron(chatIdForCtx, command),
          reportProblem: (input) => reportHarnessProblem(deps, chatIdForCtx, {
            ...input,
            ...chatProblemContext(deps.activeTurns.get(chatIdForCtx), deps.isLoopArmed(chatIdForCtx) !== null),
          }),
          updateCron: deps.updateCron
            ? (jobId, patch) => deps.updateCron!(chatIdForCtx, jobId, patch)
            : undefined,
          stopLoop: () => deps.stopLoop(chatIdForCtx, "goal_met"),
          resumeLoop: () => deps.resumeLoop(chatIdForCtx),
          getArmedLoop: (id) => toArmedLoopInfo(deps.isLoopArmed(id)),
          loopTasks: deps.loopTasks,
          boardRegistry: deps.boardRegistry,
          inboxRegistry: deps.inboxRegistry,
          beaconRegistry: deps.beaconRegistry,
          getBeacons: deps.getBeacons,
          peerMessenger: deps.peerMessenger,
          chatgpt: deps.chatgpt,
          mcpSkills: deps.mcpSkills?.host,
        },
        toolCallback: deps.toolCallback ?? undefined,
        chatPolicy: deps.resolveChatPolicy(args.chatId),
        customMcpServers: enabledMcpServers,
        oauthBearers,
        turnPrice: openrouterTurnPrice,
        costBaselineUsd: args.sessionToken ? deps.getCostBaselineUsd(args.chatId) : undefined,
        contextWindowOverride: endpoint?.contextWindow ?? openrouterContextWindow,
        onCompaction: deps.onCompaction,
        onCliCommands: deps.onCliCommands,
      })
    } catch (err) {
      if (picked) deps.oauthPool?.release(args.chatId)
      throw err
    }

    session = new ClaudeSessionState({
      id: crypto.randomUUID(),
      chatId: args.chatId,
      session: started,
      localPath: args.localPath,
      additionalDirectories: args.additionalDirectories ?? [],
      model: args.model,
      effort: args.effort,
      planMode: args.planMode,
      sessionToken: args.sessionToken,
      accountInfoLoaded: false,
      nextPromptSeq: 0,
      pendingPromptSeqs: [],
      activeTokenId: picked?.id ?? null,
      oauthKeyMasked: picked ? maskOauthKey(picked.token) : null,
      oauthLabel: picked?.label ?? null,
      endpointKeyMasked: endpoint?.apiKey ? maskOauthKey(endpoint.apiKey) : null,
      endpointModel: endpoint ? args.model : null,
      endpointLabel: endpoint?.label ?? null,
      endpointKey,
      endpointFingerprint,
      lastUsedAt: Date.now(),
      backgroundTasks: new Map<string, SessionBackgroundTask>(),
      backgroundTaskDeadlineAt: 0,
      backgroundTaskWakeCount: 0,
      backgroundTasksLevelSourced: false,
      selfWakeActive: false,
      recentToolDescriptions: new Map<string, string>(),
      backgroundLaunchToolIds: new Set<string>(),
      loopArmedAtSpawn: loopArmedNow,
      harnessKey,
      cancelledResultPending: 0,
      suppressSessionTokenPersist: false,
      backgroundTaskWakeSuppressed: false,
      mcpBearersUsableUntil,
    })
    deps.claudeSessions.set(args.chatId, session)
    deps.enforceClaudeSessionBudget(args.chatId)
    void deps.runClaudeSession(session)
  }

  return {
    provider: "claude",
    stream: {
      async *[Symbol.asyncIterator]() {},
    },
    getAccountInfo: session.session.getAccountInfo,
    interrupt: session.session.interrupt,
    close: () => {},
  }
}
