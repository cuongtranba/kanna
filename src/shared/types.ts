import type { z } from "zod"
import type {
  chatAttachmentSchema,
  githubReleaseSchema,
  llmProviderSnapshotSchema,
  llmProviderValidationResultSchema,
  pushSubscribeRequestPayloadSchema,
  updateInstallResultSchema,
  updateSnapshotSchema,
} from "#shared/types.schema.ts"
import type { chatHistoryPageSchema } from "#shared/transcript-types.schema.ts"
import type {
  installedSkillsSnapshotSchema,
  skillInstallResultSchema,
  skillSearchSnapshotSchema,
  skillUninstallResultSchema,
} from "#shared/commands/results/packages.ts"
import type { CommandOrigin } from "#shared/command-origin.ts"
import type { ChatPermissionPolicyOverride } from "#shared/permission-policy.ts"
import type { PeerInboundMode } from "#shared/peer-messaging/inbound.ts"
import type { HarnessProfile } from "#shared/harness-profile.ts"

export * from "#shared/core-types.ts"
export * from "#shared/provider-model-types.ts"
export * from "#shared/tool-call-types.ts"
export * from "#shared/transcript-types.ts"
export * from "#shared/mcp-types.ts"
export * from "#shared/subagent-types.ts"
export * from "#shared/app-settings-types.ts"
export * from "#shared/git-diff-types.ts"

import type { AgentProvider, KannaStatus, LlmProviderKind } from "#shared/core-types.ts"
import type {
  ModelOptions,
  ProviderCatalogEntry,
} from "#shared/provider-model-types.ts"
import type { TranscriptEntry } from "#shared/transcript-types.ts"
import type { StackActivity } from "#shared/stack-activity.ts"
import type {
  ClaudeSessionLifecycleStatus,
  CloudflareTunnelRecord,
} from "#shared/app-settings-types.ts"
import type { SubagentErrorCode, SubagentRunSummary, LoopProgressSnapshot } from "#shared/subagent-types.ts"

export type SkillSearchResult = SkillSearchSnapshot["skills"][number]

export type SkillSearchSnapshot = z.output<typeof skillSearchSnapshotSchema>

export type SkillInstallResult = z.output<typeof skillInstallResultSchema>

export type SkillUninstallResult = z.output<typeof skillUninstallResultSchema>

export type InstalledSkillSummary = InstalledSkillsSnapshot["skills"][number]

export type InstalledSkillsSnapshot = z.output<typeof installedSkillsSnapshotSchema>

export type GithubRelease = z.output<typeof githubReleaseSchema>

export type ChatAttachment = z.output<typeof chatAttachmentSchema>

export interface UploadedAttachment extends ChatAttachment {
  reused?: boolean
}

export interface QueuedChatMessage {
  id: string
  content: string
  attachments: ChatAttachment[]
  createdAt: number
  provider?: AgentProvider
  model?: string
  modelOptions?: ModelOptions
  planMode?: boolean
  autoContinue?: { scheduleId: string }
  cronRun?: import("#shared/cron/types.ts").CronRunTag
  origin?: CommandOrigin
  clientSendId?: string
}

export interface InternalUserAttachmentsData {
  userText: string
  attachments: ChatAttachment[]
  llmHintText: string
}

export type PushTransitionKind = "waiting_for_user" | "failed" | "completed" | "inbox" | "inbox_proposal"

export interface PushAction {
  action: "send"
  title: string
}

export interface PushSubscriptionRecord {
  id: string
  endpoint: string
  keys: { p256dh: string; auth: string }
  label: string
  userAgent: string
  createdAt: number
  lastSeenAt: number
}

export interface PushPayload {
  v: 1
  kind: PushTransitionKind
  projectLocalPath: string
  projectTitle: string
  chatId: string
  chatTitle: string
  chatUrl: string
  threadId?: string
  proposalId?: string
  body?: string
  actions?: PushAction[]
  ts: number
}

export interface PushPreferences {
  globalEnabled: boolean
  mutedProjectPaths: string[]
  mutedChatIds: string[]
}

export interface PushDeviceSummary {
  id: string
  label: string
  userAgent: string
  createdAt: number
  lastSeenAt: number
  isCurrentDevice: boolean
}

export interface PushConfigSnapshot {
  vapidPublicKey: string
  preferences: PushPreferences
  devices: PushDeviceSummary[]
}

export type PushSubscribeRequestPayload = z.output<typeof pushSubscribeRequestPayloadSchema>

export interface ProjectSummary {
  id: string
  localPath: string
  title: string
  createdAt: number
  updatedAt: number
  instructions?: string
  harness?: HarnessProfile
}

export interface Stack {
  id: string
  title: string
  projectIds: string[]
  createdAt: number
  updatedAt: number
  instructions?: string
}

export interface StackSummary {
  id: string
  title: string
  projectIds: string[]
  memberCount: number
  createdAt: number
  updatedAt: number
  instructions?: string
  activity?: StackActivity
}

export interface StackBinding {
  projectId: string
  worktreePath: string
  role: "primary" | "additional"
}

export interface ChatActivity {
  agents: number
  workflow: { name: string | null; agentCount: number } | null
  loop: { done: number; total: number } | null
  backgroundTasks: number
  cron: { nextFireAt: number | null; paused: boolean } | null
  awaitingAnswer: boolean
  lastRunFailure: { code: SubagentErrorCode | null } | null
}

export const EMPTY_CHAT_ACTIVITY: ChatActivity = {
  agents: 0,
  workflow: null,
  loop: null,
  backgroundTasks: 0,
  cron: null,
  awaitingAnswer: false,
  lastRunFailure: null,
}

