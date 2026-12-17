import {
  query,
  type HookCallbackMatcher,
  type Settings,
  type HookEvent,
  type HookInput,
  type HookJSONOutput,
  type PermissionMode,
  type SDKUserMessage,
  type SlashCommand,
} from "@anthropic-ai/claude-agent-sdk"
import type { CompactionTrigger } from "#shared/transcript-types.ts"
import { createKannaMcpServer, type KannaMcpArgs } from "./kanna-mcp"
import { KANNA_MCP_SERVER_NAME } from "#shared/tools.ts"
import { isBypassPermissionsAllowed } from "./claude-bypass-permissions.adapter"
import { homedir } from "node:os"
import type { UUID } from "node:crypto"
import type { McpServerConfig } from "#shared/types.ts"
import { KANNA_SYSTEM_PROMPT_BASE } from "#shared/kanna-system-prompt.ts"
import {
  buildCanUseTool,
  buildClaudeEnv,
  LOOP_BLOCKED_NATIVE_TOOLS,
  LOOP_BLOCKED_TOOL_MESSAGE,
} from "./claude-spawn-helpers"
import {
  buildUserMcpServers,
  claudeToolOptions,
} from "./claude-session-config"
import { toSdkEffort } from "./claude-prompt-helpers"
import {
  buildBoundaryGuardMatcher,
  claudeSandboxSettings,
  claudeWorkingDirectories,
  type BoundaryFs,
} from "./claude-boundary"
import type { HarnessBoundary } from "./harness-boundary"
import { boundaryFsAdapter } from "./claude-boundary-fs.adapter"
import { buildInboxGuardMatcher, type InboxToolPolicy } from "./claude-inbox-guard"
import { withAdditionalDirectoryMemory, withChatTaskList, withStartupFailureResults } from "./claude-spawn-helpers"
import type { SdkEndpointEnv } from "./sdk-endpoint"
import { AsyncMessageQueue, toClaudeMessageStream, type ClaudeQueryPort } from "./claude-sdk-queue"
import { createClaudeHarnessStream } from "./claude-harness-stream"
import { parseConfiguredContextWindowFromModelId } from "./claude-usage-math"
import { log } from "#shared/log.ts"
import { toError } from "#shared/errors.ts"
import type { ClaudeSessionHandle, HarnessToolRequest } from "./harness-types"
import type { ToolCallbackService } from "./tool-callback"
import type { ChatPermissionPolicy } from "#shared/permission-policy.ts"
import type { ModelPrice } from "#shared/token-pricing.ts"
import type { JsonValue } from "#shared/json.ts"

export const CLAUDE_CODE_MODE_SETTINGS = {
  env: { CLAUDE_CODE_EXPERIMENTAL_CODE_MODE: "1" },
}

function claudeFlagSettings(codeMode: boolean, autoCompactWindow: number | undefined, boundarySettings: Settings | null) {
  if (!codeMode && autoCompactWindow === undefined && boundarySettings === null) return {}
  return {
    settings: {
      ...(codeMode ? CLAUDE_CODE_MODE_SETTINGS : {}),
      ...(autoCompactWindow !== undefined ? { autoCompactWindow } : {}),
      ...boundarySettings,
    },
  }
}

function claudePermissionMode(planMode: boolean, bypassAllowed: boolean): PermissionMode {
  if (planMode) return "plan"
  return bypassAllowed ? "bypassPermissions" : "acceptEdits"
}

export interface CompactionEvent {
  phase: "pre" | "post"
  chatId: string
  sessionId: string
  trigger?: CompactionTrigger
  summary?: string
}

function compactionTriggerOf(value: string | undefined): CompactionTrigger | undefined {
  return value === "auto" || value === "manual" ? value : undefined
}

