import { type JsonObject, type JsonArray, type JsonValue } from "#shared/json.ts"
import { oneOf } from "#shared/vocab.ts"


export interface AskUserQuestionOption {
  label: string
  description?: string
}

export interface AskUserQuestionItem {
  id?: string
  question: string
  header?: string
  options?: AskUserQuestionOption[]
  multiSelect?: boolean
}

export type AskUserQuestionAnswerMap = Record<string, string[]>

export const TASK_STATUSES = ["pending", "in_progress", "completed"] as const
export type TaskStatus = (typeof TASK_STATUSES)[number]
export const isTaskStatus = oneOf(TASK_STATUSES)

export interface TodoItem {
  content: string
  status: TaskStatus
  activeForm: string
}


interface ToolCallBase<TKind extends string, TInput> {
  kind: "tool"
  toolKind: TKind
  toolName: string
  toolId: string
  input: TInput
  rawInput?: JsonObject
}

export interface AskUserQuestionToolCall
  extends ToolCallBase<"ask_user_question", { questions: AskUserQuestionItem[] }> { }

export interface ExitPlanModeToolCall
  extends ToolCallBase<"exit_plan_mode", { plan?: string; summary?: string }> { }

export interface TodoWriteToolCall
  extends ToolCallBase<"todo_write", { todos: TodoItem[] }> { }


export interface TaskCreateToolCall
  extends ToolCallBase<"task_create", { subject: string; description: string; activeForm?: string; metadata?: JsonObject }> { }

export interface TaskUpdateToolCall
  extends ToolCallBase<
    "task_update",
    {
      taskId: string
      subject?: string
      description?: string
      activeForm?: string
      status?: TaskStatus | "deleted"
      owner?: string
      addBlocks?: string[]
      addBlockedBy?: string[]
      metadata?: JsonObject
    }
  > { }

export interface TaskGetToolCall
  extends ToolCallBase<"task_get", { taskId: string }> { }

export interface TaskListToolCall
  extends ToolCallBase<"task_list", Record<string, never>> { }

export interface SkillToolCall
  extends ToolCallBase<"skill", { skill: string }> { }

export interface GlobToolCall
  extends ToolCallBase<"glob", { pattern: string }> { }

export interface GrepToolCall
  extends ToolCallBase<"grep", { pattern: string; outputMode?: string }> { }

export interface BashToolCall
  extends ToolCallBase<"bash", { command: string; description?: string; timeoutMs?: number; runInBackground?: boolean }> { }

export interface WebSearchToolCall
  extends ToolCallBase<"web_search", { query: string }> { }

export interface ReadFileToolCall
  extends ToolCallBase<"read_file", { filePath: string }> { }

export interface WriteFileToolCall
  extends ToolCallBase<"write_file", { filePath: string; content: string }> { }

export interface EditFileToolCall
  extends ToolCallBase<"edit_file", { filePath: string; oldString: string; newString: string }> { }

export interface DeleteFileToolCall
  extends ToolCallBase<"delete_file", { filePath: string; content: string }> { }

export interface SubagentTaskToolCall
  extends ToolCallBase<"subagent_task", { subagentType?: string; model?: string }> { }

export interface McpGenericToolCall
  extends ToolCallBase<"mcp_generic", { server: string; tool: string; payload: JsonObject }> { }

export interface OfferDownloadToolCall
  extends ToolCallBase<"offer_download", { path: string; label?: string }> { }

export interface OfferDownloadToolResult {
  contentUrl: string
  relativePath: string
  fileName: string
  displayName: string
  size: number
  mimeType?: string
}

export interface PreviewFileToolCall
  extends ToolCallBase<"preview_file", { path: string; label?: string }> { }

export interface PreviewFileToolResult {
  contentUrl: string
  relativePath: string
  fileName: string
  displayName: string
  size: number
  mimeType: string
}

export type ImageGenerationStatus = "in_progress" | "completed" | "failed"

export interface ImageGenerationToolCall
  extends ToolCallBase<"image_generation", { revisedPrompt: string | null; status: ImageGenerationStatus }> { }

