import type { RunOrigin } from "#shared/run-environments/run-origin.ts"
import type { AgentProvider, KannaStatus, SlashCommand } from "#shared/types.ts"
import type { ClaudeSessionHandle, HarnessTurn } from "#server/harness-types.ts"
import { ANTHROPIC_ENDPOINT_KEY, type SessionEndpointKey } from "#server/sdk-endpoint.ts"

export interface SessionBackgroundTask {
  taskType: string | null
  description: string | null
  startedAt: number
  outputPath: string | null
}

export interface StartingTurn {
  chatId: string
  provider: AgentProvider
  startedAt: number
  cancelRequested: boolean
  runOrigin: RunOrigin
  environmentId: string
}

export type CompactionTurnKind = "proactive" | "user" | "codex_summary"

export function isProactiveCompactTurn(turn: Pick<ActiveTurn, "compactionTurn"> | undefined): boolean {
  return turn?.compactionTurn === "proactive"
}

export interface ActiveTurn {
  chatId: string
  provider: AgentProvider
  turn: HarnessTurn
  startedAt: number
  sessionId?: string
  claudePromptSeq?: number
  model: string
  effort?: string
  serviceTier?: "fast"
  planMode: boolean
  status: KannaStatus
  postToolFollowUp: { content: string; planMode: boolean } | null
  hasFinalResult: boolean
  cancelRequested: boolean
  cancelRecorded: boolean
  clientTraceId?: string
  profilingStartedAt?: number
  waitStartedAt: number | null
  compactionTurn?: CompactionTurnKind
  cronRun?: import("#shared/cron/types.ts").CronRunTag
  runOrigin?: RunOrigin
  environmentId?: string
  usage?: import("#shared/subagent-types.ts").ProviderUsage
  codexErrorInfo?: import("#shared/codex-error-classification.ts").CodexErrorInfoTag
  userMessageId: string | null
  scheduleId?: string
  midTurnInjections?: number
  retryOnFreshSession?: () => Promise<void>
}

export function markTurnStarted(turn: Pick<ActiveTurn, "status">): void {
  if (turn.status !== "waiting_for_user") turn.status = "running"
}

export interface ClaudeSessionStateInit {
  id: string
  chatId: string
  session: ClaudeSessionHandle
  localPath: string
  model: string
  planMode: boolean
  lastUsedAt: number
  additionalDirectories?: string[]
  effort?: string
  sessionToken?: string | null
  accountInfoLoaded?: boolean
  nextPromptSeq?: number
  pendingPromptSeqs?: number[]
  activeTokenId?: string | null
  oauthKeyMasked?: string | null
  oauthLabel?: string | null
  endpointKeyMasked?: string | null
  endpointModel?: string | null
  endpointLabel?: string | null
  endpointKey?: SessionEndpointKey
  endpointFingerprint?: string
  backgroundTasks?: Map<string, SessionBackgroundTask>
  backgroundTaskDeadlineAt?: number
  backgroundTaskWakeCount?: number
  backgroundTasksLevelSourced?: boolean
  selfWakeActive?: boolean
  recentToolDescriptions?: Map<string, string>
  backgroundLaunchToolIds?: Set<string>
  loopArmedAtSpawn?: boolean
  cancelledResultPending?: number
  suppressSessionTokenPersist?: boolean
  backgroundTaskWakeSuppressed?: boolean
  workflowsDirRegistered?: boolean
  mcpBearersUsableUntil?: number | null
  harnessKey?: string
}

const ASK_USER_QUESTION_UNANSWERED_CAPABILITY = "ask_user_question_unanswered_v1"

type BackgroundTaskMeta = { id: string; taskType: string | null; description: string | null }

export class ClaudeSessionState {
  id: string
  chatId: string
  session: ClaudeSessionHandle
  localPath: string
  additionalDirectories: string[]
  model: string
  effort?: string
  planMode: boolean
  sessionToken: string | null
  accountInfoLoaded: boolean
  nextPromptSeq: number
  pendingPromptSeqs: number[]
  activeTokenId: string | null
  oauthKeyMasked: string | null
  oauthLabel: string | null
  endpointKeyMasked: string | null
  endpointModel: string | null
  endpointLabel: string | null
  endpointKey: SessionEndpointKey
  endpointFingerprint: string
  lastUsedAt: number
  backgroundTasks: Map<string, SessionBackgroundTask>
  backgroundTaskDeadlineAt: number
  backgroundTaskWakeCount: number
  backgroundTasksLevelSourced: boolean
  selfWakeActive: boolean
  recentToolDescriptions: Map<string, string>
  backgroundLaunchToolIds: Set<string>
  loopArmedAtSpawn: boolean
  workflowsDirRegistered?: boolean
  cancelledResultPending: number
  suppressSessionTokenPersist: boolean
  backgroundTaskWakeSuppressed: boolean
  contextClearPending = false
  harnessKey: string
  readonly injectedPromptIds = new Set<string>()
  mcpBearersUsableUntil: number | null
  private cliCapabilities: ReadonlySet<string> = new Set()

