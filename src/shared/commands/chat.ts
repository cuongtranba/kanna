import { z } from "zod"
import { defineCommand, defineCommands, noResult, REMOTE_ALLOWED, remoteExcluded } from "#shared/commands/define.ts"
import { chatIdParams, chatIdShape, projectIdShape } from "#shared/commands/fragments.ts"
import { commandOriginSchema } from "#shared/command-origin.schema.ts"
import { agentProviderSchema } from "#shared/core-types.schema.ts"
import { peerInboundModeSchema } from "#shared/peer-messaging/inbound.schema.ts"
import { jsonObjectSchema, jsonValueSchema } from "#shared/genui/json-schema.ts"
import { cronJobPatchSchema } from "#shared/cron/types.schema.ts"
import { chatPermissionPolicyOverrideSchema, toolRequestDecisionSchema } from "#shared/permission-policy.schema.ts"
import { modelOptionsSchema } from "#shared/provider-model-types.schema.ts"
import { chatAttachmentSchema } from "#shared/types.schema.ts"
import { datasetQueryOutcomeSchema } from "#shared/genui/protocol.ts"
import { transcriptEntriesSchema, chatHistoryPageSchema } from "#shared/transcript-types.schema.ts"
import { SUBAGENT_ENTRIES_PAGE_DEFAULT_LIMIT, SUBAGENT_ENTRIES_PAGE_MAX_LIMIT } from "#shared/subagent-types.ts"
import { workflowRunSchema } from "#shared/workflow-types.schema.ts"
import { backgroundTaskOutputReplySchema, chatIdResultSchema, chatSendResultSchema, queuedMessageResultSchema } from "#shared/commands/results/chat.ts"
import { okResultSchema } from "#shared/commands/results/common.ts"

const projectBindingSchema = z.object({
  projectId: z.string(),
  worktreePath: z.string(),
  role: z.enum(["primary", "additional"]),
})

const messageDeliveryShape = {
  content: z.string().describe("The prompt text"),
  attachments: z.array(chatAttachmentSchema).optional().describe("Uploaded files to attach to the message"),
  provider: agentProviderSchema.optional().describe("Agent provider for a new chat"),
  model: z.string().optional().describe("Model id"),
  modelOptions: modelOptionsSchema.optional().describe("Per-provider model options such as reasoning effort or context window"),
  planMode: z.boolean().optional().describe("Run in plan mode"),
  autoResumeOnRateLimit: z.boolean().optional().describe("Resume the turn automatically when a rate limit clears"),
  origin: commandOriginSchema.optional(),
}

const chatAndQueuedMessageParams = z.object({ ...chatIdShape, queuedMessageId: z.string() })
const chatAndSchedule = { ...chatIdShape, scheduleId: z.string() }
const chatAndTunnelParams = z.object({ ...chatIdShape, tunnelId: z.string() })
const chatAndJobParams = z.object({ ...chatIdShape, jobId: z.string().describe("Id of the cron job") })

