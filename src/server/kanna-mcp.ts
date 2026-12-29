import { isWorktreeOfSameRepo } from "#server/loop-template-io.adapter.ts"
import { createSdkMcpServer, tool } from "@anthropic-ai/claude-agent-sdk"
import type { ResumeLoopResult } from "#server/loop-wake-recovery.ts"
import { buildBoardToolList } from "#server/kanna-mcp-boards.ts"
import { buildInboxToolList } from "#server/kanna-mcp-inbox.ts"
import { buildHarnessToolList } from "#server/kanna-mcp-harness.ts"
import type { HarnessProblemInput } from "#shared/harness-problem.ts"
import { buildMcpSkillToolList, type McpSkillTools } from "#server/kanna-mcp-skills.ts"
import { buildBeaconToolList } from "#server/kanna-mcp-beacon.ts"
import { buildPeerToolList } from "#server/kanna-mcp-peer.ts"
import type { PeerMessenger } from "#server/peer-messaging/peer-messenger.ts"
import type { BeaconRegistry } from "#server/beacon-registry.ts"
import type { BeaconConfig } from "#shared/beacon-config.ts"
import { buildPluginToolList } from "#server/kanna-mcp-plugins.ts"
import { getPluginService } from "#server/plugins/plugin-service-host.ts"
import { buildLoopIntegrateToolList, type LoopTaskPort } from "#server/kanna-mcp-tools/loop-integrate.ts"
import { ok, fail, type KannaSdkTool, type KannaSdkToolList, type SdkToolExtra } from "#server/kanna-mcp-tool.ts"
import type { BoardRegistry } from "#server/board-registry.ts"
import type { InboxRegistry } from "#server/inbox/inbox-registry.ts"
import { z } from "zod"
import path from "node:path"
import type { JsonObject } from "#shared/json.ts"
import { isRecord } from "#shared/errors.ts"
import { resolveExistingBoundFile } from "#server/project-file-path.ts"
import { KANNA_MCP_SERVER_NAME } from "#shared/tools.ts"
import { buildProjectFileContentUrl, buildLocalFileContentUrl } from "#shared/projectFileUrl.ts"
import { inferAttachmentContentType } from "#server/uploads.ts"
import type { TranscriptEntry } from "#shared/types.ts"
import type { TunnelGateway } from "#server/cloudflare-tunnel/gateway.ts"
import {
  createDelegateSubagentTool,
  DELEGATE_SUBAGENT_DESCRIPTION,
  type DelegateSubagentContext,
} from "#server/kanna-mcp-tools/delegate-subagent.ts"
import { formatCronArmSummary } from "#shared/cron/arm-summary.ts"
import { parseCronCommand } from "#shared/cron/parse-command.ts"
import { formatCronConfirmChoices } from "#shared/cron/confirm-report.ts"
import { CRON_UPDATE_FIELDS } from "#shared/cron/types.ts"
import { previewCronCommand } from "#server/cron/preview.ts"
import type { SubagentOrchestrator } from "#server/subagent-orchestrator.ts"
import { MAX_PARALLELISM, type LoopSetupInput } from "#server/loop-template.ts"
import { confinePathToDir } from "#server/input-validation.ts"
import { resolveStructuredDoc } from "#shared/structured-doc/registry.ts"
import { readDoc, writeDoc } from "#server/structured-doc-io.adapter.ts"
import { createKeyedLanes } from "#server/serial-lane.ts"
import { computeWorkspaceDigest, runVerifyCommand } from "#server/loop-verify-io.adapter.ts"
import { getCachedVerify, setCachedVerify } from "#server/loop-verify-cache.ts"
import { parseMermaid } from "#server/mermaid-parse.adapter.ts"
import { buildValidateUiToolList } from "#server/genui/validate-ui-tool.ts"
import { validateMermaid } from "#shared/mermaid-validate.ts"
import { formatMermaidDefect } from "#shared/mermaid-report.ts"
import type { MermaidParsePort } from "#shared/mermaid-validation.ts"
import type { ToolCallbackService } from "#server/tool-callback.ts"
import { POLICY_DEFAULT, type ChatPermissionPolicy } from "#shared/permission-policy.ts"

export interface OfferDownloadArgs {
  projectId: string
  localPath: string
  additionalRoots?: readonly string[]
}

function boundRoots(args: Pick<OfferDownloadArgs, "localPath" | "additionalRoots">): string[] {
  return [args.localPath, ...(args.additionalRoots ?? [])]
}

export interface KannaMcpDelegationContext {
  parentSubagentId: string | null
  parentRunId: string | null
  parentSubagentName?: string
  ancestorSubagentIds: string[]
  depth: number
  getParentUserMessageId: () => string | null
  getMentionedSubagentIds: () => string[]
}

