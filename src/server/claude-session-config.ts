
import type { McpServerConfig, ProjectInstructionBlock, ResolvedProjectBinding } from "#shared/types.ts"
import { harnessOf, type HarnessProfile } from "#shared/harness-profile.ts"
import { CLAUDE_TASK_TOOL_NAMES, KANNA_MCP_SERVER_NAME } from "#shared/tools.ts"
import { ranFor } from "#shared/run-time.ts"
import type { ChatRecord } from "#server/events.ts"
import type { BackgroundRunOutcome } from "#server/subagent-orchestrator.ts"


type SdkMcpEntry =
  | { type: "stdio"; command: string; args: string[]; env: Record<string, string>; cwd?: string }
  | { type: "http"; url: string; headers: Record<string, string> }
  | { type: "sse"; url: string; headers: Record<string, string> }
  | { type: "ws"; url: string; headers: Record<string, string> }

export function buildUserMcpServers(
  servers: readonly McpServerConfig[],
  oauthBearers: ReadonlyMap<string, string> = new Map(),
): Record<string, SdkMcpEntry> {
  const out: Record<string, SdkMcpEntry> = {}
  for (const s of servers) {
    if (!s.enabled) continue
    if (s.name === KANNA_MCP_SERVER_NAME) continue
    if (s.transport === "stdio") {
      out[s.name] = {
        type: "stdio",
        command: s.command,
        args: s.args,
        env: s.env,
        ...(s.cwd ? { cwd: s.cwd } : {}),
      }
    } else {
      const bearer = oauthBearers.get(s.id)
      const headers = bearer ? { ...s.headers, Authorization: `Bearer ${bearer}` } : s.headers
      out[s.name] = {
        type: s.transport,
        url: s.url,
        headers,
      }
    }
  }
  return out
}


export function resolveSpawnPaths(
  chat: Pick<ChatRecord, "id" | "stackBindings">,
  fallbackLocalPath: string,
): { cwd: string; additionalDirectories: string[] } {
  if (!chat.stackBindings || chat.stackBindings.length === 0) {
    return { cwd: fallbackLocalPath, additionalDirectories: [] }
  }
  const primary = chat.stackBindings.find((b) => b.role === "primary")
  if (!primary) {
    throw new Error(`Chat ${chat.id} has stackBindings but no primary`)
  }
  const additionalDirectories = chat.stackBindings
    .filter((b) => b.role === "additional")
    .map((b) => b.worktreePath)
  return { cwd: primary.worktreePath, additionalDirectories }
}

export interface ChatCwdStore {
  getChat(chatId: string): Pick<ChatRecord, "id" | "projectId" | "stackBindings"> | null | undefined
  getProject(projectId: string): { localPath: string } | null | undefined
}

export function resolveChatCwd(store: ChatCwdStore, chatId: string): string | undefined {
  const chat = store.getChat(chatId)
  if (!chat) return undefined
  const project = store.getProject(chat.projectId)
  if (!project) return undefined
  return resolveSpawnPaths(chat, project.localPath).cwd
}

export function resolveBoundProjects(
  chat: Pick<ChatRecord, "stackBindings">,
  lookupProject: (projectId: string) => { title: string; active: boolean } | undefined,
): ResolvedProjectBinding[] {
  if (!chat.stackBindings || chat.stackBindings.length === 0) return []
  return chat.stackBindings.map((b) => {
    const project = lookupProject(b.projectId)
    return {
      projectId: b.projectId,
      projectTitle: project?.title ?? "(missing)",
      worktreePath: b.worktreePath,
      role: b.role,
      projectStatus: project?.active === true ? "active" : "missing",
    }
  })
}

export function resolveChatHarness(
  chat: Pick<ChatRecord, "projectId" | "stackBindings">,
  lookupProject: (projectId: string) => { harness?: HarnessProfile } | undefined,
): HarnessProfile {
  const own = harnessOf(lookupProject(chat.projectId))
  if (own.boundary === "workspace") return own
  const confining = (chat.stackBindings ?? [])
    .map((binding) => harnessOf(lookupProject(binding.projectId)))
    .find((profile) => profile.boundary === "workspace")
  if (!confining) return own
  return { ...own, boundary: "workspace", network: confining.network, allowedDomains: confining.allowedDomains }
}

