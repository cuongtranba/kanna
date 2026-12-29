
import type { CodexReasoningEffort, ServiceTier } from "#shared/types.ts"
import type { CodexErrorInfo } from "#shared/codex-error-classification.ts"
import { isJsonObject, type JsonObject, type JsonValue } from "#shared/json.ts"

export type CodexRequestId = string | number

export interface JsonRpcResponse<TResult = JsonValue> {
  id: CodexRequestId
  result?: TResult
  error?: {
    code?: number
    message?: string
  }
}

export interface InitializeParams {
  clientInfo: {
    name: string
    title: string
    version: string
  }
  capabilities: {
    experimentalApi: boolean
  }
}

export interface ModelListParams {
  cursor?: string | null
  includeHidden: boolean
}

export type CodexApprovalPolicy = "never" | "on-request" | "on-failure" | "untrusted"

export type CodexSandboxMode = "read-only" | "workspace-write" | "danger-full-access"

export type CodexApprovalsReviewer = "user" | "auto_review"

export type CodexSandboxPolicy = {
  type: "workspaceWrite"
  writableRoots: string[]
  networkAccess: boolean
  excludeTmpdirEnvVar: boolean
  excludeSlashTmp: boolean
}

export interface ThreadPolicyParams {
  model?: string | null
  cwd?: string | null
  serviceTier?: ServiceTier | null
  approvalPolicy?: CodexApprovalPolicy | null
  approvalsReviewer?: CodexApprovalsReviewer | null
  sandbox?: CodexSandboxMode | null
  persistExtendedHistory: boolean
  config?: JsonObject | null
  developerInstructions?: string | null
}

export interface DynamicToolSpec {
  type: "function"
  name: string
  description: string
  inputSchema: JsonObject
  deferLoading?: boolean
}

export interface ThreadStartParams extends ThreadPolicyParams {
  experimentalRawEvents: boolean
  dynamicTools?: readonly DynamicToolSpec[]
}

export interface ThreadResumeParams extends ThreadPolicyParams {
  threadId: string
}

export interface ThreadForkParams extends ThreadPolicyParams {
  threadId: string
  ephemeral?: boolean
}

export interface TextUserInput {
  type: "text"
  text: string
  text_elements: []
}

export type CodexUserInput = TextUserInput

export type ReasoningEffort = CodexReasoningEffort

export interface TurnStartParams {
  threadId: string
  input: CodexUserInput[]
  approvalPolicy?: CodexApprovalPolicy | null
  approvalsReviewer?: CodexApprovalsReviewer | null
  sandboxPolicy?: CodexSandboxPolicy | null
  model?: string | null
  effort?: ReasoningEffort | null
  serviceTier?: ServiceTier | null
  outputSchema?: JsonObject | null
}

export interface TurnInterruptParams {
  threadId: string
  turnId: string
}

export interface TurnSteerParams {
  threadId: string
  expectedTurnId: string
  input: CodexUserInput[]
  clientUserMessageId?: string
}

export interface ThreadSummary {
  id: string
}

export interface TurnError {
  message?: string
  codexErrorInfo?: CodexErrorInfo | null
  additionalDetails?: string | null
}

export interface TurnSummary {
  id: string
  status: "inProgress" | "completed" | "failed" | "interrupted"
  error: TurnError | null
}

export interface ThreadStartedNotification {
  thread: ThreadSummary
}

export interface TurnStartedNotification {
  threadId: string
  turn: TurnSummary
}

export interface TurnCompletedNotification {
  threadId: string
  turn: TurnSummary
}

export interface TurnPlanStep {
  step: string
  status: "pending" | "inProgress" | "completed"
}

export interface TurnPlanUpdatedNotification {
  threadId: string
  turnId: string
  explanation: string | null
  plan: TurnPlanStep[]
}

export interface PlanDeltaNotification {
  threadId: string
  turnId: string
  itemId: string
  delta: string
}