export interface KannaMcpArgs extends OfferDownloadArgs {
  chatId?: string
  boardRegistry?: BoardRegistry
  inboxRegistry?: InboxRegistry
  beaconRegistry?: BeaconRegistry
  getBeacons?: () => readonly BeaconConfig[]
  beaconToolsAllowed?: boolean
  peerMessenger?: PeerMessenger
  mcpSkills?: McpSkillTools
  sessionId?: string
  tunnelGateway?: TunnelGateway | null
  toolCallback?: ToolCallbackService
  chatPolicy?: ChatPermissionPolicy
  subagentOrchestrator?: SubagentOrchestrator
  delegationContext?: KannaMcpDelegationContext
  restrictedAllowedPaths?: readonly string[]
  reportProblem?: (input: HarnessProblemInput) => Promise<void>
  setupLoop?: (input: LoopSetupInput) => Promise<SetupLoopHandlerResult>
  stopLoop?: () => Promise<void>
  resumeLoop?: () => Promise<ResumeLoopResult>
  getArmedLoop?: (chatId: string) => ArmedLoopInfo | null
  loopTasks?: LoopTaskPort
  parseMermaid?: MermaidParsePort
  armCron?: (command: string) => Promise<{ jobId: string }>
  updateCron?: (jobId: string, patch: import("#shared/cron/types.ts").CronJobPatch) => Promise<void>
}

export interface ArmedLoopInfo {
  verifyCommand: string | null
  workdirAbs: string | null
  parallelism: number
}

export type { LoopTaskPort } from "#server/kanna-mcp-tools/loop-integrate.ts"

export type SetupLoopHandlerResult =
  | {
      ok: true
      oracleWarnings: string[]
      prompt: string
    }
  | { ok: false; errors: string[] }

export interface ResolvedWorkspaceFile {
  contentUrl: string
  relativePath: string
  fileName: string
  displayName: string
  size: number
  mimeType: string
}

type WorkspaceFileResolution =
  | { ok: true; payload: ResolvedWorkspaceFile }
  | { ok: false; error: string }

export async function resolveOfferDownload(
  args: OfferDownloadArgs,
  input: { path: string; label?: string },
): Promise<WorkspaceFileResolution> {
  const file = await resolveExistingBoundFile(boundRoots(args), input.path ?? "")
  if (!file.ok) return file
  const fileName = path.posix.basename(file.relativePath)
  const contentUrl = file.root === path.resolve(args.localPath)
    ? buildProjectFileContentUrl(args.projectId, file.relativePath)
    : buildLocalFileContentUrl(file.absolutePath)
  if (!contentUrl) return { ok: false, error: "Failed to build project file URL" }
  return {
    ok: true,
    payload: {
      contentUrl,
      relativePath: file.relativePath,
      fileName,
      displayName: input.label?.trim() || fileName,
      size: file.size,
      mimeType: inferAttachmentContentType(fileName),
    },
  }
}

const trackingFileLanes = createKeyedLanes()

const PREVIEWABLE_MIME_PREFIXES = ["text/", "image/", "audio/", "video/"]
const PREVIEWABLE_EXACT_MIMES = new Set(["application/json", "application/pdf"])

function isPreviewableMime(mimeType: string): boolean {
  const essence = mimeType.split(";")[0]?.trim().toLowerCase() ?? ""
  if (PREVIEWABLE_EXACT_MIMES.has(essence)) return true
  return PREVIEWABLE_MIME_PREFIXES.some((prefix) => essence.startsWith(prefix))
}

export async function resolveWorkspaceFile(
  args: Pick<OfferDownloadArgs, "localPath" | "additionalRoots">,
  input: { path: string; label?: string },
): Promise<WorkspaceFileResolution> {
  const file = await resolveExistingBoundFile(boundRoots(args), input.path ?? "")
  if (!file.ok) return file
  const fileName = path.posix.basename(file.relativePath)
  const mimeType = inferAttachmentContentType(fileName)
  if (!isPreviewableMime(mimeType)) {
    return {
      ok: false,
      error: `"${file.relativePath}" is not a previewable kind (${mimeType}) — use offer_download to let the user download it instead.`,
    }
  }
  return {
    ok: true,
    payload: {
      contentUrl: buildLocalFileContentUrl(file.absolutePath),
      relativePath: file.relativePath,
      fileName,
      displayName: input.label?.trim() || fileName,
      size: file.size,
      mimeType,
    },
  }
}

const OFFER_DOWNLOAD_DESCRIPTION = `Offer a file from the user's project workspace as an inline downloadable link in the Kanna chat UI.

Use this when you have created or generated a file the user is likely to want to download (build artifact, exported report, generated document, etc.).

Args:
- path: path to the file, relative to the project root or absolute; it must be inside a project root bound to this chat (the primary project or another project the chat can edit)
- label: optional human-readable label shown next to the download link
`

const EXPOSE_PORT_DESCRIPTION = `Propose a Cloudflare Tunnel for a local port so the user can share or test the running service from outside their machine.

Call this proactively right after you start a local dev server, preview server, or any process that listens on a TCP port the user might want to expose. Pass the exact port the service is listening on. The user always sees a confirmation card in the Kanna chat UI and decides whether to accept; this tool only proposes — it never starts the tunnel itself.

Skip calling for: one-off scripts that exit immediately, internal-only databases, processes that don't accept HTTP, or ports the user has explicitly said not to expose.

Returns one of:
- proposed: a confirmation card was shown to the user (always-ask mode)
- auto_exposed: the user enabled auto-expose; cloudflared has been spawned and a URL will appear in the tunnel card shortly
- already_live: a tunnel for this port is already proposed or active in this chat
- disabled: the user has not enabled Cloudflare Tunnel in settings
- invalid_port: the port is outside the valid range
`

