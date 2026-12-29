
import type { RunVariables } from "#shared/run-environments/settings.ts"
import {
  STORE_VERSION,
  type AgentProvider,
  type CustomModelEntry,
  type LlmProviderSnapshot,
  type McpServerConfig,
  type Subagent,
} from "#shared/types.ts"
import type { JsonValue } from "#shared/json.ts"
import type { HarnessToolRequest } from "#server/harness-types.ts"
import type { ArmedLoopInfo, KannaMcpArgs, KannaMcpDelegationContext } from "#server/kanna-mcp.ts"
import type { ChatRecord, ProjectRecord, SubagentRunEvent } from "#server/events.ts"
import type { ProviderRunStart, SubagentOrchestrator } from "#server/subagent-orchestrator.ts"
import type { BuildSubagentProviderRunArgs } from "#server/subagent-provider-run.ts"
import { buildSubagentProviderRun } from "#server/subagent-provider-run.ts"
import type { ChatPermissionPolicy } from "#shared/permission-policy.ts"
import type { CodexAppServerManager } from "#server/codex-app-server.ts"
import type { AntigravityAcpManager } from "#server/antigravity-acp.ts"
import type { RealpathFn } from "#server/paths.ts"
import { resolveSubagentRoots } from "#server/paths.ts"
import { claudeAutoCompactWindowOf, claudeCodeModeOf } from "#server/agent-app-settings-view.ts"
import type { ClaudeAutoCompactWindow } from "#shared/settings/claude-auto-compact-window.ts"
import { toJsonObject } from "#server/json-boundary.ts"
import { createSerialQueue } from "#server/serial-lane.ts"
import { subagentPendingKey } from "#server/claude-subagent-tool-response.ts"
import { resolveChatHarness, resolveProjectInstructions, resolveSpawnPaths, resolveBoundProjects } from "#server/claude-session-config.ts"
import { confinedBoundary, workspaceBoundary } from "#server/harness-boundary.ts"
import { openrouterAuthReady, claudeAuthReady } from "#server/provider-catalog.ts"
import { resolveSdkEndpoint } from "#server/sdk-endpoint.ts"
import { parseCustomModelId, type CustomProviderCredential } from "#shared/custom-providers.ts"
import { pickOAuthTokenOrRefuse } from "#server/oauth-errors.ts"
import type { startClaudeSession as StartClaudeSessionFn } from "#server/claude-session-start.ts"
import type { OAuthBearers } from "#server/claude-session-config-helpers.ts"
import type { HarnessProblemReport } from "#shared/harness-problem.ts"
import type { BeaconRegistry } from "#server/beacon-registry.ts"
import type { BeaconConfig } from "#shared/beacon-config.ts"
import type { ToolCallbackService } from "#server/tool-callback.ts"
import { reportHarnessProblem, subagentProblemOrigin } from "#server/harness-problem-reporter.ts"


interface SubagentWiringStore {
  requireChat(chatId: string): ChatRecord
  getProject(id: string): ProjectRecord | null | undefined
  appendSubagentEvent(event: SubagentRunEvent): Promise<void>
  recordHarnessProblem(chatId: string, report: HarnessProblemReport): Promise<void>
}

interface SubagentWiringOAuthPool {
  hasUsable(reservedFor?: string): boolean
  pickActive(chatId: string): { id: string; token: string; label: string; baseUrl?: string } | null | undefined
  markUsed(tokenId: string): void
  hasAnyToken(): boolean
}


export interface SubagentWiringDeps {
  store: SubagentWiringStore

  startClaudeSessionFn: typeof StartClaudeSessionFn

  subagentOrchestrator: SubagentOrchestrator
  codexManager: CodexAppServerManager
  antigravityManager: AntigravityAcpManager
  oauthPool: SubagentWiringOAuthPool | null

  subagentPendingResolvers: Map<string, { resolve: (v: JsonValue) => void; reject: (e: Error) => void }>

  realpath: RealpathFn