export const chatCommands = defineCommands(
  defineCommand("chat.create", {
    result: chatIdResultSchema,
    params: z.object({
      ...projectIdShape,
      stackBindings: z.array(projectBindingSchema).optional().describe("The chat's checkouts: one primary project worktree and any additional projects it can also edit"),
    }),
    summary: "Create an empty chat in a project.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("chat.fork", {
    result: chatIdResultSchema,
    params: chatIdParams,
    summary: "Fork a chat into a new one.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("chat.rename", {
    result: noResult,
    params: z.object({ ...chatIdShape, title: z.string().describe("New title") }),
    summary: "Rename a chat.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("chat.archive", {
    result: noResult,
    params: chatIdParams,
    summary: "Archive a chat.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("chat.setPin", {
    result: noResult,
    params: z.object({ ...chatIdShape, pinned: z.boolean() }),
    summary: "Pin a chat to the top of its project, or unpin it.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("chat.unarchive", {
    result: noResult,
    params: chatIdParams,
    summary: "Restore an archived chat.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("chat.delete", {
    result: noResult,
    params: chatIdParams,
    summary: "Permanently delete a chat and its transcript.",
    risk: "destructive",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("chat.setDraftProtection", {
    result: noResult,
    params: z.object({ chatIds: z.array(z.string()) }),
    summary: "Mark chats whose unsent draft the browser protects.",
    risk: "write",
    remote: remoteExcluded(
      "Draft protection is state of one browser socket (the drafts that tab holds unsent); a remote MCP client has no such socket, so the command would protect nothing.",
    ),
  }),
  defineCommand("chat.markRead", {
    result: noResult,
    params: chatIdParams,
    summary: "Mark a chat as read.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("chat.setPolicyOverride", {
    result: noResult,
    params: z.object({ ...chatIdShape, policyOverride: chatPermissionPolicyOverrideSchema.nullable() }),
    summary: "Set or clear the permission policy override of a chat.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("chat.setPeerInbound", {
    result: noResult,
    params: z.object({ ...chatIdShape, peerInbound: peerInboundModeSchema.nullable() }),
    summary: "Set or clear whether a chat accepts messages from other chats, overriding the global setting.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("chat.setEnvironment", {
    result: noResult,
    params: z.object({ ...chatIdShape, environmentId: z.string().describe("Id of a run environment from the settings") }),
    summary: "Choose where the next runs of a chat work: this machine or Claude cloud.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("chat.continueHere", {
    result: noResult,
    params: chatIdParams,
    summary: "Bring a chat's cloud session, with its branch and conversation, to this machine.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("chat.send", {
    result: chatSendResultSchema,
    params: z.object({
      chatId: z.string().optional().describe("Existing chat to send to. Prefer this when continuing a conversation"),
      projectId: z.string().optional().describe("Project in which to start a new chat when chatId is omitted"),
      clientTraceId: z.string().optional(),
      clientSendId: z.string().optional().describe("Browser id of this send, recorded on the user prompt or queued message it creates"),
      effort: z.string().optional().describe("Reasoning effort for the turn"),
      environmentId: z.string().optional().describe("Run environment for this chat from now on; keeps the chat's own when omitted"),
      ...messageDeliveryShape,
    }),
    summary: "Send a prompt to a chat, or start a new chat in a project, and run a turn.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("chat.cancel", {
    result: noResult,
    params: chatIdParams,
    summary: "Cancel the running turn of a chat.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("chat.stopDraining", {
    result: noResult,
    params: chatIdParams,
    summary: "Stop a chat that is draining background work after its turn.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("chat.loadHistory", {
    result: chatHistoryPageSchema,
    params: z.object({ ...chatIdShape, beforeCursor: z.string(), limit: z.number() }),
    summary: "Load a page of older transcript entries.",
    risk: "read",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("chat.respondTool", {
    result: noResult,
    params: z.object({
      ...chatIdShape,
      toolUseId: z.string().describe("toolUseId of the pending interactive tool call"),
      result: jsonValueSchema.describe("The answer, any JSON value"),
    }),
    summary: "Answer a pending interactive tool such as a question or plan approval.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("chat.toolRequestAnswer", {
    result: noResult,
    params: z.object({
      ...chatIdShape,
      toolRequestId: z.string().describe("Id of the pending tool permission request"),
      decision: toolRequestDecisionSchema.describe("Allow or deny the tool call, or answer a question"),
    }),
    summary: "Allow or deny a pending tool permission request.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("chat.respondSubagentTool", {
    result: noResult,
    params: z.object({ ...chatIdShape, runId: z.string(), toolUseId: z.string(), result: jsonObjectSchema }),
    summary: "Answer an interactive tool requested by a subagent run.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("chat.cancelSubagentRun", {
    result: noResult,
    params: z.object({ ...chatIdShape, runId: z.string() }),
    summary: "Cancel a running subagent run.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("message.enqueue", {
    result: queuedMessageResultSchema,
    params: z.object({ ...chatIdShape, ...messageDeliveryShape }),
    summary: "Queue a message to run when the chat becomes idle.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("message.steer", {
    result: noResult,
    params: chatAndQueuedMessageParams,
    summary: "Deliver a queued message into the running turn.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("message.dequeue", {
    result: noResult,
    params: chatAndQueuedMessageParams,
    summary: "Remove a queued message.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("autoContinue.accept", {
    result: noResult,
    params: z.object({ ...chatAndSchedule, scheduledAt: z.number() }),
    summary: "Accept a proposed auto-continue and schedule it.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("autoContinue.reschedule", {
    result: noResult,
    params: z.object({ ...chatAndSchedule, scheduledAt: z.number() }),
    summary: "Move a scheduled auto-continue to another time.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("autoContinue.resumeNow", {
    result: noResult,
    params: z.object(chatAndSchedule),
    summary: "Resume a rate-limited chat now instead of waiting for its reset time.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("autoContinue.cancel", {
    result: noResult,
    params: z.object(chatAndSchedule),
    summary: "Cancel a scheduled auto-continue.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("cron.remove", {
    result: noResult,
    params: chatAndJobParams,
    summary: "Remove a cron job.",
    risk: "destructive",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("cron.pause", {
    result: noResult,
    params: chatAndJobParams,
    summary: "Pause a cron job.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("cron.resume", {
    result: noResult,
    params: chatAndJobParams,
    summary: "Resume a paused cron job.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("cron.update", {
    result: noResult,
    params: z.object({ ...chatIdShape, jobId: z.string(), patch: cronJobPatchSchema }),
    summary: "Change a cron job's schedule, mode, instruction, model or reasoning effort. Unknown patch keys are rejected.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("workflows.getRun", {
    result: workflowRunSchema.nullable(),
    params: z.object({ ...chatIdShape, runId: z.string().describe("Id of the workflow run") }),
    summary: "Read the full detail of a workflow run.",
    risk: "read",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("workflows.getAgentTranscript", {
    result: transcriptEntriesSchema,
    params: z.object({ ...chatIdShape, runId: z.string(), agentId: z.string() }),
    summary: "Read one agent's transcript within a workflow run.",
    risk: "read",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("subagents.getRun", {
    result: transcriptEntriesSchema,
    params: z.object({ ...chatIdShape, agentId: z.string().describe("Id of the subagent run") }),
    summary: "Read the detail of a subagent run.",
    risk: "read",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("subagentRun.getEntries", {
    result: chatHistoryPageSchema,
    params: z.object({
      ...chatIdShape,
      runId: z.string().describe("Id of the subagent run"),
      beforeCursor: z.string().optional().describe("The olderCursor of the previous page; omit for the newest page"),
      limit: z.number().int().min(1).max(SUBAGENT_ENTRIES_PAGE_MAX_LIMIT).optional()
        .describe(`Entries per page, default ${SUBAGENT_ENTRIES_PAGE_DEFAULT_LIMIT}, at most ${SUBAGENT_ENTRIES_PAGE_MAX_LIMIT}`),
    }),
    summary: "Read one newest-first page of a subagent run's entry log.",
    risk: "read",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("backgroundTasks.getOutput", {
    result: backgroundTaskOutputReplySchema,
    params: z.object({ ...chatIdShape, taskId: z.string().describe("Id of the background task") }),
    summary: "Read the captured output of a background task.",
    risk: "read",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("genui.dataset.query", {
    result: datasetQueryOutcomeSchema,
    params: z.object({
      ...chatIdShape,
      dataset: jsonObjectSchema,
      query: jsonObjectSchema,
      refresh: z.boolean().optional(),
    }),
    summary: "Run a query against a generative-UI dataset.",
    risk: "read",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("genui.dataset.approve", {
    result: okResultSchema,
    params: z.object({ ...chatIdShape, server: z.string(), tool: z.string() }),
    summary: "Allow a generative-UI dataset to call an MCP tool for this chat.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("tunnel.accept", {
    result: noResult,
    params: chatAndTunnelParams,
    summary: "Accept a proposed Cloudflare tunnel for a chat's local port.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("tunnel.stop", {
    result: noResult,
    params: chatAndTunnelParams,
    summary: "Stop a running tunnel.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
  defineCommand("tunnel.retry", {
    result: noResult,
    params: chatAndTunnelParams,
    summary: "Retry a failed tunnel.",
    risk: "write",
    remote: REMOTE_ALLOWED,
  }),
)
