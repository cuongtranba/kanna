import { z } from "zod"
import type { TranscriptEntry } from "#shared/types.ts"
import type { SubagentOrchestrator } from "#server/subagent-orchestrator.ts"
import { fail, ok, type ToolResult } from "#server/kanna-mcp-tool.ts"
import { ranFor } from "#shared/run-time.ts"

const InputSchema = z.object({
  subagent_id: z.string().min(1).describe(
    "Subagent ID from the roster in the system prompt. Match the `id=...` token, not the human name.",
  ),
  prompt: z.string().min(1).describe(
    "Self-contained instructions for the subagent. Distill the relevant chat context, state the goal, list constraints, and end with the concrete deliverable you need back. The subagent does not see your chat history.",
  ),
  keep_alive: z.boolean().optional().describe(
    "Keep the subagent session alive after the first turn for follow-up prompts via send_subagent_message. Claude subagents only.",
  ),
  run_in_background: z.boolean().optional().describe(
    "Launch the subagent without blocking your turn. Returns immediately with {status:'async_launched', run_id}; the subagent's final reply is delivered back to you as a new turn when it finishes. Use for long jobs you don't need to wait on. Mutually exclusive with keep_alive.",
  ),
  worktree: z.string().min(1).optional().describe(
    "Absolute path of a git worktree of this project for the run to work in. Two runs never work in one folder at the same time, so subagents that should work in parallel each need their own; without it a run uses this chat's folder and waits until that folder is free.",
  ),
})

export type DelegateSubagentInput = z.infer<typeof InputSchema>

export interface DelegateSubagentContext {
  chatId: string
  parentSubagentId: string | null
  parentRunId: string | null
  ancestorSubagentIds: string[]
  depth: number
  getParentUserMessageId: () => string | null
  getMentionedSubagentIds: () => string[]
  onEntry?: (entry: TranscriptEntry) => void
}

export interface DelegateSubagentTool {
  name: "delegate_subagent"
  schema: typeof InputSchema
  handler: (
    input: DelegateSubagentInput,
    ctx: DelegateSubagentContext,
  ) => Promise<ToolResult>
}

const DESCRIPTION =
  "Hand off focused work to a specialized subagent listed in the system prompt. By default blocks until the subagent finishes and returns its final reply as text. Pass run_in_background:true to launch it without waiting — you get {status:'async_launched', run_id} immediately and the reply arrives as a new turn when it finishes. Brief the subagent like a smart colleague who just walked in: state the goal, what was tried, what to check, any constraints. The subagent cannot see your chat history — distill the context yourself."

const KEEP_ALIVE_HINT = (runId: string): string =>
  `\n\n[run_id: ${runId}] — session kept alive; use send_subagent_message({run_id, prompt}) for more turns, close_subagent({run_id}) when done.`

export function createDelegateSubagentTool(deps: {
  orchestrator: SubagentOrchestrator
  worktreeRootOf: (path: string) => Promise<string | null>
}): DelegateSubagentTool {
  return {
    name: "delegate_subagent",
    schema: InputSchema,
    async handler(input, ctx) {
      const parentUserMessageId = ctx.getParentUserMessageId()
      if (!parentUserMessageId) {
        return fail(
          "delegate_subagent needs a running chat turn or a live background-task self-wake; neither is active right now.",
        )
      }
      const mentionedSubagentIds = ctx.getMentionedSubagentIds()
      if (input.keep_alive && input.run_in_background) {
        return fail(
          "keep_alive and run_in_background are mutually exclusive — keep_alive holds a warm session for follow-up turns; run_in_background fires the run and delivers the result later. Pick one.",
        )
      }
      const subagent = deps.orchestrator.findSubagent(input.subagent_id)
      if (!subagent) {
        return fail(deps.orchestrator.describeUnknownSubagent(input.subagent_id))
      }
      if (input.keep_alive && subagent.provider !== "claude") {
        return fail("keep_alive is only supported for Claude subagents")
      }
      const worktree = input.worktree === undefined ? undefined : await deps.worktreeRootOf(input.worktree)
      if (worktree === null) {
        return fail(`${input.worktree} is not a git worktree of this project. Create it with \`git worktree add\` first.`)
      }
      const outcome = await deps.orchestrator.delegateRun({
        chatId: ctx.chatId,
        parentUserMessageId,
        parentRunId: ctx.parentRunId,
        parentSubagentId: ctx.parentSubagentId,
        ancestorSubagentIds: ctx.ancestorSubagentIds,
        depth: ctx.depth,
        subagentId: input.subagent_id,
        mentionedSubagentIds,
        prompt: input.prompt,
        onEntry: ctx.onEntry,
        keepAlive: input.keep_alive,
        background: input.run_in_background,
        worktree,
      })
      if (outcome.status === "async_launched") {
        return ok(JSON.stringify({ status: "async_launched", run_id: outcome.runId }))
      }
      if (outcome.status === "completed") {
        const reply = JSON.stringify({ status: "completed", run_id: outcome.runId, duration: ranFor(outcome.durationMs), reply: outcome.text })
        return ok(input.keep_alive ? reply + KEEP_ALIVE_HINT(outcome.runId) : reply)
      }
      return fail(JSON.stringify({
        status: "failed",
        run_id: outcome.runId,
        duration: ranFor(outcome.durationMs),
        error_code: outcome.errorCode,
        error_message: outcome.errorMessage,
      }))
    },
  }
}

export const DELEGATE_SUBAGENT_DESCRIPTION = DESCRIPTION