const PREVIEW_FILE_DESCRIPTION = `Show a file from the workspace to the user as a rich in-chat preview card in the Kanna UI. Tapping the card opens a full-screen mobile-friendly reader: markdown is typeset (mermaid/flowchart blocks render as diagrams, code blocks are syntax-highlighted), source files are syntax-highlighted, CSV becomes a table, images display inline. This is how the user reads a file on their phone without an IDE.

Call this proactively whenever the user should read a file:
- right after you create or substantially edit a spec, plan, report, or document you want the user to review
- when the user asks to see, read, show, or open a file
- when your reply refers to a file the user should read to follow along

The card shows the content, so don't paste the file into your reply as well; give a 1–2 sentence summary instead. Only text, image, audio, video, JSON and PDF files can be previewed — anything else is refused; use offer_download for those and whenever the user needs the bytes (archives, binaries, exports).

Args:
- path: path to the file, relative to the project root or absolute; it must be inside a project root bound to this chat (the primary project or another project the chat can edit)
- label: optional human-readable title shown on the card
`

export function buildDelegateProgressEmitter<TExtra>(
  extra: TExtra,
): ((entry: TranscriptEntry) => void) | undefined {
  if (!isRecord(extra)) return undefined
  const metaRaw = extra._meta
  const meta = isRecord(metaRaw) ? metaRaw : null
  const progressToken = meta !== null && (typeof meta.progressToken === "string" || typeof meta.progressToken === "number") ? meta.progressToken : undefined
  if (progressToken === undefined) return undefined
  if (typeof extra.sendNotification !== "function") return undefined
  const rawSendNotification = extra.sendNotification
  function sendNotification(notification: { method: string; params: JsonObject }): void {
    Promise.resolve(rawSendNotification(notification)).catch(() => undefined)
  }
  let progress = 0
  return (entry) => {
    progress += 1
    sendNotification({
      method: "notifications/progress",
      params: {
        progressToken,
        progress,
        message: entry.kind === "tool_call"
          ? `tool_call:${entry.tool.toolName}`
          : entry.kind,
      },
    })
  }
}

function buildDelegateSubagentToolList(args: {
  orchestrator?: SubagentOrchestrator
  delegationContext?: KannaMcpDelegationContext
  chatId: string | null
  localPath: string
}): KannaSdkToolList {
  if (!args.orchestrator || !args.delegationContext || !args.chatId) return []
  const ctx = args.delegationContext
  const chatId = args.chatId
  const orchestrator = args.orchestrator
  const delegate = createDelegateSubagentTool({
    orchestrator,
    isProjectWorktree: (path) => isWorktreeOfSameRepo(args.localPath, path),
  })

  return [
    tool(
      delegate.name,
      DELEGATE_SUBAGENT_DESCRIPTION,
      delegate.schema.shape,
      async (input, extra) => {
        const handlerCtx: DelegateSubagentContext = {
          chatId,
          parentSubagentId: ctx.parentSubagentId,
          parentRunId: ctx.parentRunId,
          ancestorSubagentIds: ctx.ancestorSubagentIds,
          depth: ctx.depth,
          getParentUserMessageId: ctx.getParentUserMessageId,
          getMentionedSubagentIds: ctx.getMentionedSubagentIds,
          onEntry: buildDelegateProgressEmitter(extra),
        }
        return delegate.handler(input, handlerCtx)
      },
    ),
    tool(
      "send_subagent_message",
      "Send a follow-up turn to a live subagent session started with delegate_subagent({keep_alive:true}). Blocks until that turn finishes; returns the subagent's reply.",
      {
        run_id: z.string().describe("run_id returned by delegate_subagent when keep_alive was true"),
        prompt: z.string().min(1).describe("Follow-up instructions for the subagent"),
      },
      async (input) => {
        const outcome = await orchestrator.sendToLiveRun(input.run_id, input.prompt)
        if (outcome.status === "failed") {
          return fail(`${outcome.errorCode}: ${outcome.errorMessage}`)
        }
        return ok(outcome.text)
      },
    ),
    tool(
      "close_subagent",
      "Close a live subagent session and free its process. Call when you no longer need follow-up turns.",
      {
        run_id: z.string().describe("run_id returned by delegate_subagent when keep_alive was true"),
      },
      async (input) => {
        await orchestrator.closeLiveRun(chatId, input.run_id, "explicit")
        return ok(`closed ${input.run_id}`)
      },
    ),
  ]
}