  constructor(init: ClaudeSessionStateInit) {
    this.id = init.id
    this.chatId = init.chatId
    this.session = init.session
    this.localPath = init.localPath
    this.model = init.model
    this.planMode = init.planMode
    this.lastUsedAt = init.lastUsedAt
    this.additionalDirectories = init.additionalDirectories ?? []
    this.effort = init.effort
    this.sessionToken = init.sessionToken ?? null
    this.accountInfoLoaded = init.accountInfoLoaded ?? false
    this.nextPromptSeq = init.nextPromptSeq ?? 0
    this.pendingPromptSeqs = init.pendingPromptSeqs ?? []
    this.activeTokenId = init.activeTokenId ?? null
    this.oauthKeyMasked = init.oauthKeyMasked ?? null
    this.oauthLabel = init.oauthLabel ?? null
    this.endpointKeyMasked = init.endpointKeyMasked ?? null
    this.endpointModel = init.endpointModel ?? null
    this.endpointLabel = init.endpointLabel ?? null
    this.endpointKey = init.endpointKey ?? ANTHROPIC_ENDPOINT_KEY
    this.endpointFingerprint = init.endpointFingerprint ?? ANTHROPIC_ENDPOINT_KEY
    this.backgroundTasks = init.backgroundTasks ?? new Map()
    this.backgroundTaskDeadlineAt = init.backgroundTaskDeadlineAt ?? 0
    this.backgroundTaskWakeCount = init.backgroundTaskWakeCount ?? 0
    this.backgroundTasksLevelSourced = init.backgroundTasksLevelSourced ?? false
    this.selfWakeActive = init.selfWakeActive ?? false
    this.recentToolDescriptions = init.recentToolDescriptions ?? new Map()
    this.backgroundLaunchToolIds = init.backgroundLaunchToolIds ?? new Set()
    this.loopArmedAtSpawn = init.loopArmedAtSpawn ?? false
    this.harnessKey = init.harnessKey ?? ""
    this.workflowsDirRegistered = init.workflowsDirRegistered
    this.cancelledResultPending = init.cancelledResultPending ?? 0
    this.suppressSessionTokenPersist = init.suppressSessionTokenPersist ?? false
    this.backgroundTaskWakeSuppressed = init.backgroundTaskWakeSuppressed ?? false
    this.mcpBearersUsableUntil = init.mcpBearersUsableUntil ?? null
  }

  noteCliCapabilities(capabilities: readonly string[]): void {
    this.cliCapabilities = new Set(capabilities)
  }

  acceptsUnansweredQuestions(): boolean {
    return this.cliCapabilities.has(ASK_USER_QUESTION_UNANSWERED_CAPABILITY)
  }

  mcpBearersExpired(now: number): boolean {
    return this.mcpBearersUsableUntil !== null && now >= this.mcpBearersUsableUntil
  }

  isHoldingWork(now: number): boolean {
    if (this.backgroundTasks.size === 0) return false
    if (this.backgroundTasksLevelSourced) return true
    return now < this.backgroundTaskDeadlineAt
  }

  guardExpired(now: number): boolean {
    if (this.backgroundTasks.size === 0) return false
    if (this.backgroundTasksLevelSourced) return false
    return now >= this.backgroundTaskDeadlineAt
  }

  beginPrompt(): number {
    const promptSeq = this.nextPromptSeq + 1
    this.nextPromptSeq = promptSeq
    this.pendingPromptSeqs.push(promptSeq)
    this.cancelledResultPending = 0
    return promptSeq
  }

  completePrompt(): number | null {
    return this.pendingPromptSeqs.shift() ?? null
  }

  cancelPrompt(promptSeq: number): void {
    const index = this.pendingPromptSeqs.indexOf(promptSeq)
    if (index >= 0) this.pendingPromptSeqs.splice(index, 1)
    this.cancelledResultPending += 1
  }