function buildCompactionHooks(
  chatId: string,
  onCompaction: (event: CompactionEvent) => void,
): Partial<Record<HookEvent, HookCallbackMatcher[]>> {
  const observe = (phase: "pre" | "post") => async (input: HookInput): Promise<HookJSONOutput> => {
    if (input.agent_id !== undefined) return {}
    const trigger = "trigger" in input ? compactionTriggerOf(input.trigger) : undefined
    const summary = "compact_summary" in input && typeof input.compact_summary === "string"
      ? input.compact_summary
      : undefined
    try {
      onCompaction({
        phase,
        chatId,
        sessionId: input.session_id,
        ...(trigger !== undefined ? { trigger } : {}),
        ...(summary !== undefined ? { summary } : {}),
      })
    } catch (error) {
      log.warn("[kanna/claude] onCompaction observer failed", String(error))
    }
    return {}
  }
  return {
    PreCompact: [{ hooks: [observe("pre")] }],
    PostCompact: [{ hooks: [observe("post")] }],
  }
}

function buildLoopGuardMatcher(isLoopArmed: () => boolean, blockedTools: readonly string[]): HookCallbackMatcher {
  const guard = async (input: HookInput): Promise<HookJSONOutput> => {
    if (input.hook_event_name !== "PreToolUse") return {}
    if (!blockedTools.includes(input.tool_name) || !isLoopArmed()) return {}
    return {
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: `${input.tool_name} ${LOOP_BLOCKED_TOOL_MESSAGE}`,
      },
    }
  }
  return { hooks: [guard] }
}

function buildSessionHooks(
  args: {
    boundaryGuard?: HookCallbackMatcher
    chatId?: string
    onCompaction?: (event: CompactionEvent) => void
    isLoopArmed?: () => boolean
    inboxToolPolicy?: () => InboxToolPolicy | null
  },
  blockedTools: readonly string[],
): Partial<Record<HookEvent, HookCallbackMatcher[]>> | undefined {
  const preToolUse: HookCallbackMatcher[] = [
    ...(args.boundaryGuard ? [args.boundaryGuard] : []),
    ...(args.isLoopArmed ? [buildLoopGuardMatcher(args.isLoopArmed, blockedTools)] : []),
    ...(args.inboxToolPolicy ? [buildInboxGuardMatcher(args.inboxToolPolicy)] : []),
  ]
  const hooks = {
    ...(args.onCompaction && args.chatId ? buildCompactionHooks(args.chatId, args.onCompaction) : {}),
    ...(preToolUse.length > 0 ? { PreToolUse: preToolUse } : {}),
  }
  return Object.keys(hooks).length > 0 ? hooks : undefined
}

export type StartClaudeSessionDeps = {
  readonly query: ClaudeQueryPort
  readonly isBypassPermissionsAllowed: () => boolean
  readonly buildCanUseTool: typeof buildCanUseTool
  readonly buildClaudeEnv: typeof buildClaudeEnv
  readonly loopBlockedNativeTools: readonly string[]
  readonly AsyncMessageQueueCtor: { new <T>(): { push(value: T): void; close(): void } & AsyncIterable<T> }
  readonly toClaudeMessageStream: typeof toClaudeMessageStream
  readonly createClaudeHarnessStream: typeof createClaudeHarnessStream
  readonly parseConfiguredContextWindowFromModelId: typeof parseConfiguredContextWindowFromModelId
  readonly buildUserMcpServers: typeof buildUserMcpServers
  readonly boundaryFs: BoundaryFs
}

export function buildStartClaudeSessionDeps(): StartClaudeSessionDeps {
  return {
    query,
    isBypassPermissionsAllowed,
    buildCanUseTool,
    buildClaudeEnv,
    loopBlockedNativeTools: LOOP_BLOCKED_NATIVE_TOOLS,
    AsyncMessageQueueCtor: AsyncMessageQueue,
    toClaudeMessageStream,
    createClaudeHarnessStream,
    parseConfiguredContextWindowFromModelId,
    buildUserMcpServers,
    boundaryFs: boundaryFsAdapter,
  }
}

export type KannaMcpCapabilities = Omit<
  KannaMcpArgs,
  "projectId" | "localPath" | "chatId" | "sessionId" | "toolCallback" | "chatPolicy" | "restrictedAllowedPaths" | "parseMermaid"
>