export function resolveProjectInstructions(
  chat: Pick<ChatRecord, "projectId" | "stackBindings">,
  lookupProject: (projectId: string) => { title: string; instructions?: string } | undefined,
): ProjectInstructionBlock[] {
  const projectIds = chat.stackBindings && chat.stackBindings.length > 0
    ? chat.stackBindings.map((b) => b.projectId)
    : [chat.projectId]

  const blocks: ProjectInstructionBlock[] = []
  for (const projectId of projectIds) {
    const project = lookupProject(projectId)
    const instructions = project?.instructions?.trim()
    if (!project || !instructions) continue
    blocks.push({ projectId, projectTitle: project.title, instructions })
  }
  return blocks
}


const CLAUDE_CODE_TOOL_PRESET = { type: "preset", preset: "claude_code" } as const

const TOOLS_THE_PRESET_LEAVES_OUT = ["Grep", "Glob", ...CLAUDE_TASK_TOOL_NAMES]

const CLI_TOOLS_KANNA_OWNS = [
  "CronCreate",
  "CronDelete",
  "CronList",
  "ScheduleWakeup",
  "PushNotification",
  "RemoteTrigger",
  "SendToProject",
  "SendToProjectContext",
  "ListAgents",
] as const

const TOOLS_THE_PATH_GUARD_CANNOT_SEE = ["LSP", "Monitor"] as const

export type ClaudeToolOptions = {
  tools: string[] | typeof CLAUDE_CODE_TOOL_PRESET
  allowedTools?: string[]
  disallowedTools?: string[]
}

export function claudeToolOptions(args: { pathConfined: boolean; loopBlocked: readonly string[] }): ClaudeToolOptions {
  return {
    tools: CLAUDE_CODE_TOOL_PRESET,
    allowedTools: [...TOOLS_THE_PRESET_LEAVES_OUT],
    disallowedTools: [
      ...CLI_TOOLS_KANNA_OWNS,
      ...(args.pathConfined ? TOOLS_THE_PATH_GUARD_CANNOT_SEE : []),
      ...args.loopBlocked,
    ],
  }
}


const TASK_NOTIFICATION_RESULT_MAX_CHARS = 4_000
const TASK_NOTIFICATION_RESULT_HEAD_CHARS = 1_000

export function exceedsTaskNotificationResult(body: string): boolean {
  return body.length > TASK_NOTIFICATION_RESULT_MAX_CHARS
}

export function trimTaskNotificationResult(body: string, fullResultPath: string | null = null): string {
  if (!exceedsTaskNotificationResult(body)) return body
  const tailChars = TASK_NOTIFICATION_RESULT_MAX_CHARS - TASK_NOTIFICATION_RESULT_HEAD_CHARS
  const dropped = body.length - TASK_NOTIFICATION_RESULT_MAX_CHARS
  return `${body.slice(0, TASK_NOTIFICATION_RESULT_HEAD_CHARS)}\n[... ${dropped} chars truncated${fullResultPath === null ? "" : `; full result: ${fullResultPath}`} ...]\n${body.slice(-tailChars)}`
}

export function buildTaskNotification(
  runId: string,
  outcome: BackgroundRunOutcome,
  opts: { includeResult: boolean; fullResultPath?: string | null },
): string {
  const status = outcome.status === "completed" ? "completed" : "failed"
  const ran = ranFor(outcome.durationMs)
  const summary = outcome.status === "completed"
    ? `Background subagent run ${runId} completed (${ran})`
    : `Background subagent run ${runId} failed (${outcome.errorCode}, ${ran}): ${outcome.errorMessage}`
  let resultSection = ""
  if (opts.includeResult) {
    const body = outcome.status === "completed" ? outcome.text : outcome.errorMessage
    const trimmed = trimTaskNotificationResult(body, opts.fullResultPath)
    if (trimmed) resultSection = `\n<result>${trimmed}</result>`
  }
  return `<task-notification>
<task-id>${runId}</task-id>
<status>${status}</status>
<summary>${summary}</summary>${resultSection}
</task-notification>`
}
