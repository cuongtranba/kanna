import type { MemoryAccess } from "#server/memory/memory-access.ts"
import type {
  AgentProvider,
  ChatAttachment,
  ModelOptions,
  ResolvedProjectBinding,
  SlashCommandKind,
  Subagent,
  TranscriptEntry,
} from "#shared/types.ts"
import type { BeaconConfig } from "#shared/beacon-config.ts"
import type { CommandOrigin } from "#shared/command-origin.ts"
import type { RunOrigin } from "#shared/run-environments/run-origin.ts"
import type { RunEnvironmentPublic } from "#shared/run-environments/settings.ts"
import type { CloudRuns } from "#server/cloud-runs/cloud-runs.ts"
import type { RunScheduler } from "#server/run-scheduler/run-scheduler.ts"
import type { CronRunTag } from "#shared/cron/types.ts"
import type { JsonValue } from "#shared/json.ts"
import type { KannaSystemPromptOptions, SkillRosterEntry } from "#shared/kanna-system-prompt.ts"
import type { McpSkillAccess } from "#server/mcp-skills/mcp-skill-access.ts"
import type { ChatRecord, ProjectRecord } from "#server/events.ts"
import type { ActiveTurn, ClaudeSessionState, CompactionTurnKind, StartingTurn } from "#server/claude-session-state.ts"
import type { PendingToolSlots } from "#server/pending-tool-slot.ts"
import type { HarnessTurn, HarnessToolRequest } from "#server/harness-types.ts"
import type { EventStore } from "#server/event-store.ts"
import type { CodexAppServerManager } from "#server/codex-app-server.ts"
import type { AntigravityAcpManager } from "#server/antigravity-acp.ts"
import type { SubagentOrchestrator } from "#server/subagent-orchestrator.ts"
import type { SendToStartingProfile } from "#server/claude-steer-log.ts"
import type { HarnessBoundary } from "#server/harness-boundary.ts"

export interface SendMessageOptions {
  provider?: AgentProvider
  model?: string
  modelOptions?: ModelOptions
  effort?: string
  planMode?: boolean
  autoContinue?: { scheduleId: string }
  cronRun?: CronRunTag
  origin?: CommandOrigin
  clientSendId?: string
  runOrigin?: RunOrigin
}

export interface StartClaudeTurnArgs {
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

export interface StartTurnAppSettings {
  globalPromptAppend?: string
}

export interface StartTurnDeps {
  activeTurns: Map<string, ActiveTurn>
  startingTurns: Map<string, StartingTurn>
  claudeSessions: Map<string, ClaudeSessionState>
  drainingStreams: Map<string, { turn: HarnessTurn }>
  mentionedSubagentIdsByChat: Map<string, string[]>

  store: EventStore
  codexManager: CodexAppServerManager
  antigravityManager: AntigravityAcpManager
  subagentOrchestrator: Pick<SubagentOrchestrator, "clearChatCancellation">

  clearDrainingStream: (chatId: string) => void
  emitStateChange: (chatId: string, options?: { immediate?: boolean }) => void
  getSubagents: () => Subagent[]
  getBeacons: () => readonly BeaconConfig[]
  isBeaconOnline: (beaconId: string) => boolean
  getAppSettingsSnapshot: () => StartTurnAppSettings
  listSkills: (chatId: string) => SkillRosterEntry[]
  mcpSkills?: McpSkillAccess
  memory?: MemoryAccess
  generateTitleInBackground: (chatId: string, content: string, localPath: string, optimisticTitle: string) => Promise<void>
  pendingTools: PendingToolSlots
  runs: Pick<RunScheduler, "whileBlocked">
  environmentOf: (chatId: string) => Pick<RunEnvironmentPublic, "id" | "kind">
  cloudRuns: CloudRuns | null
  closeLocalSession: (chatId: string) => void
  startClaudeTurn: (args: StartClaudeTurnArgs) => Promise<HarnessTurn>
  findLastUserMessageId: (chatId: string) => string | null
  runTurn: (active: ActiveTurn) => void
}

export interface StartTurnForChatArgs {
  chatId: string
  provider: AgentProvider
  content: string
  attachments: ChatAttachment[]
  model: string
  effort?: string
  serviceTier?: "fast"
  planMode: boolean
  appendUserPrompt: boolean
  steered?: boolean
  autoContinue?: { scheduleId: string }
  cronRun?: CronRunTag
  origin?: CommandOrigin
  clientSendId?: string
  runOrigin?: RunOrigin
  userClearedContext?: boolean
  profile?: SendToStartingProfile | null
  promptOverride?: string
  expandedCommand?: { name: string; kind: SlashCommandKind }
  onTurnRecorded?: () => Promise<void>
  compactionTurn?: CompactionTurnKind
}

export interface StartTurnAfterTurnStartedCtx {
  args: StartTurnForChatArgs
  starting: StartingTurn
  chat: ChatRecord
  project: ProjectRecord
  loadExistingMessages: () => readonly TranscriptEntry[]
  shouldGenerateTitle: boolean
  optimisticTitle: string | null
  appendedUserMessageId: string | null
}