export interface ImageGenerationToolResult {
  contentUrl: string
  relativePath: string
  fileName: string
}

export interface ImageViewToolCall
  extends ToolCallBase<"image_view", { path: string; contentUrl: string; mimeType: string }> { }

export type BeaconToolOp =
  | "list"
  | "read"
  | "stat"
  | "glob"
  | "grep"
  | "fetch"
  | "exec"
  | "script"
  | "upload"
  | "download"

export interface BeaconToolCall
  extends ToolCallBase<"beacon", { op: BeaconToolOp; beaconId: string; summary: string }> { }

export interface UnknownToolCall
  extends ToolCallBase<"unknown_tool", { payload: JsonObject }> { }

export interface WorkflowToolCall
  extends ToolCallBase<"workflow", { name?: string; description?: string; scriptPath?: string }> { }

export type NormalizedToolCall =
  | AskUserQuestionToolCall
  | ExitPlanModeToolCall
  | TodoWriteToolCall
  | TaskCreateToolCall
  | TaskUpdateToolCall
  | TaskGetToolCall
  | TaskListToolCall
  | SkillToolCall
  | GlobToolCall
  | GrepToolCall
  | BashToolCall
  | WebSearchToolCall
  | ReadFileToolCall
  | WriteFileToolCall
  | EditFileToolCall
  | DeleteFileToolCall
  | SubagentTaskToolCall
  | McpGenericToolCall
  | BeaconToolCall
  | OfferDownloadToolCall
  | PreviewFileToolCall
  | ImageGenerationToolCall
  | ImageViewToolCall
  | WorkflowToolCall
  | UnknownToolCall


export interface HydratedToolCallBase<TKind extends string, TInput, TResult> {
  id: string
  messageId?: string
  hidden?: boolean
  kind: "tool"
  toolKind: TKind
  toolName: string
  toolId: string
  input: TInput
  result?: TResult
  rawResult?: string | JsonObject | JsonArray | null
  isError?: boolean
  persisted?: {
    filePath: string
    originalSize: number
    isJson: boolean
    truncated: true
  }
  timestamp: string
}

export interface AskUserQuestionToolResult {
  answers: AskUserQuestionAnswerMap
  discarded?: boolean
}

export interface ExitPlanModeToolResult {
  confirmed?: boolean
  clearContext?: boolean
  message?: string
  discarded?: boolean
}

export type HydratedAskUserQuestionToolCall =
  HydratedToolCallBase<"ask_user_question", AskUserQuestionToolCall["input"], AskUserQuestionToolResult>

export type HydratedExitPlanModeToolCall =
  HydratedToolCallBase<"exit_plan_mode", ExitPlanModeToolCall["input"], ExitPlanModeToolResult>

export type HydratedTodoWriteToolCall =
  HydratedToolCallBase<"todo_write", TodoWriteToolCall["input"], JsonValue>

export interface TaskCreateToolResult {
  task: { id: string; subject: string }
}

export interface TaskUpdateToolResult {
  success: boolean
  taskId: string
}

export interface TaskListToolResult {
  tasks: Array<{ id: string; subject: string; status: TaskStatus }>
}

export type HydratedTaskCreateToolCall =
  HydratedToolCallBase<"task_create", TaskCreateToolCall["input"], TaskCreateToolResult>

export type HydratedTaskUpdateToolCall =
  HydratedToolCallBase<"task_update", TaskUpdateToolCall["input"], TaskUpdateToolResult>

export type HydratedTaskGetToolCall =
  HydratedToolCallBase<"task_get", TaskGetToolCall["input"], JsonValue>

export type HydratedTaskListToolCall =
  HydratedToolCallBase<"task_list", TaskListToolCall["input"], TaskListToolResult>

export type HydratedSkillToolCall =
  HydratedToolCallBase<"skill", SkillToolCall["input"], JsonValue>

export type HydratedGlobToolCall =
  HydratedToolCallBase<"glob", GlobToolCall["input"], JsonValue>

export type HydratedGrepToolCall =
  HydratedToolCallBase<"grep", GrepToolCall["input"], JsonValue>