export const SETUP_LOOP_DESCRIPTION =
  "Set up an autonomous loop bound to a measurable goal. Kanna renders a "
  + "deterministic recurring prompt from your input, validates it (rejects "
  + "vague goals / unparseable verify commands / paths outside cwd), then wipes "
  + "this chat's main-agent context and enqueues the templated prompt so the loop "
  + "starts on the next turn. Every iteration the main agent reads this chat's "
  + "native task list with TaskList (the loop's only durable plan, kept under one "
  + "list id for the whole chat), runs the verify command, and either delegates "
  + "the next task to a background subagent that records progress with TaskUpdate "
  + "or, once the oracle passes and no task "
  + "is pending or in progress, prints 'GOAL MET' and calls stop_loop. Use this "
  + "instead of writing loop prompts by hand — free-form prompts drift and lose "
  + "the invariants."

const STOP_LOOP_DESCRIPTION =
  "Disarm the autonomous loop armed by setup_loop on this chat. Call it right "
  + "before ending your turn when the loop is over: the goal is met (the oracle "
  + "passes and no task is pending or in progress), the oracle is too weak to "
  + "define done, or the plan is blocked. Restores normal editing tools "
  + "(Edit/Write/Task are blocked while a "
  + "loop is armed) and stops the loop prompt from being re-injected on future "
  + "turns. No-op if no loop is armed."

const RESUME_LOOP_DESCRIPTION =
  "Re-arm the loop this chat most recently ran, from the spec it was armed "
  + "with (same subagent, oracle and workdir; the plan stays in this chat's native task list). Use when a loop "
  + "was disarmed and the user wants it going again — above all after a user "
  + "message disarmed it as a takeover, which is what happens whenever they "
  + "type something like \"resume\". Prefer this over re-running setup_loop: "
  + "it needs no arguments and skips the arm-time refusals. No-op if a loop is "
  + "already armed, and fails if this chat never armed one."

function buildSetupLoopToolList(args: {
  setupLoop?: (input: LoopSetupInput) => Promise<SetupLoopHandlerResult>
  stopLoop?: () => Promise<void>
  resumeLoop?: () => Promise<ResumeLoopResult>
  chatId: string | null
}): KannaSdkToolList {
  const setupLoop = args.setupLoop
  if (!setupLoop || !args.chatId) return []
  const stopLoop = args.stopLoop
  const tools: KannaSdkToolList = [
    tool(
      "setup_loop",
      SETUP_LOOP_DESCRIPTION,
      {
        goal: z
          .string()
          .min(1)
          .describe(
            "Human-readable goal. Kept short. Example: 'eslint --max-warnings=0 passes'.",
          ),
        verify_command: z
          .string()
          .min(1)
          .describe(
            "Shell command run in the project cwd. Exit code 0 = goal met. Must be shell-parseable. Example: 'bun run lint'.",
          ),
        tracking_file: z
          .string()
          .optional()
          .describe(
            "Retired. A loop's plan is this chat's native task list; passing a tracking file is refused rather than imported.",
          ),
        chunk_hint: z
          .string()
          .optional()
          .describe(
            "Optional first step. The loop's first turn creates it with TaskCreate unless the native task list already has a task with this subject.",
          ),
        subagent_id: z
          .string()
          .optional()
          .describe(
            "Subagent id the loop delegates each chunk to. Optional: if omitted, the configured default loop subagent (Settings) is used. Rejected if neither is set, the id is not in your roster, or that subagent is manual-trigger (a loop cannot @-mention it).",
          ),
        workdir: z
          .string()
          .optional()
          .describe(
            "Absolute directory the loop works in — where the verify command runs. Defaults to this chat's working directory, which is already the card's worktree on a chat started from a board. Pass it only to point the loop at a DIFFERENT tree; it must be the project checkout or a worktree of the same repo.",
          ),
        parallelism: z
          .number()
          .int()
          .optional()
          .describe(
            `Workers the loop may run at once (1-${MAX_PARALLELISM}, default 1). Above 1, tasks with no unfinished blockedBy task run side by side, and each task's description must name its own git worktree and branch.`,
          ),
        time_budget_minutes: z
          .number()
          .int()
          .optional()
          .describe(
            "Optional wall-clock budget for the whole loop, in minutes. Unset means no limit. When set, every turn is told the budget and the time elapsed since arming, and Kanna disarms the loop at the first iteration boundary after the budget is spent.",
          ),
        force: z
          .boolean()
          .optional()
          .describe(
            "Override the arm-time refusals: unfinished tasks already in the native task list, and a verify command that already exits 0. Use only when you are sure.",
          ),
      },
      async (input) => {
        if (input.tracking_file !== undefined) {
          return fail(
            "setup_loop rejected:\n- tracking_file is retired: a loop's plan is this chat's native task list."
            + " Create the steps with TaskCreate (or pass chunk_hint for the first one) and call setup_loop without tracking_file.",
          )
        }
        const result = await setupLoop({
          goal: input.goal,
          verifyCommand: input.verify_command,
          chunkHint: input.chunk_hint,
          subagentId: input.subagent_id,
          workdir: input.workdir,
          parallelism: input.parallelism,
          timeBudgetMinutes: input.time_budget_minutes,
          force: input.force,
        })
        if (!result.ok) {
          return fail(`setup_loop rejected:\n- ${result.errors.join("\n- ")}`)
        }
        const auditNote = result.oracleWarnings.length > 0
          ? `\nOracle audit:\n- ${result.oracleWarnings.join("\n- ")}`
          : ""
        return ok(
          "Loop armed."
          + ` Your main-agent context has been cleared; the next turn will replay the loop prompt.${auditNote}`,
        )
      },
    ),
  ]
  if (stopLoop) {
    tools.push(
      tool(
        "stop_loop",
        STOP_LOOP_DESCRIPTION,
        {},
        async () => {
          await stopLoop()
          return ok("Loop disarmed. Normal editing tools are restored; no further loop prompts will be re-injected.")
        },
      ),
    )
  }
  const resumeLoop = args.resumeLoop
  if (resumeLoop) {
    tools.push(
      tool(
        "resume_loop",
        RESUME_LOOP_DESCRIPTION,
        {},
        async () => {
          const result = await resumeLoop()
          if (result.resumed) {
            return ok("Loop re-armed from its previous spec. The next wake replays the loop prompt.")
          }
          if (result.reason === "already_armed") return ok("A loop is already armed on this chat; nothing to resume.")
          return fail("This chat has no previous loop to resume. Use setup_loop to arm one.")
        },
      ),
    )
  }
  return tools
}