export interface AgentMessageDeltaNotification {
  threadId: string
  turnId: string
  itemId: string
  delta: string
}

export interface CommandExecutionOutputDeltaNotification {
  threadId: string
  turnId: string
  itemId: string
  delta: string
}

export interface ReasoningSummaryTextDeltaNotification {
  threadId: string
  turnId: string
  itemId: string
  delta: string
  summaryIndex: number
}

export interface McpToolCallProgressNotification {
  threadId: string
  turnId: string
  itemId: string
  message: string
}

export interface ContextCompactedNotification {
  threadId: string
  turnId: string
}

export interface TokenUsageCounter {
  input_tokens?: number
  inputTokens?: number
  cached_input_tokens?: number
  cachedInputTokens?: number
  output_tokens?: number
  outputTokens?: number
  reasoning_output_tokens?: number
  reasoningOutputTokens?: number
  total_tokens?: number
  totalTokens?: number
}

export interface ThreadTokenUsageUpdatedNotification {
  threadId: string
  turnId: string
  tokenUsage: {
    total_token_usage?: TokenUsageCounter
    total?: TokenUsageCounter
    last_token_usage?: TokenUsageCounter
    last?: TokenUsageCounter
    model_context_window?: number
    modelContextWindow?: number
  }
}

export interface ToolRequestUserInputOption {
  label: string
  description?: string | null
}

export interface ToolRequestUserInputQuestion {
  id: string
  header: string
  question: string
  isOther: boolean
  isSecret: boolean
  options: ToolRequestUserInputOption[] | null
}

export interface ToolRequestUserInputParams {
  threadId: string
  turnId: string
  itemId: string
  questions: ToolRequestUserInputQuestion[]
}

export type ToolRequestUserInputResponse = {
  answers: Record<string, { answers: string[] }>
}

export interface CommandExecutionRequestApprovalParams {
  threadId: string
  turnId: string
  itemId: string
  approvalId?: string | null
  reason?: string | null
  command?: string | null
  cwd?: string | null
}

export interface FileChangeRequestApprovalParams {
  threadId: string
  turnId: string
  itemId: string
  reason?: string | null
  grantRoot?: string | null
}

export type CommandExecutionApprovalDecision =
  | "accept"
  | "acceptForSession"
  | "decline"
  | "cancel"

export type FileChangeApprovalDecision =
  | "accept"
  | "acceptForSession"
  | "decline"
  | "cancel"

export interface CommandExecutionRequestApprovalResponse {
  decision: CommandExecutionApprovalDecision
}

export interface FileChangeRequestApprovalResponse {
  decision: FileChangeApprovalDecision
}

export interface ToolRequestUserInputRequest {
  id: CodexRequestId
  method: "item/tool/requestUserInput"
  params: ToolRequestUserInputParams
}

export interface DynamicToolCallParams {
  threadId: string
  turnId: string
  callId: string
  tool: string
  arguments: JsonValue
}

export interface DynamicToolCallOutputContentItem {
  type: "inputText" | "inputImage"
  text?: string
  imageUrl?: string
}

export interface DynamicToolCallResponse {
  contentItems: DynamicToolCallOutputContentItem[]
  success: boolean
}

export interface DynamicToolCallRequest {
  id: CodexRequestId
  method: "item/tool/call"
  params: DynamicToolCallParams
}

export interface CommandExecutionRequestApprovalRequest {
  id: CodexRequestId
  method: "item/commandExecution/requestApproval"
  params: CommandExecutionRequestApprovalParams
}

export interface FileChangeRequestApprovalRequest {
  id: CodexRequestId
  method: "item/fileChange/requestApproval"
  params: FileChangeRequestApprovalParams
}

export interface McpServerElicitationRequestParams {
  threadId: string
  turnId?: string | null
  serverName: string
  mode?: string
  message?: string
  _meta?: JsonValue
}

export type McpServerElicitationAction = "accept" | "decline" | "cancel"