  getEnabledCustomMcpServers: () => readonly McpServerConfig[]
  buildOAuthBearers: (servers: readonly McpServerConfig[]) => Promise<OAuthBearers>
  getRunVariables: (provider: AgentProvider) => RunVariables
  resolveChatPolicy: (chatId: string) => ChatPermissionPolicy
  emitStateChange: (chatId: string) => void
  buildPoolUnavailableMessage: (reservedFor: string, scopeSuffix: string) => string
  getAppSettingsSnapshot: () => {
    globalPromptAppend?: string
    customModels?: readonly CustomModelEntry[]
    claudeCodeMode?: boolean
    claudeAutoCompactWindow?: ClaudeAutoCompactWindow
  }
  readLlmProvider: () => Promise<LlmProviderSnapshot>
  getCustomProviderCredential: (id: string) => CustomProviderCredential | null
  getArmedLoop?: (chatId: string) => ArmedLoopInfo | null
  peerMessenger?: KannaMcpArgs["peerMessenger"]
  memory?: KannaMcpArgs["memory"]
  beaconRegistry?: BeaconRegistry
  getBeacons?: () => readonly BeaconConfig[]
  toolCallback?: ToolCallbackService | null
}


export interface BuildSubagentProviderRunForChatArgs {
  subagent: Subagent
  chatId: string
  primer: string | null
  userInstruction: string | null
  runId: string
  abortSignal: AbortSignal
  depth: number
  ancestorSubagentIds: string[]
  parentUserMessageId: string
  worktree?: string
}


export interface SubagentSessionScope {
  chatId: string
  provider: AgentProvider
  delegationContext: KannaMcpDelegationContext
  beaconToolsAllowed: boolean
}

export function buildClaudeSubagentStarter(
  deps: SubagentWiringDeps,
  scope: SubagentSessionScope,
): BuildSubagentProviderRunArgs["startClaudeSession"] {
  return async (a) => {
    const enabledMcpServers = deps.getEnabledCustomMcpServers()
    const { byServerId: oauthBearers } = await deps.buildOAuthBearers(enabledMcpServers)
    return deps.startClaudeSessionFn({
      ...a,
      variables: deps.getRunVariables(scope.provider),
      codeMode: claudeCodeModeOf(deps.getAppSettingsSnapshot()),
      autoCompactWindow: claudeAutoCompactWindowOf(deps.getAppSettingsSnapshot()),
      customMcpServers: enabledMcpServers,
      oauthBearers,
      toolCallback: scope.beaconToolsAllowed ? (deps.toolCallback ?? undefined) : undefined,
      kannaMcp: {
        subagentOrchestrator: a.restrictedAllowedPaths?.length ? undefined : deps.subagentOrchestrator,
        delegationContext: scope.delegationContext,
        getArmedLoop: deps.getArmedLoop,
        reportProblem: (input) => reportHarnessProblem(deps, scope.chatId, {
          ...input,
          origin: subagentProblemOrigin(deps.getArmedLoop?.(scope.chatId) != null),
          ...(scope.delegationContext.parentRunId === null ? {} : { runId: scope.delegationContext.parentRunId }),
        }),
        peerMessenger: deps.peerMessenger,
        memory: a.restrictedAllowedPaths?.length ? undefined : deps.memory,
        beaconRegistry: deps.beaconRegistry,
        getBeacons: deps.getBeacons,
        beaconToolsAllowed: scope.beaconToolsAllowed,
      },
    })
  }
}

