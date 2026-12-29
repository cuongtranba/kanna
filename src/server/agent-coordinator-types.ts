
import type { AgentProvider } from "#shared/core-types.ts"
import type { CloudRuns } from "#server/cloud-runs/cloud-runs.ts"
import type { ChatWorktrees } from "#server/run-scheduler/chat-worktrees.ts"
import type { RunVariables } from "#shared/run-environments/settings.ts"
import type { AgentAppSettingsView } from "#server/agent-app-settings-view.ts"
import type { AnalyticsReporter } from "#server/analytics.ts"
import type { StartClaudeSessionArgs } from "#server/claude-session-start.ts"
import type { CodexAppServerManager } from "#server/codex-app-server.ts"
import type { AntigravityAcpManager } from "#server/antigravity-acp.ts"
import type { GenerateChatTitleResult } from "#server/generate-title.ts"
import type { ClaudeSessionHandle } from "#server/harness-types.ts"
import type {
  LlmProviderSnapshot,
  McpOAuthState,
  Subagent,
} from "#shared/types.ts"
import type { EventStore } from "#server/event-store.ts"
import type { LimitDetector } from "#server/auto-continue/limit-detector.ts"
import type { ScheduleManager } from "#server/auto-continue/schedule-manager.ts"
import type { TunnelGateway } from "#server/cloudflare-tunnel/gateway.ts"
import type { RunQuotas } from "#server/run-quotas/run-quotas.ts"
import type { OAuthTokenPool } from "#server/oauth-pool/oauth-token-pool.ts"
import type { ToolCallbackService } from "#server/tool-callback.ts"
import type { ChatPermissionPolicy } from "#shared/permission-policy.ts"
import type { AgentRuntimeConfig } from "#server/agent-runtime-config.ts"

export interface ClaudeSessionLifecycleOptions {
  idleMs: number
  maxResidentSessions: number
  sweepIntervalMs: number
  backgroundTaskMaxMs: number
  backgroundTaskMaxWakes: number
}

export interface AgentCoordinatorArgs {
  store: EventStore
  onStateChange: (chatId?: string, options?: { immediate?: boolean }) => void
  analytics?: AnalyticsReporter
  codexManager?: CodexAppServerManager
  antigravityManager?: AntigravityAcpManager
  generateTitle?: (messageContent: string, cwd: string) => Promise<GenerateChatTitleResult>
  tunnelGateway?: TunnelGateway
  startClaudeSession?: (args: StartClaudeSessionArgs) => Promise<ClaudeSessionHandle>
  claudeLimitDetector?: LimitDetector
  scheduleManager?: ScheduleManager
  cronScheduler?: import("#server/cron/scheduler.ts").CronScheduler
  getAutoResumePreference?: () => boolean
  runtimeConfig?: AgentRuntimeConfig
  getSubagents?: () => Subagent[]
  getAppSettingsSnapshot?: () => Partial<AgentAppSettingsView>
  getRunVariables?: (provider: AgentProvider) => RunVariables
  onAppSettingsChange?: (listener: () => void) => void
  chatWorktrees?: ChatWorktrees
  cloudRuns?: CloudRuns
  runQuotas?: RunQuotas
  oauthPool?: OAuthTokenPool
  toolCallback?: ToolCallbackService
  chatPolicy?: ChatPermissionPolicy
  claudeSessionLifecycle?: Partial<ClaudeSessionLifecycleOptions>
  workflowRegistry?: import("#server/workflow-registry.ts").WorkflowRegistry
  boardRegistry?: import("#server/board-registry.ts").BoardRegistry
  inboxRegistry?: import("#server/inbox/inbox-registry.ts").InboxRegistry
  beaconRegistry?: import("#server/beacon-registry.ts").BeaconRegistry
  peerMessenger?: import("#server/peer-messaging/peer-messenger.ts").PeerMessenger
  mcpSkills?: import("#server/mcp-skills/mcp-skill-access.ts").McpSkillAccess
  memory?: import("#server/memory/memory-access.ts").MemoryAccess
  getBeacons?: () => readonly import("#shared/beacon-config.ts").BeaconConfig[]
  subagentTranscriptRegistry?: import("#server/subagent-transcript-registry.ts").SubagentTranscriptRegistry
  readLlmProvider?: () => Promise<LlmProviderSnapshot>
  getCustomProviderCredential?: (id: string) => import("#shared/custom-providers.ts").CustomProviderCredential | null
  listOpenRouterModels?: () => Promise<import("#shared/types.ts").OpenRouterModel[]>
  localCatalog?: import("#server/local-catalog.ts").LocalCatalogService
  cliCommands?: import("#server/claude-cli-commands.ts").ClaudeCliCommands
  persistOAuthState?: (id: string, oauth: McpOAuthState) => Promise<void>
  backgroundTaskOutputRegistry?: import("#server/background-task-output-registry.ts").BackgroundTaskOutputRegistry
  liveBlocks?: import("#server/live-block-throttle.ts").LiveBlockHub
  genuiDatasets?: import("#server/genui/dataset-service.ts").GenUIDatasetService
  onTurnOutcome?: (chatId: string, outcome: "finished" | "failed" | "cancelled") => void
}