export type McpServerElicitationRequestResponse = {
  action: McpServerElicitationAction
  content: JsonValue
  _meta: JsonValue
}

export interface McpServerElicitationRequest {
  id: CodexRequestId
  method: "mcpServer/elicitation/request"
  params: McpServerElicitationRequestParams
}

export interface PermissionsRequestApprovalParams {
  threadId: string
  turnId: string
  itemId: string
  reason?: string | null
}

export type PermissionsRequestApprovalResponse = {
  permissions: JsonObject
  scope: "turn" | "session"
}

export interface PermissionsRequestApprovalRequest {
  id: CodexRequestId
  method: "item/permissions/requestApproval"
  params: PermissionsRequestApprovalParams
}

export type ApprovalServerRequest =
  | CommandExecutionRequestApprovalRequest
  | FileChangeRequestApprovalRequest
  | McpServerElicitationRequest
  | PermissionsRequestApprovalRequest

export type ServerRequest =
  | ToolRequestUserInputRequest
  | DynamicToolCallRequest
  | ApprovalServerRequest

export interface JsonRpcRequest {
  id: CodexRequestId
  method: string
}

export interface UserMessageItem {
  type: "userMessage"
  id: string
  content: Array<{
    type: "text"
    text: string
    text_elements: []
  }>
}

export interface ReasoningItem {
  type: "reasoning"
  id: string
  summary: string[]
  content: string[]
}

export interface AgentMessageItem {
  type: "agentMessage"
  id: string
  text: string
  phase?: string
}

export interface PlanItem {
  type: "plan"
  id: string
  text: string
}

export interface CommandExecutionItem {
  type: "commandExecution"
  id: string
  command: string
  cwd?: string
  processId?: string
  status: "inProgress" | "completed" | "failed" | "declined"
  aggregatedOutput?: string | null
  exitCode?: number | null
  durationMs?: number | null
}

export interface McpToolCallItem {
  type: "mcpToolCall"
  id: string
  server: string
  tool: string
  arguments?: JsonObject | null
  result?: {
    content?: JsonValue[]
    structuredContent?: JsonValue
  } | null
  error?: {
    message?: string
  } | null
  status: "inProgress" | "completed" | "failed"
}

export interface DynamicToolCallItem {
  type: "dynamicToolCall"
  id: string
  tool: string
  arguments?: JsonValue
  status: "inProgress" | "completed" | "failed"
  contentItems?: DynamicToolCallOutputContentItem[] | null
  success?: boolean | null
  durationMs?: number | null
}

export interface CollabAgentToolCallItem {
  type: "collabAgentToolCall"
  id: string
  tool: "spawnAgent" | "sendInput" | "resumeAgent" | "wait" | "closeAgent"
  status: "inProgress" | "completed" | "failed"
  senderThreadId: string
  receiverThreadIds: string[]
  prompt?: string | null
  agentsStates?: Record<string, { status: string; message: string | null }> | null
}

export interface WebSearchItem {
  type: "webSearch"
  id: string
  query: string
  action?: {
    type?: string
    query?: string
    queries?: string[]
  } | null
}

export interface FileChangeItem {
  type: "fileChange"
  id: string
  changes: Array<{
    path: string
    kind:
      | "add"
      | "delete"
      | "update"
      | {
          type: "add" | "delete" | "update"
          move_path?: string | null
        }
    diff?: string | null
  }>
  status: "inProgress" | "completed" | "failed" | "declined"
}

export interface ErrorItem {
  type: "error"
  id: string
  message: string
}

export interface ImageGenerationItem {
  type: "imageGeneration"
  id: string
  status: string
  revisedPrompt?: string | null
  result: string
  savedPath?: string | null
}

export interface ImageViewItem {
  type: "imageView"
  id: string
  path: string
}

export type ThreadItem =
  | UserMessageItem
  | ReasoningItem
  | AgentMessageItem
  | PlanItem
  | CommandExecutionItem
  | McpToolCallItem
  | DynamicToolCallItem
  | CollabAgentToolCallItem
  | WebSearchItem
  | FileChangeItem
  | ErrorItem
  | ImageGenerationItem
  | ImageViewItem

