import type { AgentProvider } from "#shared/types.ts"
import {
  isAntigravityReasoningEffort,
  isCodexReasoningEffort,
  isEndpointProvider,
  providerUsesSdkSession,
  DEFAULT_CHAT_TITLE,
  isUntitledChat,
} from "#shared/types.ts"
import { isClaudeSdkProvider } from "#server/provider-catalog.ts"
import type { ChatRecord } from "#server/events.ts"
import type { ActiveTurn, StartingTurn } from "#server/claude-session-state.ts"
import type { JsonValue } from "#shared/json.ts"
import {
  interruptWithGrace,
  type HarnessTurn,
  type HarnessToolRequest,
} from "#server/harness-types.ts"
import type {
  StartTurnAfterTurnStartedCtx,
  StartTurnDeps,
  StartTurnForChatArgs,
} from "#server/claude-turn-starter-types.ts"
import { attachmentsForCloud } from "#server/cloud-runs/cloud-report.ts"
import { CloudRunRefused } from "#server/cloud-runs/cloud-run-refused.ts"
import { OAuthPoolUnavailableError } from "#server/oauth-errors.ts"
import { buildPromptText } from "#server/claude-prompt-helpers.ts"
import { withBeaconMentions } from "#server/beacon-mention-prompt.ts"
import { buildHistoryPrimer, shouldInjectPrimer } from "#server/history-primer.ts"
import { fallbackTitleFromMessage } from "#server/generate-title.ts"
import { parseMentions, type ParsedMention } from "#server/mention-parser.ts"
import { decideMentionedProjectBindings } from "#server/project-mention-attach.ts"
import { pathExists } from "#server/project-paths-io.adapter.ts"
import { resolveChatHarness, resolveProjectInstructions, resolveSpawnPaths, resolveBoundProjects } from "#server/claude-session-config.ts"
import { boundaryRefusal, workspaceBoundary } from "#server/harness-boundary.ts"
import { buildCodexDeveloperInstructions } from "#shared/kanna-system-prompt.ts"
import { isPeerChatOrigin } from "#shared/command-origin.ts"
import { isTypedRun, runOriginOf } from "#shared/run-environments/run-origin.ts"
import { renderPeerPrompt } from "#shared/peer-messaging/render-prompt.ts"
import { timestamped } from "#shared/transcript-entry.ts"
import { appendTurnError } from "#server/claude-turn-outcome.ts"
import { errorMessage, projectNotFound } from "#shared/errors.ts"
import { logClaudeSteer, logSendToStartingProfile } from "#server/claude-steer-log.ts"
import { log } from "#shared/log.ts"
import { withSpan } from "#server/observability.ts"
import { LOG_PREFIX } from "#shared/branding.ts"
import { isGenUIEnabled } from "#server/genui/genui-config.ts"

const PRIMER_TAIL_LIMIT = 1000

export type {
  StartClaudeTurnArgs,
  StartTurnAppSettings,
  StartTurnDeps,
  StartTurnForChatArgs,
} from "#server/claude-turn-starter-types.ts"


export async function startTurnForChat(
  deps: StartTurnDeps,
  args: StartTurnForChatArgs,
): Promise<void> {
  return withSpan(
    "kanna.turn.start",
    {
      "kanna.chat_id": args.chatId,
      "kanna.provider": args.provider,
      "kanna.model": args.model,
      "kanna.plan_mode": args.planMode,
    },
    () => startTurnForChatOuter(deps, args),
  )
}