const QUERY_TRACKING_FILE_DESCRIPTION =
  "Read a structured markdown document the user keeps in the repository "
  + "(PROGRESS.md by default) by section instead of loading the whole file. "
  + "Returns only the requested sections, so context stays bounded no matter how "
  + "large the file grows on disk; use list_limit to keep just the latest rows of "
  + "a long log. This is a document, not a task tracker: task status lives in "
  + "this chat's native task list (TaskList)."

const APPEND_TRACKING_ROW_DESCRIPTION =
  "Append one entry under a section of an existing structured markdown document "
  + "(PROGRESS.md by default) without reading the whole file first, so the append "
  + "stays off your context. Use position 'top' for newest-first logs. The file "
  + "must already exist — create it with Write when the user asks for one. Record "
  + "decisions, validation results and history here; track work items with the "
  + "native TaskCreate and TaskUpdate tools instead."

const REPLACE_TRACKING_SECTION_DESCRIPTION =
  "Replace a section's entire body in an existing structured markdown document, "
  + "without reading the whole file. Use it for sections that hold a current "
  + "summary rather than a log; appending there makes stale lines pile up. The "
  + "file must already exist. Do not keep a task checklist here: the native task "
  + "list (TaskCreate, TaskUpdate, TaskList) is the only task state."

const RUN_VERIFY_DESCRIPTION =
  "Run the armed loop's verify command (the oracle) and return its exit code "
  + "and output. Prefer this over running the command yourself with Bash: the "
  + "result is CACHED against a fingerprint of the working tree, so when "
  + "nothing has changed since the last run you get the previous result "
  + "instantly instead of paying for the full gate again. The orchestrator and "
  + "the worker subagent both verify each iteration, and a real gate (lint + "
  + "typecheck + tests) costs a minute or more each time."

function buildTrackingDocToolList(args: {
  cwd: string
  chatId: string | null
  getArmedLoop?: (chatId: string) => ArmedLoopInfo | null
}): KannaSdkToolList {
  if (!args.chatId) return []
  const chatId = args.chatId
  const getArmedLoop = args.getArmedLoop
  const baseDir = (): string => getArmedLoop?.(chatId)?.workdirAbs ?? args.cwd
  return [
    tool(
      "query_tracking_file",
      QUERY_TRACKING_FILE_DESCRIPTION,
      {
        file: z
          .string()
          .optional()
          .describe("Path relative to the loop workdir (project cwd when no loop is armed). Defaults to PROGRESS.md."),
        sections: z
          .array(z.string().min(1))
          .optional()
          .describe(
            "Section names to return, prefix-matched case-insensitively (e.g. 'progress' matches 'Progress (latest first)'). Omit to return every section.",
          ),
        list_limit: z
          .number()
          .int()
          .min(1)
          .optional()
          .describe("Keep only the first N items of the first list in each returned section (e.g. latest N Progress rows)."),
      },
      async (input) => {
        const confined = confinePathToDir(input.file ?? "PROGRESS.md", baseDir(), "file")
        if ("error" in confined) return fail(confined.error)
        const doc = resolveStructuredDoc(path.extname(confined.abs))
        if (!doc) {
          return fail(`structured query supports .md files only (got ${confined.rel})`)
        }
        const content = await readDoc(confined.abs)
        if (content === null) return fail(`file not found: ${confined.rel}`)
        const result = doc.query(content, { sections: input.sections, listLimit: input.list_limit })
        const missingNote =
          result.missing.length > 0 ? `\n\n(no section matched: ${result.missing.join(", ")})` : ""
        const body = result.content.length > 0 ? result.content : "(no matching sections)\n"
        return ok(`${body}${missingNote}`)
      },
    ),
    tool(
      "append_tracking_row",
      APPEND_TRACKING_ROW_DESCRIPTION,
      {
        file: z
          .string()
          .optional()
          .describe("Path relative to the loop workdir (project cwd when no loop is armed). Defaults to PROGRESS.md."),
        section: z
          .string()
          .min(1)
          .describe("Target section, prefix-matched (e.g. 'progress', 'failed approaches')."),
        entry: z
          .string()
          .min(1)
          .describe("Raw markdown to insert, e.g. '- 2026-07-21 chunk 4 DONE'."),
        position: z
          .enum(["top", "bottom"])
          .optional()
          .describe("'top' inserts under the heading (newest-first logs); 'bottom' (default) appends at the end of the section."),
      },
      async (input) => {
        const confined = confinePathToDir(input.file ?? "PROGRESS.md", baseDir(), "file")
        if ("error" in confined) return fail(confined.error)
        const doc = resolveStructuredDoc(path.extname(confined.abs))
        if (!doc) {
          return fail(`structured append supports .md files only (got ${confined.rel})`)
        }
        return trackingFileLanes.run(confined.abs, async () => {
          const content = await readDoc(confined.abs)
          if (content === null) return fail(missingDocMessage(confined.rel))
          const result = doc.append(content, {
            section: input.section,
            entry: input.entry,
            position: input.position,
          })
          await writeDoc(confined.abs, result.content)
          return ok(`Appended to "${input.section}" in ${confined.rel}${result.created ? " (section created)" : ""}.`)
        })
      },
    ),
    ...buildReplaceTrackingSectionTool(baseDir),
  ]
}