export interface StartClaudeSessionArgs {
  projectId: string
  localPath: string
  model: string
  effort?: string
  planMode: boolean
  codeMode: boolean
  autoCompactWindow?: number
  sessionToken: string | null
  forkSession: boolean
  oauthToken: string | null
  oauthBaseUrl?: string | null
  endpoint?: SdkEndpointEnv | null
  additionalDirectories?: string[]
  chatId?: string
  onToolRequest: (request: HarnessToolRequest) => Promise<JsonValue>
  systemPromptAppend?: string
  initialPrompt?: string
  toolCallback?: ToolCallbackService
  chatPolicy?: ChatPermissionPolicy
  customMcpServers?: readonly McpServerConfig[]
  oauthBearers?: ReadonlyMap<string, string>
  restrictedAllowedPaths?: string[]
  boundary?: HarnessBoundary
  kannaMcp?: KannaMcpCapabilities
  isLoopArmed?: () => boolean
  inboxToolPolicy?: () => InboxToolPolicy | null
  maxTurns?: number
  keepAlive?: boolean
  turnPrice?: ModelPrice | null
  costBaselineUsd?: number
  contextWindowOverride?: number
  onCompaction?: (event: CompactionEvent) => void
  streamLiveBlocks?: boolean
  onCliCommands?: (commands: SlashCommand[]) => void
}