export interface SidebarChatRow {
  _id: string
  _creationTime: number
  chatId: string
  title: string
  status: KannaStatus
  unread: boolean
  localPath: string
  checkoutPath?: string
  provider: AgentProvider | null
  lastMessageAt?: number
  activity: ChatActivity
  canFork?: boolean
  stateEnteredAt?: number
  stackId?: string
  sessionState?: ClaudeSessionLifecycleStatus
  hasPolicyOverride?: boolean
  peerInbound?: PeerInboundMode
  pinnedAt?: number
  hasProblem?: boolean
}

export interface SidebarProjectGroup {
  groupKey: string
  localPath: string
  chats: SidebarChatRow[]
  previewChats: SidebarChatRow[]
  olderChats: SidebarChatRow[]
  archivedChats?: SidebarChatRow[]
  defaultCollapsed: boolean
  starredAt?: number
  sourceProvider?: AgentProvider | null
  instructions?: string
  harness?: HarnessProfile
}

export interface SidebarData {
  starredProjectGroups: SidebarProjectGroup[]
  projectGroups: SidebarProjectGroup[]
  stacks: StackSummary[]
}

export interface LocalProjectSummary {
  localPath: string
  title: string
  source: "saved" | "discovered"
  lastOpenedAt?: number
  chatCount: number
  folderMissing?: true
}

export interface LocalProjectsSnapshot {
  machine: {
    id: "local"
    displayName: string
    platform: NodeJS.Platform
    homeDir: string
  }
  projects: LocalProjectSummary[]
}

export interface LlmProviderFile {
  provider?: LlmProviderKind
  apiKey?: string
  model?: string
  baseUrl?: string | null
}

export type LlmProviderSnapshot = z.output<typeof llmProviderSnapshotSchema>

export type LlmProviderValidationResult = z.output<typeof llmProviderValidationResultSchema>

export type UpdateStatus = UpdateSnapshot["status"]

export type UpdateSnapshot = z.output<typeof updateSnapshotSchema>

export type UpdateInstallErrorCode = NonNullable<UpdateInstallResult["errorCode"]>

export type UpdateInstallResult = z.output<typeof updateInstallResultSchema>

export interface ChatTimingCumulativeMs {
  idle: number
  starting: number
  running: number
  waiting_for_user: number
  failed: number
}

export interface ChatStateTimings {
  activeSessionStartedAt: number
  chatCreatedAt: number
  stateEnteredAt: number
  lastTurnDurationMs: number | null
  derivedAtMs: number
  cumulativeMs: ChatTimingCumulativeMs
}

export interface ChatBackgroundTask {
  id: string
  taskType: string | null
  description: string | null
  startedAt: number
  hasOutput: boolean
}

export interface ChatRuntime {
  chatId: string
  projectId: string
  localPath: string
  title: string
  status: KannaStatus
  isDraining: boolean
  provider: AgentProvider | null
  planMode: boolean
  sessionTokensByProvider: Partial<Record<AgentProvider, string | null>>
  timings: ChatStateTimings
  policyOverride: ChatPermissionPolicyOverride | null
  sessionState: ClaudeSessionLifecycleStatus
  backgroundTasks: ChatBackgroundTask[]
}

export interface ChatHistorySnapshot {
  hasOlder: boolean
  olderCursor: string | null
  recentLimit: number
}

export type SlashCommandKind = "command" | "skill"

export type SlashCommandScope = "builtin" | "cli" | "personal" | "project" | "plugin" | "mcp"

export interface SlashCommand {
  name: string
  description: string
  argumentHint: string
  kind?: SlashCommandKind
  scope?: SlashCommandScope
  server?: string
}

export interface ProjectCommandsSnapshot {
  projectId: string
  commands: SlashCommand[]
}

export interface ResolvedStackBinding {
  projectId: string
  projectTitle: string
  worktreePath: string
  role: "primary" | "additional"
  projectStatus: "active" | "missing"
}

export interface ProjectInstructionBlock {
  projectId: string
  projectTitle: string
  instructions: string
}

export interface ChatSnapshot {
  runtime: ChatRuntime
  queuedMessages: QueuedChatMessage[]
  messages: TranscriptEntry[]
  history: ChatHistorySnapshot
  availableProviders: ProviderCatalogEntry[]
  schedules: Record<string, AutoContinueSchedule>
  liveScheduleId: string | null
  tunnels: Record<string, CloudflareTunnelRecord>
  liveTunnelId: string | null
  resolvedBindings?: ResolvedStackBinding[]
  subagentRuns: Record<string, SubagentRunSummary>
  loopProgress: LoopProgressSnapshot
  cronJobs: readonly import("#shared/cron/types.ts").CronJobSnapshot[]
  seq?: number
}

export type ChatHistoryPage = z.output<typeof chatHistoryPageSchema>

export interface KannaSnapshot {
  sidebar: SidebarData
  chat?: ChatSnapshot | null
}

export type InteractiveToolKind = "ask_user_question" | "exit_plan_mode"

export type PendingToolResolution = "user" | "interrupted" | "superseded" | "replied_in_chat"

export interface PendingToolSnapshot {
  toolUseId: string
  toolKind: InteractiveToolKind
}

export type AutoContinueScheduleState = "proposed" | "scheduled" | "fired" | "cancelled"

export interface AutoContinueSchedule {
  scheduleId: string
  state: AutoContinueScheduleState
  scheduledAt: number | null
  tz: string
  resetAt: number
  detectedAt: number
  prompt?: string
}