async function startTurnForChatOuter(
  deps: StartTurnDeps,
  args: StartTurnForChatArgs,
): Promise<void> {
  logSendToStartingProfile(args.profile, "start_turn.begin", {
    chatId: args.chatId,
    provider: args.provider,
    appendUserPrompt: args.appendUserPrompt,
    planMode: args.planMode,
  })

  const draining = deps.drainingStreams.get(args.chatId)
  if (draining) {
    draining.turn.close()
    deps.clearDrainingStream(args.chatId)
  }

  deps.subagentOrchestrator.clearChatCancellation(args.chatId)

  const chat = deps.store.requireChat(args.chatId)
  if (deps.activeTurns.has(args.chatId) || deps.startingTurns.has(args.chatId)) {
    throw new Error("Chat is already running")
  }

  const starting: StartingTurn = {
    chatId: args.chatId,
    provider: args.provider,
    startedAt: Date.now(),
    cancelRequested: false,
    runOrigin: runOriginOf(args),
    environmentId: deps.environmentOf(args.chatId).id,
  }
  deps.startingTurns.set(args.chatId, starting)
  deps.emitStateChange(args.chatId, { immediate: true })

  try {
    await startTurnForChatInner(deps, args, starting, chat)
  } finally {
    if (deps.startingTurns.get(args.chatId) === starting) {
      deps.startingTurns.delete(args.chatId)
    }
  }
}

async function attachMentionedProjects(
  deps: StartTurnDeps,
  args: StartTurnForChatArgs,
  chat: ChatRecord,
  chatLocalPath: string,
): Promise<void> {
  const bindings = decideMentionedProjectBindings({
    text: args.content,
    chatProjectId: chat.projectId,
    chatLocalPath,
    currentBindings: chat.stackBindings,
    listProjects: () => deps.store.listProjects(),
    pathExists,
  })
  if (!bindings) return
  try {
    await deps.store.attachChatProjects(chat.id, bindings)
  } catch (err) {
    log.warn(`${LOG_PREFIX} attaching a mentioned project failed`, String(err))
  }
}