export async function startClaudeSession(
  args: StartClaudeSessionArgs,
  _deps: StartClaudeSessionDeps = buildStartClaudeSessionDeps(),
): Promise<ClaudeSessionHandle> {
  const canUseTool = _deps.buildCanUseTool({ onToolRequest: args.onToolRequest })

  const promptQueue = new _deps.AsyncMessageQueueCtor<SDKUserMessage>()
  const { boundary } = args
  const sessionHooks = buildSessionHooks(
    { ...args, boundaryGuard: boundary ? buildBoundaryGuardMatcher(boundary, _deps.boundaryFs) : undefined },
    _deps.loopBlockedNativeTools,
  )
  const bypassAllowed = boundary === undefined && _deps.isBypassPermissionsAllowed()
  const workingDirectories = claudeWorkingDirectories(
    boundary,
    args.localPath,
    args.additionalDirectories ?? [],
    _deps.boundaryFs,
  )

  const kannaMcpServer = createKannaMcpServer({
    ...args.kannaMcp,
    projectId: args.projectId,
    localPath: args.localPath,
    chatId: args.chatId,
    sessionId: args.sessionToken ?? undefined,
    toolCallback: args.toolCallback,
    chatPolicy: args.chatPolicy,
    restrictedAllowedPaths: args.restrictedAllowedPaths,
  })
  const mcpServersWith = (oauthBearers: ReadonlyMap<string, string> | undefined) => ({
    [KANNA_MCP_SERVER_NAME]: kannaMcpServer,
    ..._deps.buildUserMcpServers(args.customMcpServers ?? [], oauthBearers),
  })

  const q = _deps.query({
    prompt: promptQueue,
    options: {
      cwd: args.localPath,
      ...(workingDirectories.additionalDirectories.length > 0
        ? { additionalDirectories: [...workingDirectories.additionalDirectories] }
        : {}),
      model: args.model,
      effort: toSdkEffort(args.effort),
      extraArgs: { "thinking-display": "summarized", "replay-user-messages": null },
      ...(args.streamLiveBlocks === true ? { includePartialMessages: true } : {}),
      resume: args.sessionToken ?? undefined,
      forkSession: args.forkSession,
      permissionMode: claudePermissionMode(args.planMode, bypassAllowed),
      ...(bypassAllowed ? { allowDangerouslySkipPermissions: true } : {}),
      ...(boundary ? { sandbox: claudeSandboxSettings(boundary, _deps.boundaryFs) } : {}),
      ...claudeFlagSettings(args.codeMode, args.autoCompactWindow, workingDirectories.settings),
      canUseTool,
      ...(sessionHooks ? { hooks: sessionHooks } : {}),
      ...(args.maxTurns !== undefined ? { maxTurns: args.maxTurns } : {}),
      ...claudeToolOptions({
        pathConfined: (args.restrictedAllowedPaths?.length ?? 0) > 0,
        loopBlocked: args.isLoopArmed?.() ? _deps.loopBlockedNativeTools : [],
      }),
      mcpServers: mcpServersWith(args.oauthBearers),
      mcpServersDelivery: "initialize",
      settingsDelivery: "initialize",
      systemPrompt: {
        type: "preset",
        preset: "claude_code",
        append: args.systemPromptAppend ?? KANNA_SYSTEM_PROMPT_BASE,
      },
      settingSources: ["user", "project", "local"],
      pathToClaudeCodeExecutable: process.env.CLAUDE_EXECUTABLE?.replace(/^~(?=\/|$)/, homedir()) || undefined,
      env: withStartupFailureResults(
        withAdditionalDirectoryMemory(
          withChatTaskList(
            _deps.buildClaudeEnv(
              process.env,
              args.oauthToken,
              args.endpoint ?? null,
              args.oauthBaseUrl,
            ),
            args.chatId,
          ),
          args.additionalDirectories,
        ),
        boundary !== undefined,
      ),
    },
  })

  const { onCliCommands } = args
  if (onCliCommands) {
    q.supportedCommands().then(onCliCommands).catch((error) => {
      log.warn("[kanna/claude] supportedCommands failed", toError(error).message)
    })
  }

  const injectUserPrompt = (promptId: string, content: string): boolean => {
    if (!isSdkUuid(promptId)) return false
    promptQueue.push({
      type: "user",
      message: { role: "user", content },
      parent_tool_use_id: null,
      session_id: args.sessionToken ?? "",
      uuid: promptId,
    })
    return true
  }

  const enqueueUserPrompt = (content: string) => {
    promptQueue.push({
      type: "user",
      message: { role: "user", content },
      parent_tool_use_id: null,
      session_id: args.sessionToken ?? "",
    })
  }

  if (args.initialPrompt != null) {
    promptQueue.push({
      type: "user",
      message: {
        role: "user",
        content: args.initialPrompt,
      },
      parent_tool_use_id: null,
      session_id: args.sessionToken ?? undefined,
    })
    if (!args.keepAlive) {
      promptQueue.close()
    }
  }

  const { sessionClosed, resolveSessionClosed } = makeSessionClosedSignal()

  return {
    provider: "claude",
    stream: _deps.createClaudeHarnessStream(_deps.toClaudeMessageStream(q, onCliCommands), {
      contextWindow: args.contextWindowOverride ?? _deps.parseConfiguredContextWindowFromModelId(args.model),
      autoCompactWindow: args.autoCompactWindow,
      readAutoCompactThreshold: async () => (await q.getContextUsage({ detail: "summary" })).autoCompactThreshold,
      turnPrice: args.turnPrice,
      costBaselineUsd: args.costBaselineUsd,
    }),
    getAccountInfo: async () => {
      try {
        return await q.accountInfo()
      } catch {
        return null
      }
    },
    interrupt: async () => {
      await q.interrupt()
    },
    sendPrompt: async (content: string) => {
      enqueueUserPrompt(content)
    },
    injectPrompt: injectUserPrompt,
    setModel: async (model: string) => {
      await q.setModel(model)
    },
    setEffort: async (effort: string | undefined) => {
      await q.applyFlagSettings({ effortLevel: toSdkEffort(effort) ?? null })
    },
    setPermissionMode: async (planMode: boolean) => {
      await q.setPermissionMode(claudePermissionMode(planMode, bypassAllowed))
    },
    setMcpBearers: async (oauthBearers: ReadonlyMap<string, string>) => {
      const { errors } = await q.setMcpServers(mcpServersWith(oauthBearers))
      const failed = Object.entries(errors).map(([name, message]) => `${name} (${message})`)
      if (failed.length > 0) throw new Error(`Claude Code could not reconnect ${failed.join(", ")}`)
    },
    ...(args.keepAlive ? {
      pushChannelPrompt: async (content: string) => {
        enqueueUserPrompt(content)
      },
    } : {}),
    close: () => {
      promptQueue.close()
      q.close()
      resolveSessionClosed()
    },
    closed: sessionClosed,
  }
}

const SDK_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function isSdkUuid(value: string): value is UUID {
  return SDK_UUID.test(value)
}

function makeSessionClosedSignal(): { sessionClosed: Promise<void>; resolveSessionClosed: () => void } {
  let resolveSessionClosed!: () => void
  const sessionClosed = new Promise<void>((resolve) => { resolveSessionClosed = resolve })
  return { sessionClosed, resolveSessionClosed }
}