function missingDocMessage(rel: string): string {
  return `file not found: ${rel} — this tool edits an existing document; create it with Write first. Track work items with TaskCreate, not a file.`
}

function buildReplaceTrackingSectionTool(baseDir: () => string): KannaSdkToolList {
  return [
    tool(
      "replace_tracking_section",
      REPLACE_TRACKING_SECTION_DESCRIPTION,
      {
        file: z
          .string()
          .optional()
          .describe("Path relative to the loop workdir (project cwd when no loop is armed). Defaults to PROGRESS.md."),
        section: z
          .string()
          .min(1)
          .describe("Target section, prefix-matched (e.g. 'next chunk')."),
        body: z
          .string()
          .describe("Markdown that becomes the section's ENTIRE new body. Empty string clears it."),
      },
      async (input) => {
        const confined = confinePathToDir(input.file ?? "PROGRESS.md", baseDir(), "file")
        if ("error" in confined) return fail(confined.error)
        const doc = resolveStructuredDoc(path.extname(confined.abs))
        if (!doc) {
          return fail(`structured replace supports .md files only (got ${confined.rel})`)
        }
        return trackingFileLanes.run(confined.abs, async () => {
          const content = await readDoc(confined.abs)
          if (content === null) return fail(missingDocMessage(confined.rel))
          const result = doc.replace(content, { section: input.section, body: input.body })
          await writeDoc(confined.abs, result.content)
          return ok(`Replaced "${input.section}" in ${confined.rel}${result.created ? " (section created)" : ""}.`)
        })
      },
    ),
  ]
}

function buildRunVerifyToolList(args: {
  chatId: string | null
  cwd: string
  getArmedLoop?: (chatId: string) => ArmedLoopInfo | null
}): KannaSdkToolList {
  const { chatId, getArmedLoop } = args
  if (!chatId || !getArmedLoop) return []
  return [
    tool(
      "run_verify",
      RUN_VERIFY_DESCRIPTION,
      {
        force: z
          .boolean()
          .optional()
          .describe("Re-run even when a cached result exists for the current working tree."),
      },
      async (input) => {
        const loop = getArmedLoop(chatId)
        if (!loop?.verifyCommand) {
          return fail(
            "no armed loop with a recorded verify command on this chat — run the command with Bash, or re-arm the loop via setup_loop.",
          )
        }
        const command = loop.verifyCommand
        const cwd = loop.workdirAbs ?? args.cwd
        const digest = await computeWorkspaceDigest(cwd)
        if (input.force !== true) {
          const hit = getCachedVerify(chatId, command, digest)
          if (hit) {
            return ok(
              `exit=${hit.exitCode} (cached — the working tree has not changed since this ran`
              + ` in ${hit.durationMs}ms)\n${hit.output}`,
            )
          }
        }
        const result = await runVerifyCommand({ command, cwd, timeoutMs: VERIFY_TOOL_TIMEOUT_MS })
        if (!result.timedOut) {
          setCachedVerify(chatId, command, digest, result)
        }
        const timedOutNote = result.timedOut ? " (TIMED OUT)" : ""
        return ok(`exit=${result.exitCode}${timedOutNote} (${result.durationMs}ms)\n${result.output}`)
      },
    ),
  ]
}

const VERIFY_TOOL_TIMEOUT_MS = 900_000