async function startTurnForChatInner(
  deps: StartTurnDeps,
  args: StartTurnForChatArgs,
  starting: StartingTurn,
  chat: ChatRecord,
): Promise<void> {
  if (chat.provider !== args.provider) {
    await deps.store.setChatProvider(args.chatId, args.provider)
    logSendToStartingProfile(args.profile, "start_turn.provider_set", {
      chatId: args.chatId,
      provider: args.provider,
    })
  }
  await deps.store.setPlanMode(args.chatId, args.planMode)
  logSendToStartingProfile(args.profile, "start_turn.plan_mode_set", {
    chatId: args.chatId,
    planMode: args.planMode,
  })

  const loadExistingMessages = () => deps.store.getRecentRawEntries(args.chatId, PRIMER_TAIL_LIMIT)
  const shouldGenerateTitle = args.appendUserPrompt
    && isUntitledChat(chat.title)
    && !loadExistingMessages().some((entry) => entry.kind === "user_prompt")
  const optimisticTitle = shouldGenerateTitle ? fallbackTitleFromMessage(args.content) : null

  if (optimisticTitle) {
    await deps.store.renameChat(args.chatId, optimisticTitle)
    logSendToStartingProfile(args.profile, "start_turn.optimistic_title_set", {
      chatId: args.chatId,
      title: optimisticTitle,
    })
  }

  const project = deps.store.getProject(chat.projectId)
  if (!project) {
    throw projectNotFound()
  }

  await attachMentionedProjects(deps, args, chat, project.localPath)

  let appendedUserMessageId: string | null = null
  if (args.appendUserPrompt) {
    const parsedMentions = parseMentions(args.content, deps.getSubagents())
    const subagentMentions = parsedMentions
      .filter((mention): mention is Extract<ParsedMention, { kind: "subagent" }> => mention.kind === "subagent")
      .map((mention) => ({ subagentId: mention.subagentId, raw: mention.raw }))
    deps.mentionedSubagentIdsByChat.set(
      args.chatId,
      subagentMentions.map((m) => m.subagentId),
    )
    const unknownSubagentMentions = parsedMentions
      .filter((mention): mention is Extract<ParsedMention, { kind: "unknown-subagent" }> => mention.kind === "unknown-subagent")
      .map((mention) => ({ name: mention.name, raw: mention.raw }))
    const userPromptEntry = timestamped(
      {
        kind: "user_prompt",
        content: args.content,
        attachments: args.attachments,
        steered: args.steered,
        autoContinue: args.autoContinue,
        ...(args.origin ? { origin: args.origin } : {}),
        ...(isTypedRun(starting.runOrigin) ? {} : { runOrigin: starting.runOrigin }),
        ...(args.clientSendId ? { clientSendId: args.clientSendId } : {}),
        ...(subagentMentions.length > 0 ? { subagentMentions } : {}),
        ...(unknownSubagentMentions.length > 0 ? { unknownSubagentMentions } : {}),
        ...(args.expandedCommand ? { expandedCommand: args.expandedCommand } : {}),
      },
      Date.now()
    )
    await deps.store.appendMessage(args.chatId, userPromptEntry)
    appendedUserMessageId = userPromptEntry._id
    logSendToStartingProfile(args.profile, "start_turn.user_prompt_appended", {
      chatId: args.chatId,
      entryId: userPromptEntry._id,
    })
  }
  await deps.store.recordTurnStarted(args.chatId, {
    provider: args.provider,
    model: args.model,
    ...(args.effort !== undefined ? { effort: args.effort } : {}),
    ...(args.serviceTier !== undefined ? { serviceTier: args.serviceTier } : {}),
    planMode: args.planMode,
    runOrigin: starting.runOrigin,
  })
  logSendToStartingProfile(args.profile, "start_turn.turn_started_recorded", {
    chatId: args.chatId,
  })
  await args.onTurnRecorded?.()

  try {
    await startTurnAfterTurnStarted(deps, {
      args,
      starting,
      chat,
      project,
      loadExistingMessages,
      shouldGenerateTitle,
      optimisticTitle,
      appendedUserMessageId,
    })
  } catch (error) {
    const message = errorMessage(error)
    const isRefusal = error instanceof OAuthPoolUnavailableError || error instanceof CloudRunRefused
    log.error(`${LOG_PREFIX} startTurnForChat failed after turn_started`, {
      chatId: args.chatId,
      provider: args.provider,
      model: args.model,
      planMode: args.planMode,
      error: message,
      stack: error instanceof Error ? error.stack : undefined,
      kind: isRefusal ? error.name : "unknown",
    })
    if (isRefusal) {
      try {
        await appendTurnError(deps.store, args.chatId, message)
      } catch (appendErr) {
        log.error(`${LOG_PREFIX} append refusal result entry failed`, {
          chatId: args.chatId,
          appendErr: errorMessage(appendErr),
        })
      }
    }
    try {
      await deps.store.recordTurnFailed(args.chatId, message)
    } catch (recordErr) {
      log.error(`${LOG_PREFIX} recordTurnFailed also failed`, {
        chatId: args.chatId,
        recordErr: errorMessage(recordErr),
      })
    }
    deps.activeTurns.delete(args.chatId)
    deps.emitStateChange(args.chatId, { immediate: true })
    if (isRefusal) {
      return
    }
    throw error
  }
}

async function startCloudTurn(
  deps: StartTurnDeps,
  { args, starting, loadExistingMessages }: StartTurnAfterTurnStartedCtx,
  text: string,
): Promise<HarnessTurn> {
  if (!deps.cloudRuns) throw new CloudRunRefused("Claude cloud is not available in this Kanna.")
  if (args.compactionTurn) throw new CloudRunRefused("A cloud session manages its own context, so there is nothing to compact.")
  if (args.planMode) throw new CloudRunRefused("Plan mode needs you to approve the plan while the agent waits, which works only on This machine. Turn plan mode off to run this in Claude cloud.")
  deps.closeLocalSession(args.chatId)
  return deps.cloudRuns.startTurn({
    chatId: args.chatId,
    text,
    attachments: args.attachments,
    withHistory: (request) => buildHistoryPrimer(loadExistingMessages(), request) ?? request,
    model: args.model,
    runOrigin: starting.runOrigin,
  })
}