export interface ItemStartedNotification {
  item: ThreadItem
  threadId: string
  turnId: string
}

export interface ItemCompletedNotification {
  item: ThreadItem
  threadId: string
  turnId: string
}

export interface ErrorNotification {
  error: TurnError & { message: string }
  willRetry?: boolean
  threadId?: string
  turnId?: string
}

export interface RateLimitWindow {
  usedPercent: number
  resetsAt?: number | null
  windowDurationMins?: number | null
}

export interface RateLimitSnapshot {
  primary?: RateLimitWindow | null
  secondary?: RateLimitWindow | null
  rateLimitReachedType?: string | null
}

export interface AccountRateLimitsUpdatedNotification {
  rateLimits: RateLimitSnapshot
}

export type ServerNotification =
  | { method: "thread/started"; params: ThreadStartedNotification }
  | { method: "thread/tokenUsage/updated"; params: ThreadTokenUsageUpdatedNotification }
  | { method: "turn/started"; params: TurnStartedNotification }
  | { method: "turn/completed"; params: TurnCompletedNotification }
  | { method: "turn/plan/updated"; params: TurnPlanUpdatedNotification }
  | { method: "item/started"; params: ItemStartedNotification }
  | { method: "item/completed"; params: ItemCompletedNotification }
  | { method: "item/plan/delta"; params: PlanDeltaNotification }
  | { method: "item/agentMessage/delta"; params: AgentMessageDeltaNotification }
  | { method: "item/commandExecution/outputDelta"; params: CommandExecutionOutputDeltaNotification }
  | { method: "item/mcpToolCall/progress"; params: McpToolCallProgressNotification }
  | { method: "item/reasoning/summaryTextDelta"; params: ReasoningSummaryTextDeltaNotification }
  | { method: "thread/compacted"; params: ContextCompactedNotification }
  | { method: "error"; params: ErrorNotification }
  | { method: "account/rateLimits/updated"; params: AccountRateLimitsUpdatedNotification }

export function isJsonRpcResponse(value: JsonValue): value is JsonValue & JsonRpcResponse {
  if (!isJsonObject(value)) return false
  return "id" in value
    && ("result" in value || "error" in value)
    && !("method" in value)
}

export function isServerRequest(value: JsonValue): value is JsonValue & ServerRequest {
  if (!isJsonObject(value)) return false
  if (typeof value.method !== "string" || !("id" in value)) return false
  return value.method === "item/tool/requestUserInput"
    || value.method === "item/tool/call"
    || value.method === "item/commandExecution/requestApproval"
    || value.method === "item/fileChange/requestApproval"
    || value.method === "mcpServer/elicitation/request"
    || value.method === "item/permissions/requestApproval"
}

export function isJsonRpcRequest(value: JsonValue): value is JsonValue & JsonRpcRequest {
  if (!isJsonObject(value)) return false
  return typeof value.method === "string" && (typeof value.id === "string" || typeof value.id === "number")
}

export function isServerNotification(value: JsonValue): value is JsonValue & ServerNotification {
  if (!isJsonObject(value)) return false
  if (typeof value.method !== "string" || "id" in value) return false
  return value.method === "thread/started"
    || value.method === "thread/tokenUsage/updated"
    || value.method === "turn/started"
    || value.method === "turn/completed"
    || value.method === "turn/plan/updated"
    || value.method === "item/started"
    || value.method === "item/completed"
    || value.method === "item/plan/delta"
    || value.method === "item/agentMessage/delta"
    || value.method === "item/commandExecution/outputDelta"
    || value.method === "item/mcpToolCall/progress"
    || value.method === "item/reasoning/summaryTextDelta"
    || value.method === "thread/compacted"
    || value.method === "error"
    || value.method === "account/rateLimits/updated"
}
