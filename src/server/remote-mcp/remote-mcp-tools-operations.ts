import { z } from "zod"
import { toJsonValue } from "#server/json-boundary.ts"
import { fail } from "#server/kanna-mcp-tool.ts"
import { progressReporter } from "#server/remote-mcp/remote-mcp-follow.ts"
import { DEFAULT_WAIT_SECONDS, MS_PER_SECOND, resolveWaitLimit } from "#server/remote-mcp/remote-mcp-follow-view.ts"
import { isTerminalOperation, readOperation, waitForOperation, type OperationView } from "#server/remote-mcp/remote-mcp-operations.ts"
import { TIMEOUT_SECONDS_FIELD } from "#server/remote-mcp/remote-mcp-tool-fields.ts"
import { mcpOnlyTool, topicTool, type RemoteTool } from "#server/remote-mcp/remote-mcp-tool-spec.ts"
import { jsonResult, runCommand } from "#server/remote-mcp/remote-mcp-views.ts"

const OPERATION_ID_FIELD = z.string().min(1).describe("The operationId returned by send_message or enqueue_message")

const UNKNOWN_OPERATION = "was not found. Check the operationId, or it was cancelled while still queued and left no record."

function unknownOperation(operationId: string): string {
  return `Operation ${operationId} ${UNKNOWN_OPERATION}`
}

function nextStep(view: OperationView): string {
  if (isTerminalOperation(view.status)) {
    return `The operation ${view.status}. Read get_chat with chatId "${view.chatId}" for the reply and details. Do NOT send the request again unless the user wants a retry.`
  }
  if (view.status === "input_required") {
    return "The operation is waiting for input. Call list_pending_tool_requests, answer with answer_tool_request (kind tool_request) or respond_tool (kind interactive_tool), then call wait_for_operation again."
  }
  return "The operation is not finished. Do NOT send the request again. Call wait_for_operation with this operationId to follow it, or cancel_operation to stop only this operation."
}

export const operationTools: readonly RemoteTool[] = [
  topicTool({
    name: "get_operation",
    title: "Read one operation",
    description:
      "Read the state of one piece of work started by send_message or enqueue_message, identified by the operationId those tools return. "
      + "status is queued, working, input_required, completed, failed or cancelled; failed and cancelled carry a reason, completed and failed may carry resultText, and input_required lists pendingToolRequests. "
      + "Never resend send_message to find out: call this, and prefer wait_for_operation over polling get_chat.",
    annotations: { readOnlyHint: true },
    topic: "chat",
    input: z.object({ operationId: OPERATION_ID_FIELD }),
    handle: ({ operationId }, { host }) => {
      const view = readOperation(host, operationId)
      return view === null ? fail(unknownOperation(operationId)) : jsonResult({ ...view, next: nextStep(view) })
    },
  }),
  mcpOnlyTool({
    name: "wait_for_operation",
    title: "Wait for one operation",
    description:
      "Follow one piece of work without sending anything. Waits until the operation's status changes, it finishes (completed, failed or cancelled) or it needs input (input_required), or until timeoutSeconds passes, and returns the operation with timedOut and a `next` instruction. "
      + "A timeout is normal, not a failure: call it again with the same operationId. Never resend send_message, and prefer this over polling get_chat. "
      + `Default wait is ${DEFAULT_WAIT_SECONDS} seconds.`,
    annotations: { readOnlyHint: true },
    reason: "A long poll that wakes on the remote MCP event feed and streams MCP progress notifications; the web UI follows a chat through its WebSocket subscription instead.",
    input: z.object({ operationId: OPERATION_ID_FIELD, timeoutSeconds: TIMEOUT_SECONDS_FIELD }),
    handle: async ({ operationId, timeoutSeconds }, { host, ctx }) => {
      const onProgress = progressReporter(ctx)
      const limit = resolveWaitLimit(timeoutSeconds, { era: host.era, streaming: onProgress !== undefined })
      const waited = await waitForOperation(host, {
        operationId,
        timeoutMs: limit.seconds * MS_PER_SECOND,
        signal: ctx.mcpReq.signal,
        onProgress,
      })
      if (waited === null) return fail(unknownOperation(operationId))
      return jsonResult({
        ...waited.view,
        timedOut: waited.timedOut,
        ...(limit.clamp ? { timeoutClamp: toJsonValue(limit.clamp) } : {}),
        next: nextStep(waited.view),
      })
    },
  }),
  mcpOnlyTool({
    name: "cancel_operation",
    title: "Cancel one operation",
    description:
      "Cancel exactly one piece of work, identified by the operationId send_message or enqueue_message returned. A queued operation is removed from the queue without touching the running turn; "
      + "a running operation stops its turn; a finished operation is left as it is. Unlike cancel_chat it never stops a different operation's turn. Returns the resulting operation.",
    reason: "Maps one operationId to the queued-message removal or the turn cancel that owns it; the web UI cancels a chat or removes a queued message directly.",
    input: z.object({ operationId: OPERATION_ID_FIELD }),
    handle: async ({ operationId }, { host }) => {
      const view = readOperation(host, operationId)
      if (view === null) return fail(unknownOperation(operationId))
      if (isTerminalOperation(view.status)) return jsonResult({ ...view, next: nextStep(view) })
      const outcome = view.queuedMessageId === undefined
        ? await runCommand(host, { type: "chat.cancel", chatId: view.chatId })
        : await runCommand(host, { type: "message.dequeue", chatId: view.chatId, queuedMessageId: view.queuedMessageId })
      if (!outcome.ok) return fail(outcome.message)
      host.eventDelivery.recheckChat(view.chatId)
      const after = readOperation(host, operationId)
      const result: OperationView = after ?? { ...view, status: "cancelled", updatedAt: Date.now() }
      return jsonResult({ ...result, next: nextStep(result) })
    },
  }),
]