async function startTurnAfterTurnStarted(
  deps: StartTurnDeps,
  ctx: StartTurnAfterTurnStartedCtx,
): Promise<void> {
  const { args, starting, chat, project, loadExistingMessages, shouldGenerateTitle, optimisticTitle, appendedUserMessageId } = ctx
  if (shouldGenerateTitle) {
    void deps.generateTitleInBackground(args.chatId, args.content, project.localPath, optimisticTitle ?? DEFAULT_CHAT_TITLE)
  }

  const onToolRequest = async (request: HarnessToolRequest): Promise<JsonValue> => {
    const active = deps.activeTurns.get(args.chatId)
    if (active) {
      active.status = "waiting_for_user"
      active.waitStartedAt = Date.now()
    }
    deps.emitStateChange(args.chatId)

    return deps.runs.whileBlocked(args.chatId, "needs_answer", () => new Promise<JsonValue>((resolve) => {
      deps.pendingTools.park(args.chatId, {
        toolUseId: request.tool.toolId,
        provider: args.provider,
        tool: request.tool,
        parkedAt: Date.now(),
        resolve,
      })
    }))
  }

  const targetProvider: AgentProvider = args.provider
  const existingToken = chat.sessionTokensByProvider[targetProvider] ?? null
  const pendingForkToken = chat.pendingForkSessionToken?.provider === targetProvider
    ? chat.pendingForkSessionToken.token
    : null
  const promptBody = isPeerChatOrigin(args.origin) ? renderPeerPrompt(args.content, args.origin) : args.content
  const inCloud = deps.environmentOf(args.chatId).kind === "cloud"
  const attachmentsWhereTheAgentRuns = inCloud ? attachmentsForCloud(args.attachments).map((sent) => sent.inCloud) : args.attachments
  const typedPromptText = buildPromptText(args.promptOverride ?? promptBody, attachmentsWhereTheAgentRuns)
  const userPromptText = providerUsesSdkSession(args.provider)
    ? withBeaconMentions(typedPromptText, args.content, deps.getBeacons(), deps.isBeaconOnline)
    : typedPromptText
  const promptFor = (forkedNatively: boolean): string => {
    const primer = shouldInjectPrimer(chat, targetProvider, Boolean(args.userClearedContext), forkedNatively)
      ? buildHistoryPrimer(loadExistingMessages(), userPromptText)
      : null
    return primer ?? userPromptText
  }

  const lookupProject = (id: string) => {
    const p = deps.store.getProject(id)
    return p ? { title: p.title, instructions: p.instructions } : undefined
  }
  const harness = resolveChatHarness(chat, (id) => deps.store.getProject(id) ?? undefined)
  const instructionOptions = {
    harness,
    globalPromptAppend: deps.getAppSettingsSnapshot().globalPromptAppend,
    projectInstructions: resolveProjectInstructions(chat, lookupProject),
  }
  const boundProjects = resolveBoundProjects(chat, (id) => {
    const p = lookupProject(id)
    return p ? { title: p.title, active: true } : undefined
  })
  const spawn = resolveSpawnPaths(chat, project.localPath)
  const boundary = workspaceBoundary(harness, {
    projectRoot: project.localPath,
    cwd: spawn.cwd,
    additionalDirectories: spawn.additionalDirectories,
  })
  const refusal = boundaryRefusal(boundary, args.provider)
  if (refusal !== null) throw new Error(refusal)

  let turn: HarnessTurn
  let promptContent: string
  if (inCloud) {
    promptContent = userPromptText
    turn = await startCloudTurn(deps, ctx, userPromptText)
  } else if (isClaudeSdkProvider(args.provider)) {
    promptContent = promptFor(pendingForkToken != null)
    logSendToStartingProfile(args.profile, "start_turn.provider_boot.begin", {
      chatId: args.chatId,
      provider: args.provider,
      model: args.model,
    })
    turn = await deps.startClaudeTurn({
      chatId: args.chatId,
      projectId: project.id,
      localPath: spawn.cwd,
      additionalDirectories: spawn.additionalDirectories,
      boundProjects,
      instructions: instructionOptions,
      ...(boundary ? { boundary } : {}),
      model: args.model,
      effort: args.effort,
      planMode: args.planMode,
      sessionToken: pendingForkToken ?? existingToken,
      forkSession: pendingForkToken != null,
      onToolRequest,
      provider: args.provider,
    })
    logSendToStartingProfile(args.profile, "start_turn.provider_boot.ready", {
      chatId: args.chatId,
      provider: args.provider,
      model: args.model,
    })
  } else if (args.provider === "antigravity") {
    logSendToStartingProfile(args.profile, "start_turn.provider_boot.begin", {
      chatId: args.chatId,
      provider: args.provider,
      model: args.model,
    })
    const session = await deps.antigravityManager.startSession({
      chatId: args.chatId,
      cwd: spawn.cwd,
      sessionToken: pendingForkToken ? null : existingToken,
      pendingForkSessionToken: pendingForkToken,
      developerInstructions: buildCodexDeveloperInstructions({
        ...instructionOptions,
        boundProjects,
        skills: deps.listSkills(args.chatId),
        mcpSkills: await deps.mcpSkills?.roster(args.chatId),
        genui: isGenUIEnabled(),
        peerMessaging: deps.antigravityManager.offersKannaTools,
        memory: await deps.memory?.prompt(project.id, deps.antigravityManager.offersKannaTools ? "write" : "none"),
      }),
    })
    if (pendingForkToken && session.sessionToken) {
      await deps.store.setPendingForkSessionToken(args.chatId, null)
    }
    promptContent = promptFor(session.forked)
    logSendToStartingProfile(args.profile, "start_turn.session_ready", {
      chatId: args.chatId,
      provider: args.provider,
      model: args.model,
    })
    turn = await deps.antigravityManager.startTurn({
      chatId: args.chatId,
      content: promptContent,
      model: args.model,
      effort: isAntigravityReasoningEffort(args.effort) ? args.effort : undefined,
      planMode: args.planMode,
      onToolRequest,
    })
    logSendToStartingProfile(args.profile, "start_turn.provider_boot.ready", {
      chatId: args.chatId,
      provider: args.provider,
      model: args.model,
    })
  } else {
    logSendToStartingProfile(args.profile, "start_turn.provider_boot.begin", {
      chatId: args.chatId,
      provider: args.provider,
      model: args.model,
    })
    const sessionToken = await deps.codexManager.startSession({
      chatId: args.chatId,
      cwd: spawn.cwd,
      projectId: project.id,
      ...(boundary ? { boundary } : {}),
      model: args.model,
      serviceTier: args.serviceTier,
      sessionToken: existingToken,
      pendingForkSessionToken: pendingForkToken,
      developerInstructions: buildCodexDeveloperInstructions({
        ...instructionOptions,
        boundProjects,
        skills: deps.listSkills(args.chatId),
        mcpSkills: await deps.mcpSkills?.roster(args.chatId),
        genui: isGenUIEnabled(),
        planProgress: true,
        peerMessaging: deps.codexManager.offersKannaTools,
        memory: await deps.memory?.prompt(project.id, deps.codexManager.offersKannaTools ? "write" : "none"),
      }),
    })
    if (pendingForkToken && sessionToken) {
      await deps.store.setPendingForkSessionToken(args.chatId, null)
    }
    promptContent = promptFor(pendingForkToken != null)
    logSendToStartingProfile(args.profile, "start_turn.session_ready", {
      chatId: args.chatId,
      provider: args.provider,
      model: args.model,
    })
    turn = await deps.codexManager.startTurn({
      chatId: args.chatId,
      content: promptContent,
      model: args.model,
      effort: isCodexReasoningEffort(args.effort) ? args.effort : undefined,
      serviceTier: args.serviceTier,
      planMode: args.planMode,
      onToolRequest,
    })
    logSendToStartingProfile(args.profile, "start_turn.provider_boot.ready", {
      chatId: args.chatId,
      provider: args.provider,
      model: args.model,
    })
  }

  if (starting.cancelRequested) {
    logSendToStartingProfile(args.profile, "start_turn.cancelled_during_boot", {
      chatId: args.chatId,
      provider: args.provider,
    })
    await interruptWithGrace(turn)
    turn.close()
    return
  }

  const active: ActiveTurn = {
    chatId: args.chatId,
    provider: args.provider,
    turn,
    startedAt: starting.startedAt,
    sessionId: deps.claudeSessions.get(args.chatId)?.id,
    model: args.model,
    effort: args.effort,
    serviceTier: args.serviceTier,
    planMode: args.planMode,
    status: args.provider === "claude" || inCloud ? "running" : "starting",
    postToolFollowUp: null,
    hasFinalResult: false,
    cancelRequested: false,
    cancelRecorded: false,
    clientTraceId: args.profile?.traceId,
    profilingStartedAt: args.profile?.startedAt,
    waitStartedAt: null,
    cronRun: args.cronRun,
    runOrigin: starting.runOrigin,
    environmentId: starting.environmentId,
    compactionTurn: args.compactionTurn,
    userMessageId: appendedUserMessageId ?? deps.findLastUserMessageId(args.chatId),
    scheduleId: args.autoContinue?.scheduleId,
    ...(!inCloud && isClaudeSdkProvider(args.provider) && (pendingForkToken ?? existingToken) !== null
      ? {
          retryOnFreshSession: () =>
            startTurnForChat(deps, { ...args, appendUserPrompt: false, onTurnRecorded: undefined, profile: null }),
        }
      : {}),
  }
  deps.activeTurns.set(args.chatId, active)
  logSendToStartingProfile(args.profile, "start_turn.active_turn_registered", {
    chatId: args.chatId,
    status: active.status,
  })
  deps.emitStateChange(args.chatId, { immediate: active.status === "starting" })
  logSendToStartingProfile(args.profile, "start_turn.state_change_emitted", {
    chatId: args.chatId,
    status: active.status,
  })

  if (turn.getAccountInfo) {
    void turn.getAccountInfo()
      .then(async (accountInfo) => {
        const session = deps.claudeSessions.get(args.chatId)
        if (isEndpointProvider(args.provider)) {
          if (!session) return
          if (session.accountInfoLoaded) return
          session.accountInfoLoaded = true
          await deps.store.appendMessage(args.chatId, timestamped({
            kind: "account_info",
            accountInfo: {
              tokenSource: args.provider,
              ...(session.endpointKeyMasked ? { oauthKeyMasked: session.endpointKeyMasked } : {}),
              ...(session.endpointModel ? { organization: session.endpointModel } : {}),
            },
          }))
          deps.emitStateChange(args.chatId)
        } else {
          if (!accountInfo) return
          let augmented = accountInfo
          if (args.provider === "claude") {
            if (!session) return
            if (session.accountInfoLoaded) return
            session.accountInfoLoaded = true
            if (session.activeTokenId) {
              augmented = {
                ...accountInfo,
                tokenSource: "kanna-oauth-pool",
                ...(session.oauthLabel ? { organization: session.oauthLabel } : {}),
                ...(session.oauthKeyMasked ? { oauthKeyMasked: session.oauthKeyMasked } : {}),
              }
            } else if (session.oauthKeyMasked && !accountInfo.oauthKeyMasked) {
              augmented = { ...accountInfo, oauthKeyMasked: session.oauthKeyMasked }
            }
          }
          await deps.store.appendMessage(args.chatId, timestamped({ kind: "account_info", accountInfo: augmented }))
          deps.emitStateChange(args.chatId)
        }
      })
      .catch(() => undefined)
  }

  if (!inCloud && providerUsesSdkSession(args.provider)) {
    const session = deps.claudeSessions.get(args.chatId)
    if (!session) {
      throw new Error("SDK session was not initialized")
    }
    const promptSeq = session.beginPrompt()
    active.claudePromptSeq = promptSeq
    logClaudeSteer("claude_prompt_sent", {
      chatId: args.chatId,
      sessionId: session.id,
      promptSeq,
      activeStatus: active.status,
      contentPreview: args.content.slice(0, 160),
      pendingPromptSeqs: [...session.pendingPromptSeqs],
    })
    await session.session.sendPrompt(promptContent)
    session.lastUsedAt = Date.now()
    logSendToStartingProfile(args.profile, "start_turn.claude_prompt_sent", {
      chatId: args.chatId,
    })
    return
  }

  void deps.runTurn(active)
}