export type HydratedBashToolCall =
  HydratedToolCallBase<"bash", BashToolCall["input"], JsonValue>

export type HydratedWebSearchToolCall =
  HydratedToolCallBase<"web_search", WebSearchToolCall["input"], JsonValue>

export interface ReadFileTextBlock {
  type: "text"
  text: string
}

export interface ReadFileImageBlock {
  type: "image"
  data: string
  mimeType?: string
}

export interface ReadFileToolResult {
  content: string
  blocks?: Array<ReadFileTextBlock | ReadFileImageBlock>
}

export type HydratedReadFileToolCall =
  HydratedToolCallBase<"read_file", ReadFileToolCall["input"], ReadFileToolResult | string>

export type HydratedWriteFileToolCall =
  HydratedToolCallBase<"write_file", WriteFileToolCall["input"], JsonValue>

export type HydratedEditFileToolCall =
  HydratedToolCallBase<"edit_file", EditFileToolCall["input"], JsonValue>

export type HydratedDeleteFileToolCall =
  HydratedToolCallBase<"delete_file", DeleteFileToolCall["input"], JsonValue>

export interface SubagentToolStats {
  readCount?: number
  searchCount?: number
  bashCount?: number
  editFileCount?: number
  linesAdded?: number
  linesRemoved?: number
  otherToolCount?: number
}

export interface SubagentTaskResult {
  agentId?: string
  agentType?: string
  status?: string
  totalTokens?: number
  totalDurationMs?: number
  totalToolUseCount?: number
  toolStats?: SubagentToolStats
  resolvedModel?: string
  content?: string
}

export type HydratedSubagentTaskToolCall =
  HydratedToolCallBase<"subagent_task", SubagentTaskToolCall["input"], SubagentTaskResult>

export type HydratedMcpGenericToolCall =
  HydratedToolCallBase<"mcp_generic", McpGenericToolCall["input"], JsonValue>

export type HydratedBeaconToolCall =
  HydratedToolCallBase<"beacon", BeaconToolCall["input"], JsonValue>

export type HydratedOfferDownloadToolCall =
  HydratedToolCallBase<"offer_download", OfferDownloadToolCall["input"], OfferDownloadToolResult>

export type HydratedPreviewFileToolCall =
  HydratedToolCallBase<"preview_file", PreviewFileToolCall["input"], PreviewFileToolResult>

export type HydratedImageGenerationToolCall =
  HydratedToolCallBase<"image_generation", ImageGenerationToolCall["input"], ImageGenerationToolResult>

export type HydratedImageViewToolCall =
  HydratedToolCallBase<"image_view", ImageViewToolCall["input"], string>

export interface WorkflowToolResult {
  taskId?: string
  text: string
}

export type HydratedWorkflowToolCall =
  HydratedToolCallBase<"workflow", WorkflowToolCall["input"], WorkflowToolResult>

export type HydratedUnknownToolCall =
  HydratedToolCallBase<"unknown_tool", UnknownToolCall["input"], JsonValue>

export type HydratedToolCall =
  | HydratedAskUserQuestionToolCall
  | HydratedExitPlanModeToolCall
  | HydratedTodoWriteToolCall
  | HydratedTaskCreateToolCall
  | HydratedTaskUpdateToolCall
  | HydratedTaskGetToolCall
  | HydratedTaskListToolCall
  | HydratedSkillToolCall
  | HydratedGlobToolCall
  | HydratedGrepToolCall
  | HydratedBashToolCall
  | HydratedWebSearchToolCall
  | HydratedReadFileToolCall
  | HydratedWriteFileToolCall
  | HydratedEditFileToolCall
  | HydratedDeleteFileToolCall
  | HydratedSubagentTaskToolCall
  | HydratedMcpGenericToolCall
  | HydratedBeaconToolCall
  | HydratedOfferDownloadToolCall
  | HydratedPreviewFileToolCall
  | HydratedImageGenerationToolCall
  | HydratedImageViewToolCall
  | HydratedWorkflowToolCall
  | HydratedUnknownToolCall
