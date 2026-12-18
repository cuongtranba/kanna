import { isJsonObject, type JsonObject } from "#shared/json.ts"
import { log } from "#shared/log.ts"
import type {
  ApprovalServerRequest,
  CommandExecutionRequestApprovalResponse,
  FileChangeRequestApprovalResponse,
  JsonRpcRequest,
  McpServerElicitationRequest,
  McpServerElicitationRequestResponse,
  PermissionsRequestApprovalResponse,
} from "#server/codex-app-server-protocol.ts"
import type { CodexApprovalAsk, CodexApprovalDecision } from "#server/codex-boundary.ts"
import type { OutgoingCodexMessage } from "#server/codex-app-server-decode.ts"

const JSON_RPC_METHOD_NOT_FOUND = -32601

function elicitationReply(decision: CodexApprovalDecision): McpServerElicitationRequestResponse {
  if (decision === "acceptForSession") return { action: "accept", content: null, _meta: { persist: "session" } }
  return { action: decision, content: null, _meta: null }
}

function isMcpToolApproval(request: McpServerElicitationRequest): boolean {
  const meta = request.params._meta
  return meta !== undefined && isJsonObject(meta) && meta.codex_approval_kind === "mcp_tool_call"
}

async function answerElicitation(request: McpServerElicitationRequest, ask: CodexApprovalAsk): Promise<McpServerElicitationRequestResponse> {
  if (!isMcpToolApproval(request)) return elicitationReply("decline")
  const { threadId, turnId, serverName, message } = request.params
  return elicitationReply(await ask({
    requestId: request.id,
    kind: "mcp_tool_call",
    params: { itemId: `mcp-approval-${turnId ?? threadId}-${request.id}`, serverName, message: message ?? "" },
  }))
}

export async function answerApprovalRequest(request: ApprovalServerRequest, ask: CodexApprovalAsk): Promise<JsonObject> {
  switch (request.method) {
    case "item/commandExecution/requestApproval":
      return { decision: await ask({ requestId: request.id, kind: "command_execution", params: request.params }) } satisfies CommandExecutionRequestApprovalResponse
    case "item/fileChange/requestApproval":
      return { decision: await ask({ requestId: request.id, kind: "file_change", params: request.params }) } satisfies FileChangeRequestApprovalResponse
    case "mcpServer/elicitation/request":
      return await answerElicitation(request, ask)
    case "item/permissions/requestApproval":
      return { permissions: {}, scope: "turn" } satisfies PermissionsRequestApprovalResponse
  }
}

export function refuseUnknownServerRequest(request: JsonRpcRequest): OutgoingCodexMessage {
  log.warn("[kanna/codex] refused a server request Kanna does not handle:", request.method)
  return { id: request.id, error: { code: JSON_RPC_METHOD_NOT_FOUND, message: `Method not found: ${request.method}` } }
}