const VALIDATE_MERMAID_DESCRIPTION =
  "Check that a Mermaid diagram parses BEFORE you put it in a message. Kanna "
  + "renders mermaid inline, so a syntax error reaches the user as a broken "
  + "diagram. Pass the diagram source without the ``` fence; a rejection comes "
  + "back with the offending line, mermaid's own caret excerpt, and what to "
  + "change. Cheap (a few milliseconds) — call it for every diagram you write."

function buildValidateMermaidToolList(args: {
  chatId: string | null
  parse: MermaidParsePort
}): KannaSdkToolList {
  if (!args.chatId) return []
  const parse = args.parse
  return [
    tool(
      "validate_mermaid",
      VALIDATE_MERMAID_DESCRIPTION,
      {
        source: z
          .string()
          .describe("The complete diagram source, without the surrounding ``` fence."),
      },
      async (input) => {
        const validation = await validateMermaid(parse, input.source)
        if (validation.ok) return ok("VALID")
        return fail(formatMermaidDefect(validation.defect))
      },
    ),
  ]
}

const VALIDATE_CRON_DESCRIPTION =
  "Check a `/cron` line BEFORE you schedule anything with it. Pass the complete "
  + "line (`/cron <instruction> inline|spawn <schedule>`) and get back the "
  + "schedule in plain words plus the next few real fire times — which is how "
  + "you confirm `0 9 * * *` means the 09:00-daily the user actually asked for. "
  + "A rejection names the failing part and why. Cheap; call it for every line "
  + "you are about to arm or suggest. Sub-minute schedules are supported and "
  + "have no floor — `every 2s` and the 6-field `*/2 * * * * *` both arm, so "
  + "ask this tool instead of assuming a one-minute minimum."

const ARM_CRON_DESCRIPTION =
  "Schedule a `/cron` line on this chat — use it to finish repairing a command "
  + "the user mistyped, once you know what they meant. Takes the complete line "
  + "and runs it through the same dispatch a typed command takes, so anything "
  + "the user could not have typed is refused here too. Validate with "
  + "validate_cron first. Pre-arm: if the user's intent is genuinely ambiguous "
  + "(the mode is neither stated nor implied, the time could mean more than one "
  + "thing), ask them with AskUserQuestion before arming — do not guess. "
  + "Post-arm: after a successful arm, present the full configuration to the user "
  + `and confirm it.\n${formatCronConfirmChoices("<jobId>")}`

function buildCronToolList(args: {
  chatId: string | null
  armCron?: (command: string) => Promise<{ jobId: string }>
  updateCron?: (jobId: string, patch: import("#shared/cron/types.ts").CronJobPatch) => Promise<void>
  now?: () => number
}): KannaSdkToolList {
  if (!args.chatId) return []
  const now = args.now ?? (() => Date.now())
  const commandArg = {
    command: z
      .string()
      .describe("The complete /cron line, e.g. `/cron check CI inline 0 9 * * *`."),
  }

  const tools: KannaSdkToolList = [
    tool("validate_cron", VALIDATE_CRON_DESCRIPTION, commandArg, (input) => {
      const preview = previewCronCommand(input.command, now())
      if (!preview.ok) return Promise.resolve(fail(preview.reason))
      return Promise.resolve(ok(formatCronArmSummary(preview.summary)))
    }),
  ]

  const armCron = args.armCron
  if (!armCron) return tools

  tools.push(
    tool("arm_cron", ARM_CRON_DESCRIPTION, commandArg, async (input) => {
      const preview = previewCronCommand(input.command, now())
      if (!preview.ok) return fail(`Not armed. ${preview.reason}`)
      const { jobId } = await armCron(input.command)
      const text = [
        `Armed as ${jobId}.`,
        formatCronArmSummary(preview.summary),
        "",
        "Now show this configuration to the user and confirm it.",
        formatCronConfirmChoices(jobId),
      ].join("\n")
      return ok(text)
    }),
  )

  const updateCron = args.updateCron
  if (updateCron) {
    tools.push(
      tool(
        "update_cron",
        "Edit one field (schedule, mode, instruction, model, effort, or time_budget) of an already-armed cron job in place. " +
          "Use instead of arm_cron + /cron remove when the user wants to change a single field. " +
          "Call validate_cron first when changing the schedule. An update made while a run is in flight leaves that run untouched and applies from the next fire. " +
          "After a successful update, show the user what changed and confirm with AskUserQuestion.",
        {
          jobId: z.string().describe("The job ID returned by arm_cron or listed by /cron list."),
          field: z
            .enum(CRON_UPDATE_FIELDS)
            .describe("Which field to change."),
          value: z
            .string()
            .describe(
              "New value: a cron expression / shortcut / interval for schedule, 'inline' or 'spawn' for mode, free text for instruction, a model id for model, low / medium / high / xhigh / max for effort, or whole minutes (or off) for time_budget — the wall-clock budget each run is told about and cancelled at.",
            ),
        },
        async (input) => {
          const line = `/cron update ${input.jobId} ${input.field} ${input.value}`
          const parsed = parseCronCommand(line)
          if (!parsed?.ok) {
            return fail(`Not updated. ${parsed ? parsed.error.message : "could not parse as an update command"}`)
          }
          if (parsed.command.sub !== "update") {
            return fail("Not updated. The constructed command was not recognized as an update.")
          }
          await updateCron(input.jobId, parsed.command.patch)
          return ok(`Updated ${input.field} on job ${input.jobId}. Show the user the change and confirm with AskUserQuestion.`)
        },
      ),
    )
  }
  return tools
}

