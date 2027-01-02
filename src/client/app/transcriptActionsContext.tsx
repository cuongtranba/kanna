import { createContext, useContext, useMemo, type ReactNode } from "react"
import type { AskUserQuestionItem, AskUserQuestionAnswerMap, AutoContinueSchedule, QueuedChatMessage, ChatBackgroundTask } from "#shared/types.ts"
import type { CronJobSnapshot } from "#shared/cron/types.ts"
import type { ToolRequestDecision } from "#shared/permission-policy.ts"
import type { SubagentRunSummary, LoopProgressSnapshot } from "#shared/subagent-types.ts"
import type { EditorPreset } from "#shared/protocol.ts"
import type { CloudflareTunnelRecord } from "#shared/settings/cloudflare-tunnel.ts"
import type { WorkflowRunSummary, WorkflowRun } from "#shared/workflow-types.ts"
import type { GetSubagentTranscript } from "#client/components/messages/subagent-fetch-context.tsx"
import type { GetSubagentRunEntries } from "#client/components/messages/subagent-run-entries-context.tsx"
import type { KannaState } from "#client/app/useKannaState.ts"
import { DEFAULT_EDITOR_PRESET } from "#client/stores/terminalPreferencesStore.ts"
import { NO_LATEST_TOOL_IDS } from "#client/app/derived.ts"

export interface TranscriptActionsContextValue {
  onAskUserQuestionSubmit: (toolUseId: string, questions: AskUserQuestionItem[], answers: AskUserQuestionAnswerMap) => void | Promise<void>
  onExitPlanModeConfirm: (toolUseId: string, confirmed: boolean, clearContext?: boolean, message?: string) => Promise<void>
  onToolRequestAnswer: (toolRequestId: string, decision: ToolRequestDecision) => Promise<void>
  onAutoContinueAccept: (scheduleId: string, scheduledAt: number) => Promise<void>
  onAutoContinueReschedule: (scheduleId: string, scheduledAt: number) => Promise<void>
  onAutoContinueResumeNow: (scheduleId: string) => Promise<void>
  onAutoContinueCancel: (scheduleId: string) => Promise<void>
  onRetryFailedTurn: ((resultMessageId: string) => void | Promise<void>) | undefined
  onViewChanges?: () => void
  onCronRemove: ((jobId: string) => void) | undefined
  schedules: Record<string, AutoContinueSchedule>
  cronJobs: readonly CronJobSnapshot[]
  chatId: string | undefined
  onToolGroupExpandedChange: (groupId: string, next: boolean) => void
  onSubagentAskUserQuestionSubmit?: (runId: string, toolUseId: string, questions: AskUserQuestionItem[], answers: AskUserQuestionAnswerMap) => Promise<void>
  onSubagentExitPlanModeSubmit?: (runId: string, toolUseId: string, response: { confirmed: boolean; clearContext?: boolean; message?: string }) => Promise<void>
  subagentRuns: Record<string, SubagentRunSummary>
  editorPreset: EditorPreset
  editorCommandTemplate: string | undefined
  onCancelSubagentRun?: (chatId: string, runId: string) => Promise<void>
  getSubagentTranscript?: GetSubagentTranscript
  getSubagentRunEntries?: GetSubagentRunEntries
  platform: string
  tunnels?: Record<string, CloudflareTunnelRecord>
  liveTunnelId?: string | null
  onTunnelAccept?: (tunnelId: string) => void | Promise<void>
  onTunnelStop?: (tunnelId: string) => void | Promise<void>
  onTunnelRetry?: (tunnelId: string) => void | Promise<void>
  queuedMessages: QueuedChatMessage[]
  runtimeStatus: string | null
  isDraining: boolean
  commandError: string | null
  onStopDraining: () => Promise<void>
  onSteerQueuedMessage: (queuedMessageId: string) => Promise<void>
  onRemoveQueuedMessage: (queuedMessageId: string) => Promise<void>
  loopProgress?: LoopProgressSnapshot
  workflowRuns?: WorkflowRunSummary[]
  backgroundTasks?: ChatBackgroundTask[]
  getWorkflowRunDetail?: (runId: string) => Promise<WorkflowRun | null>
  localPath: string | null | undefined
  latestToolIds: KannaState["latestToolIds"]
  isProcessing: boolean
}

