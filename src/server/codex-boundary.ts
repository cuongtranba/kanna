import type { HarnessBoundary } from "#server/harness-boundary.ts"
import type {
  CodexApprovalPolicy,
  CodexApprovalsReviewer,
  CodexSandboxMode,
  CodexSandboxPolicy,
  CommandExecutionApprovalDecision,
  CommandExecutionRequestApprovalParams,
  FileChangeApprovalDecision,
  FileChangeRequestApprovalParams,
  ToolRequestUserInputQuestion,
  CodexRequestId,
} from "#server/codex-app-server-protocol.ts"

export const CODEX_APPROVAL_ALLOW_ONCE = "Allow once"
export const CODEX_APPROVAL_ALLOW_SESSION = "Allow for this session"
export const CODEX_APPROVAL_DENY = "Deny"

export interface CodexThreadPolicy {
  approvalPolicy: CodexApprovalPolicy
  approvalsReviewer?: CodexApprovalsReviewer
  sandbox: CodexSandboxMode
}

export function codexThreadPolicy(boundary: HarnessBoundary | undefined): CodexThreadPolicy {
  if (boundary === undefined) return { approvalPolicy: "never", sandbox: "danger-full-access" }
  return { approvalPolicy: "on-request", approvalsReviewer: "user", sandbox: "workspace-write" }
}

export function codexTurnPolicy(boundary: HarnessBoundary | undefined): {
  approvalPolicy: CodexApprovalPolicy
  approvalsReviewer?: CodexApprovalsReviewer
  sandboxPolicy?: CodexSandboxPolicy
} {
  if (boundary === undefined) return { approvalPolicy: "never" }
  return {
    approvalPolicy: "on-request",
    approvalsReviewer: "user",
    sandboxPolicy: {
      type: "workspaceWrite",
      writableRoots: [...boundary.writeRoots],
      networkAccess: boundary.allowedDomains === null,
      excludeTmpdirEnvVar: false,
      excludeSlashTmp: false,
    },
  }
}

export function codexBoundaryKey(boundary: HarnessBoundary | undefined): string {
  return JSON.stringify(boundary ?? null)
}

export interface McpToolApprovalParams {
  itemId: string
  serverName: string
  message: string
}

export type CodexApprovalRequest =
  | { kind: "command_execution"; params: CommandExecutionRequestApprovalParams }
  | { kind: "file_change"; params: FileChangeRequestApprovalParams }
  | { kind: "mcp_tool_call"; params: McpToolApprovalParams }

export type CodexApprovalDecision = CommandExecutionApprovalDecision & FileChangeApprovalDecision

export type CodexApprovalAsk = (request: CodexApprovalRequest & { requestId: CodexRequestId }) => Promise<CodexApprovalDecision>

function describeApproval(request: CodexApprovalRequest): string {
  if (request.kind === "mcp_tool_call") {
    return `Codex wants to call a tool from the MCP server ${request.params.serverName}. ${request.params.message}`.trim()
  }
  const reason = request.params.reason ? ` Reason: ${request.params.reason}` : ""
  if (request.kind === "command_execution") {
    const where = request.params.cwd ? ` in ${request.params.cwd}` : ""
    return `Codex wants to run ${request.params.command ?? "a command"}${where} outside its workspace sandbox.${reason}`
  }
  const root = request.params.grantRoot ? ` under ${request.params.grantRoot}` : ""
  return `Codex wants to change files${root} outside its workspace sandbox.${reason}`
}

export function codexApprovalQuestion(request: CodexApprovalRequest): ToolRequestUserInputQuestion {
  return {
    id: request.params.itemId,
    header: "Codex approval",
    question: describeApproval(request),
    isOther: false,
    isSecret: false,
    options: [
      { label: CODEX_APPROVAL_ALLOW_ONCE, description: "Run this one action." },
      { label: CODEX_APPROVAL_ALLOW_SESSION, description: "Also allow the same kind of action for the rest of this session." },
      { label: CODEX_APPROVAL_DENY, description: "Do not run it." },
    ],
  }
}

export function codexApprovalDecision(answers: readonly string[]): CodexApprovalDecision {
  if (answers[0] === CODEX_APPROVAL_ALLOW_ONCE) return "accept"
  if (answers[0] === CODEX_APPROVAL_ALLOW_SESSION) return "acceptForSession"
  return "decline"
}

export function answersFor(response: { answers: Record<string, { answers: string[] }> }, questionId: string): string[] {
  return response.answers[questionId]?.answers ?? []
}