export function buildKannaMcpTools(args: KannaMcpArgs): KannaSdkToolList {
  const tunnelGateway = args.tunnelGateway ?? null
  const chatId = args.chatId ?? null
  const sessionId = args.sessionId ?? ""
  const chatPolicy = args.chatPolicy ?? POLICY_DEFAULT
  const cwd = args.localPath

  const tools: KannaSdkToolList = [
    tool(
      "offer_download",
      OFFER_DOWNLOAD_DESCRIPTION,
      {
        path: z.string().describe("Path to the file to offer for download, relative to a bound project root or absolute inside one"),
        label: z.string().optional().describe("Optional human-readable label for the download link"),
      },
      async (input) => {
        const result = await resolveOfferDownload(args, input)
        if (!result.ok) return fail(result.error)
        return ok(JSON.stringify({ kind: "download_offer", ...result.payload }))
      },
    ),
    tool(
      "preview_file",
      PREVIEW_FILE_DESCRIPTION,
      {
        path: z.string().describe("Path to the file to preview, relative to a bound project root or absolute inside one"),
        label: z.string().optional().describe("Optional human-readable title shown on the card"),
      },
      async (input) => {
        const result = await resolveWorkspaceFile(args, input)
        if (!result.ok) return fail(result.error)
        return ok(JSON.stringify({ kind: "file_preview", ...result.payload }))
      },
    ),
    ...buildDelegateSubagentToolList({
      localPath: cwd,
      orchestrator: args.subagentOrchestrator,
      delegationContext: args.delegationContext,
      chatId,
    }),
    ...buildSetupLoopToolList({ setupLoop: args.setupLoop, stopLoop: args.stopLoop, resumeLoop: args.resumeLoop, chatId }),
    ...buildTrackingDocToolList({ cwd, chatId, getArmedLoop: args.getArmedLoop }),
    ...buildBoardToolList<KannaSdkTool>({ boardRegistry: args.boardRegistry, chatId, projectId: args.projectId ?? null }, tool),
    ...buildInboxToolList<KannaSdkTool>(args.inboxRegistry, chatId, args.delegationContext?.depth ?? 0, tool),
    ...buildHarnessToolList<KannaSdkTool>(args.reportProblem, tool),
    ...buildBeaconToolList<KannaSdkTool, SdkToolExtra>({
      beaconRegistry: args.beaconRegistry,
      getBeacons: args.getBeacons ?? (() => []),
      chatId,
      projectRoot: cwd,
      allowed: args.beaconToolsAllowed ?? (args.delegationContext?.depth ?? 0) === 0,
      approval: args.toolCallback
        ? { toolCallback: args.toolCallback, runId: args.delegationContext?.parentRunId ?? undefined, sessionId, cwd, chatPolicy, restrictedAllowedPaths: args.restrictedAllowedPaths }
        : undefined,
    }, tool),
    ...buildPeerToolList<KannaSdkTool>(args.peerMessenger, chatId, args.delegationContext, tool),
    ...buildMcpSkillToolList<KannaSdkTool>(args.mcpSkills, tool),
    ...buildPluginToolList<KannaSdkTool>(getPluginService(), chatId, args.delegationContext?.depth ?? 0, tool),
    ...buildLoopIntegrateToolList({ chatId, loopTasks: args.loopTasks, getArmedLoop: args.getArmedLoop }),
    ...buildRunVerifyToolList({ chatId, cwd, getArmedLoop: args.getArmedLoop }),
    ...buildValidateMermaidToolList({ chatId, parse: args.parseMermaid ?? parseMermaid }),
    ...buildValidateUiToolList(chatId, cwd),
    ...buildCronToolList({ chatId, armCron: args.armCron, updateCron: args.updateCron }),
  ]

  if (tunnelGateway && chatId) {
    const boundGateway = tunnelGateway
    const boundChatId = chatId
    tools.push(
      tool(
        "expose_port",
        EXPOSE_PORT_DESCRIPTION,
        {
          port: z.number().int().min(1).max(65535).describe("Local TCP port the running service is listening on"),
          reason: z.string().optional().describe("Brief description of the service (e.g. \"vite dev server\") shown to the user"),
        },
        async (input) => {
          const outcome = await boundGateway.proposeFromTool({ chatId: boundChatId, port: input.port })
          if (outcome.status === "invalid_port") return fail(outcome.reason)
          return ok(JSON.stringify({ kind: "expose_port_result", ...outcome, reason: input.reason ?? null }))
        },
      ),
    )
  }

  return tools
}

export function createKannaMcpServer(args: KannaMcpArgs) {
  return createSdkMcpServer({
    name: KANNA_MCP_SERVER_NAME,
    tools: buildKannaMcpTools(args),
  })
}