export function buildSubagentProviderRunForChat(
  deps: SubagentWiringDeps,
  args: BuildSubagentProviderRunForChatArgs,
): ProviderRunStart {
  const chat = deps.store.requireChat(args.chatId)
  const project = deps.store.getProject(chat.projectId)
  if (!project) throw new Error(`Project ${chat.projectId} not found for chat ${args.chatId}`)
  const chatPaths = resolveSpawnPaths(chat, project.localPath)
  const spawn = args.worktree === undefined ? chatPaths : { ...chatPaths, cwd: args.worktree }
  const restriction =
    args.subagent.workingDir !== undefined || args.subagent.allowedPaths !== undefined
      ? resolveSubagentRoots(
          spawn.cwd,
          args.subagent.workingDir,
          args.subagent.allowedPaths,
          deps.realpath,
        )
      : null

  const harness = resolveChatHarness(chat, (id) => deps.store.getProject(id) ?? undefined)
  const boundary = restriction
    ? confinedBoundary(harness, restriction.allowedPaths)
    : workspaceBoundary(harness, {
        projectRoot: project.localPath,
        cwd: spawn.cwd,
        additionalDirectories: spawn.additionalDirectories,
      })

  const questionsToUser = createSerialQueue()

  const onToolRequest = async (request: HarnessToolRequest): Promise<JsonValue> => {
    if (
      request.tool.toolKind !== "ask_user_question" &&
      request.tool.toolKind !== "exit_plan_mode"
    ) {
      return null
    }
    const { toolId: toolUseId, toolKind, input } = request.tool
    const key = subagentPendingKey(args.chatId, args.runId, toolUseId)
    const answer = Promise.withResolvers<JsonValue>()
    const isAwaited = () => deps.subagentPendingResolvers.get(key) === answer
    deps.subagentPendingResolvers.get(key)?.reject(new Error("superseded by retry"))
    deps.subagentPendingResolvers.set(key, answer)

    const asked = questionsToUser.run(async () => {
      if (!isAwaited()) return
      await deps.store.appendSubagentEvent({
        v: STORE_VERSION,
        type: "subagent_tool_pending",
        timestamp: Date.now(),
        chatId: args.chatId,
        runId: args.runId,
        toolUseId,
        toolKind,
        input: toJsonObject(input),
      })
      if (!isAwaited()) return
      deps.emitStateChange(args.chatId)
      await Promise.allSettled([answer.promise])
    })
    const [result] = await deps.subagentOrchestrator.whileRunBlocked(args.chatId, args.runId, "needs_answer", () => Promise.all([answer.promise, asked]))
    return result
  }

  const delegationContext: KannaMcpDelegationContext = {
    parentSubagentId: args.subagent.id,
    parentRunId: args.runId,
    parentSubagentName: args.subagent.name,
    ancestorSubagentIds: [...args.ancestorSubagentIds, args.subagent.id],
    depth: args.depth + 1,
    getParentUserMessageId: () => args.parentUserMessageId,
    getMentionedSubagentIds: () => [],
  }

  return buildSubagentProviderRun({
    subagent: args.subagent,
    chatId: args.chatId,
    primer: args.primer,
    userInstruction: args.userInstruction,
    runId: args.runId,
    abortSignal: args.abortSignal,
    cwd: restriction?.cwd ?? spawn.cwd,
    additionalDirectories: restriction ? [] : spawn.additionalDirectories,
    ...(boundary ? { boundary } : {}),
    boundProjects: restriction
      ? []
      : resolveBoundProjects(chat, (id) => {
          const p = deps.store.getProject(id)
          return p ? { title: p.title, active: true } : undefined
        }),
    instructions: restriction ? undefined : {
      projectInstructions: resolveProjectInstructions(chat, (id) => {
        const p = deps.store.getProject(id)
        return p ? { title: p.title, instructions: p.instructions } : undefined
      }),
    },
    allowedPaths: restriction?.allowedPaths,
    memoryPrompt: restriction ? undefined : (access) => deps.memory?.prompt(project.id, access) ?? Promise.resolve(undefined),
    projectId: project.id,
    startClaudeSession: buildClaudeSubagentStarter(deps, {
      chatId: args.chatId,
      provider: args.subagent.provider,
      delegationContext,
      beaconToolsAllowed: args.subagent.allowBeaconTools === true,
    }),
    codexManager: deps.codexManager,
    antigravityManager: deps.antigravityManager,
    onToolRequest,
    globalPromptAppend: deps.getAppSettingsSnapshot().globalPromptAppend,
    customModels: deps.getAppSettingsSnapshot().customModels,
    authReady: async (provider) => {
      if (provider === "openrouter") {
        return openrouterAuthReady(await deps.readLlmProvider())
      }
      if (provider === "custom") {
        const parsed = parseCustomModelId(args.subagent.model)
        const credential = parsed ? deps.getCustomProviderCredential(parsed.providerId) : null
        return credential !== null && credential.apiKey.length > 0
      }
      if (provider === "claude") {
        return claudeAuthReady(deps.oauthPool, args.chatId)
      }
      return true
    },
    pickOauthToken: () => {
      const picked = pickOAuthTokenOrRefuse(
        deps.oauthPool,
        args.chatId,
        () => deps.buildPoolUnavailableMessage(args.chatId, " for subagent run"),
      )
      if (!picked) return null
      return { token: picked.token, baseUrl: picked.baseUrl }
    },
    resolveEndpoint: (provider, model) => resolveSdkEndpoint(provider, model, deps),
  })
}
