import type {
  AgentProvider,
  ChatAttachment,
  ModelOptions,
  ResolvedStackBinding,
  SlashCommandKind,
  Subagent,
  TranscriptEntry,
} from "#shared/types.ts"
import type { BeaconConfig } from "#shared/beacon-config.ts"
import type { CommandOrigin } from "#shared/command-origin.ts"
import type { CronRunTag } from "#shared/cron/types.ts"
import type { JsonValue } from "#shared/json.ts"
import type { KannaSystemPromptOptions, SkillRosterEntry } from "#shared/kanna-system-prompt.ts"
import type { McpSkillAccess } from "./mcp-skills/mcp-skill-access"
import type { ChatRecord, ProjectRecord } from "./events"
import type { ActiveTurn, ClaudeSessionState, CompactionTurnKind, StartingTurn } from "./claude-session-state"
import type { PendingToolSlots } from "./pending-tool-slot"
import type { HarnessTurn, HarnessToolRequest } from "./harness-types"
import type { EventStore } from "./event-store"
import type { CodexAppServerManager } from "./codex-app-server"
import type { AntigravityAcpManager } from "./antigravity-acp"
import type { SubagentOrchestrator } from "./subagent-orchestrator"
import type { SendToStartingProfile } from "./claude-steer-log"
import type { HarnessBoundary } from "./harness-boundary"

export interface SendMessageOptions {
  provider?: AgentProvider
  model?: string
  modelOptions?: ModelOptions
  effort?: string
  planMode?: boolean
  autoContinue?: { scheduleId: string }
  cronRun?: CronRunTag
  origin?: CommandOrigin
}

export interface StartClaudeTurnArgs {
  chatId: string
  projectId: string
  localPath: string
  additionalDirectories?: string[]
  stackProjects?: ResolvedStackBinding[]
  instructions?: Omit<KannaSystemPromptOptions, "stackProjects">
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
  generateTitleInBackground: (chatId: string, content: string, localPath: string, optimisticTitle: string) => Promise<void>
  pendingTools: PendingToolSlots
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
