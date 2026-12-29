import type { z } from "zod"
import type {
  subagentCommandResultSchema,
  subagentDeleteResultSchema,
} from "#shared/subagent-types.schema.ts"
import type { ClientCommand, CommandResult, NoResultClientCommand } from "#shared/commands/index.ts"
import type { backgroundTaskOutputReplySchema } from "#shared/commands/results/chat.ts"
import type {
  importSessionsByIdsResultSchema,
  projectDeleteResultSchema,
  terminalSnapshotSchema,
} from "#shared/commands/results/project.ts"
import type { editorOpenSettingsSchema } from "#shared/core-types.schema.ts"
import type { BeaconsSnapshot } from "#shared/beacon-status.ts"
import type {
  AppSettingsSnapshot,
  ChatDiffSnapshot,
  ChatSnapshot,
  KeybindingsSnapshot,
  LlmProviderSnapshot,
  LocalProjectsSnapshot,
  ProjectCommandsSnapshot,
  PushConfigSnapshot,
  SidebarData,
  UpdateSnapshot,
  EditorPreset,
} from "#shared/types.ts"
import type { ChatOpsEvent } from "#shared/chat-ops.ts"
import type { LiveBlock } from "#shared/live-block.ts"
import type { BoardOwnerKind, BoardSummary, BoardViewSnapshot } from "#shared/boards/types.ts"
import type { WorkflowRunSummary } from "#shared/workflow-types.ts"
import type { InboxSnapshot } from "#shared/inbox/types.ts"
import type { McpSourcesSnapshot } from "#shared/mcp-sources/types.ts"
import type { RunQuotasSnapshot, RunsSnapshot } from "#shared/run-environments/runs-snapshot.ts"
import type { WebhooksSnapshot } from "#shared/webhooks/types.ts"

export type { EditorPreset }

export type EditorOpenSettings = z.output<typeof editorOpenSettingsSchema>

export type SubscriptionTopic =
  | { type: "sidebar" }
  | { type: "local-projects" }
  | { type: "update" }
  | { type: "keybindings" }
  | { type: "app-settings" }
  | { type: "push-config" }
  | { type: "chat"; chatId: string; recentLimit?: number; since?: number }
  | { type: "project-git"; projectId: string; chatId?: string }
  | { type: "project-commands"; projectId: string }
  | { type: "terminal"; terminalId: string }
  | { type: "workflows"; chatId: string }
  | { type: "boards"; ownerKind: BoardOwnerKind; ownerId: string }
  | { type: "board"; boardId: string; pageSize?: number }
  | { type: "followed-sessions" }
  | { type: "cron-jobs" }
  | { type: "beacons" }
  | { type: "background-task-output"; chatId: string; taskId: string }
  | { type: "package-updates" }
  | { type: "webhooks" }
  | { type: "inbox" }
  | { type: "mcp-sources" }
  | { type: "runs" }
  | { type: "run-quotas" }

export type TerminalSnapshot = z.output<typeof terminalSnapshotSchema>

export type TerminalEvent =
  | { type: "terminal.output"; terminalId: string; data: string }
  | { type: "terminal.exit"; terminalId: string; exitCode: number; signal?: number }

export type SubagentCommandResult = z.output<typeof subagentCommandResultSchema>

export type SubagentDeleteResult = z.output<typeof subagentDeleteResultSchema>

export interface WorkflowsSnapshot {
  chatId: string
  runs: WorkflowRunSummary[]
}

export type BackgroundTaskOutputSnapshot = z.output<typeof backgroundTaskOutputReplySchema>["data"]

export interface FollowedSessionsSnapshot {
  chatIds: string[]
}

export type SingleImportResultRow = ImportSessionsByIdsResult["results"][number]

export type ImportSessionsByIdsResult = z.output<typeof importSessionsByIdsResultSchema>

export type ProjectDeleteResult = z.output<typeof projectDeleteResultSchema>

export interface ChatLiveEvent {
  type: "chat.live"
  chatId: string
  block: LiveBlock | null
}

export type WsEvent = TerminalEvent | ChatOpsEvent | ChatLiveEvent

export type { ClientCommand }

export type OpenExternalAction = Extract<ClientCommand, { type: "system.openExternal" }>["action"]

export type ClientEnvelope =
  | { v: 1; type: "subscribe"; id: string; topic: SubscriptionTopic }
  | { v: 1; type: "unsubscribe"; id: string }
  | { v: 1; type: "command"; id: string; command: ClientCommand }

export type ServerSnapshot =
  | { type: "sidebar"; data: SidebarData }
  | { type: "local-projects"; data: LocalProjectsSnapshot }
  | { type: "update"; data: UpdateSnapshot }
  | { type: "keybindings"; data: KeybindingsSnapshot }
  | { type: "app-settings"; data: AppSettingsSnapshot }
  | { type: "llm-provider"; data: LlmProviderSnapshot }
  | { type: "push-config"; data: PushConfigSnapshot }
  | { type: "chat"; data: ChatSnapshot | null }
  | { type: "project-git"; data: ChatDiffSnapshot | null }
  | { type: "project-commands"; data: ProjectCommandsSnapshot }
  | { type: "terminal"; data: TerminalSnapshot | null }
  | { type: "workflows"; data: WorkflowsSnapshot }
  | { type: "boards"; data: BoardsSnapshot }
  | { type: "board"; data: BoardSnapshot }
  | { type: "followed-sessions"; data: FollowedSessionsSnapshot }
  | { type: "cron-jobs"; data: import("#shared/cron/types.ts").CronJobsGlobalSnapshot }
  | { type: "beacons"; data: BeaconsSnapshot }
  | z.output<typeof backgroundTaskOutputReplySchema>
  | { type: "package-updates"; data: import("#shared/packages/types.ts").PackageUpdateSnapshot }
  | { type: "webhooks"; data: WebhooksSnapshot }
  | { type: "inbox"; data: InboxSnapshot }
  | { type: "mcp-sources"; data: McpSourcesSnapshot }
  | { type: "runs"; data: RunsSnapshot }
  | { type: "run-quotas"; data: RunQuotasSnapshot }

export interface BoardsSnapshot {
  ownerKind: BoardOwnerKind
  ownerId: string
  boards: BoardSummary[]
}

export interface BoardSnapshot {
  boardId: string
  view: BoardViewSnapshot | null
}

export type { CommandResult, NoResultClientCommand }

export type ServerEnvelope =
  | { v: 1; type: "snapshot"; id: string; snapshot: ServerSnapshot }
  | { v: 1; type: "event"; id: string; event: WsEvent }
  | { v: 1; type: "ack"; id: string; result?: CommandResult<ClientCommand> }
  | { v: 1; type: "error"; id?: string; message: string }