const NOOP = () => {}
const ASYNC_NOOP = () => Promise.resolve()

export const DEFAULT_TRANSCRIPT_ACTIONS: TranscriptActionsContextValue = {
  onAskUserQuestionSubmit: NOOP,
  onExitPlanModeConfirm: ASYNC_NOOP,
  onToolRequestAnswer: ASYNC_NOOP,
  onAutoContinueAccept: ASYNC_NOOP,
  onAutoContinueReschedule: ASYNC_NOOP,
  onAutoContinueResumeNow: ASYNC_NOOP,
  onAutoContinueCancel: ASYNC_NOOP,
  onRetryFailedTurn: undefined,
  onCronRemove: undefined,
  schedules: {},
  cronJobs: [],
  chatId: undefined,
  onToolGroupExpandedChange: NOOP,
  subagentRuns: {},
  editorPreset: DEFAULT_EDITOR_PRESET,
  editorCommandTemplate: undefined,
  platform: "darwin",
  queuedMessages: [],
  runtimeStatus: null,
  isDraining: false,
  commandError: null,
  onStopDraining: ASYNC_NOOP,
  onSteerQueuedMessage: ASYNC_NOOP,
  onRemoveQueuedMessage: ASYNC_NOOP,
  localPath: undefined,
  latestToolIds: NO_LATEST_TOOL_IDS,
  isProcessing: false,
}

export const TranscriptActionsContext = createContext<TranscriptActionsContextValue>(DEFAULT_TRANSCRIPT_ACTIONS)

export type TranscriptRowActions = Pick<
  TranscriptActionsContextValue,
  | "onAskUserQuestionSubmit"
  | "onExitPlanModeConfirm"
  | "onToolRequestAnswer"
  | "schedules"
  | "cronJobs"
  | "onAutoContinueAccept"
  | "onAutoContinueReschedule"
  | "onAutoContinueCancel"
  | "onRetryFailedTurn"
  | "onViewChanges"
  | "onCronRemove"
  | "chatId"
  | "onToolGroupExpandedChange"
>

function useRowActionsOf(value: TranscriptActionsContextValue): TranscriptRowActions {
  return useMemo(() => ({
    onAskUserQuestionSubmit: value.onAskUserQuestionSubmit,
    onExitPlanModeConfirm: value.onExitPlanModeConfirm,
    onToolRequestAnswer: value.onToolRequestAnswer,
    schedules: value.schedules,
    cronJobs: value.cronJobs,
    onAutoContinueAccept: value.onAutoContinueAccept,
    onAutoContinueReschedule: value.onAutoContinueReschedule,
    onAutoContinueCancel: value.onAutoContinueCancel,
    onRetryFailedTurn: value.onRetryFailedTurn,
    onViewChanges: value.onViewChanges,
    onCronRemove: value.onCronRemove,
    chatId: value.chatId,
    onToolGroupExpandedChange: value.onToolGroupExpandedChange,
  }), [
    value.onAskUserQuestionSubmit,
    value.onExitPlanModeConfirm,
    value.onToolRequestAnswer,
    value.schedules,
    value.cronJobs,
    value.onAutoContinueAccept,
    value.onAutoContinueReschedule,
    value.onAutoContinueCancel,
    value.onRetryFailedTurn,
    value.onViewChanges,
    value.onCronRemove,
    value.chatId,
    value.onToolGroupExpandedChange,
  ])
}

const TranscriptRowActionsContext = createContext<TranscriptRowActions>(DEFAULT_TRANSCRIPT_ACTIONS)

export function useTranscriptActions(): TranscriptActionsContextValue {
  return useContext(TranscriptActionsContext)
}

export function useTranscriptRowActions(): TranscriptRowActions {
  return useContext(TranscriptRowActionsContext)
}

export function TranscriptActionsProvider({
  value,
  children,
}: {
  value: TranscriptActionsContextValue
  children: ReactNode
}) {
  const rowActions = useRowActionsOf(value)
  return (
    <TranscriptActionsContext.Provider value={value}>
      <TranscriptRowActionsContext.Provider value={rowActions}>{children}</TranscriptRowActionsContext.Provider>
    </TranscriptActionsContext.Provider>
  )
}