  cancelSelfWake(): void {
    this.selfWakeActive = false
    this.suppressBackgroundWake()
    this.cancelledResultPending += 1
  }

  suppressBackgroundWake(): void {
    if (this.hasBackgroundTasks()) this.backgroundTaskWakeSuppressed = true
  }

  swallowCancelledErrorResult(): boolean {
    if (this.cancelledResultPending === 0) return false
    this.cancelledResultPending -= 1
    this.selfWakeActive = false
    return true
  }

  persistsSessionToken(): boolean {
    return this.cancelledResultPending === 0 && !this.suppressSessionTokenPersist
  }

  canArmSelfWake(): boolean {
    return !this.backgroundTaskWakeSuppressed && this.cancelledResultPending === 0
  }

  noteUserSend(maxMs: number, now: number): void {
    if (this.backgroundTasks.size > 0) {
      this.backgroundTaskDeadlineAt = now + maxMs
      this.backgroundTaskWakeCount = 0
    }
    this.backgroundTaskWakeSuppressed = false
  }

  noteLaunch(
    launches: Array<{ id: string; outputPath: string | null }>,
    launchDescription: string | null,
    maxMs: number,
    now: number,
  ): Array<{ id: string; outputPath: string | null }> {
    if (launches.length === 0) return []

    if (this.backgroundTasks.size === 0) this.backgroundTaskWakeCount = 0

    const added: Array<{ id: string; outputPath: string | null }> = []
    for (const { id, outputPath } of launches) {
      const existing = this.backgroundTasks.get(id)
      if (!existing) {
        this.backgroundTasks.set(id, {
          taskType: null,
          description: launchDescription,
          startedAt: now,
          outputPath,
        })
        added.push({ id, outputPath })
      } else if (existing.outputPath === null && outputPath !== null) {
        this.backgroundTasks.set(id, { ...existing, outputPath })
        added.push({ id, outputPath })
      }
    }

    if (added.length > 0 || launches.length > 0) {
      this.backgroundTaskDeadlineAt = now + maxMs
    }

    return added
  }

  noteSettle(settledId: string, maxMs: number, now: number): void {
    this.backgroundTasks.delete(settledId)
    if (this.backgroundTasks.size > 0) {
      this.backgroundTaskDeadlineAt = now + maxMs
    } else {
      this.backgroundTaskDeadlineAt = 0
    }
  }

  applyLevelSnapshot(
    ids: string[],
    snapshot: readonly BackgroundTaskMeta[] | undefined,
    maxMs: number,
    now: number,
  ): void {
    this.backgroundTasksLevelSourced = true
    const wasEmpty = this.backgroundTasks.size === 0
    this.backgroundTasks = mergeBackgroundTaskSnapshot(this.backgroundTasks, ids, snapshot, now)
    if (wasEmpty && this.backgroundTasks.size > 0) this.backgroundTaskWakeCount = 0
    this.backgroundTaskDeadlineAt = this.backgroundTasks.size > 0 ? now + maxMs : 0
  }

  hasBackgroundTasks(): boolean {
    return this.backgroundTasks.size > 0
  }

  getBackgroundTaskEntries(): Array<[string, SessionBackgroundTask]> {
    return [...this.backgroundTasks.entries()]
  }

  getBackgroundTaskIds(): string[] {
    return [...this.backgroundTasks.keys()]
  }

  abandonBackgroundTasks(): string[] {
    const ids = [...this.backgroundTasks.keys()]
    this.backgroundTasks.clear()
    this.backgroundTaskDeadlineAt = 0
    return ids
  }
}

function mergeBackgroundTaskSnapshot(
  previous: ReadonlyMap<string, SessionBackgroundTask>,
  ids: readonly string[],
  meta: readonly { id: string; taskType: string | null; description: string | null }[] | undefined,
  now: number,
): Map<string, SessionBackgroundTask> {
  const metaById = new Map((meta ?? []).map((entry) => [entry.id, entry]))
  const next = new Map<string, SessionBackgroundTask>()
  for (const id of ids) {
    const prev = previous.get(id)
    const snapshotMeta = metaById.get(id)
    next.set(id, {
      taskType: snapshotMeta?.taskType ?? prev?.taskType ?? null,
      description: snapshotMeta?.description ?? prev?.description ?? null,
      startedAt: prev?.startedAt ?? now,
      outputPath: prev?.outputPath ?? null,
    })
  }
  return next
}

export type { SlashCommand }
