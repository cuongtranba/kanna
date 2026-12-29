import type { RunVariables } from "#shared/run-environments/settings.ts"
import { servesNextTurn, variablesKeyOf } from "#server/stdio-session-reuse.ts"
import { randomUUID } from "node:crypto"
import { resolveModelPrice } from "#shared/token-pricing.ts"
import { DEFAULT_CODEX_CHAT_MODEL } from "#shared/provider-model-types.ts"
import { defaultSpawnCodexAppServer } from "#server/codex-spawn.adapter.ts"
import { createInterface } from "node:readline"
import type { StdioProcess } from "#server/stdio-process.ts"
import type {
  CodexReasoningEffort,
  ServiceTier,
  TranscriptEntry,
} from "#shared/types.ts"
import { relocateExternalFileIntoProject } from "#server/projectFileRelocation.adapter.ts"
import type { HarnessEvent, HarnessToolRequest, HarnessTurn } from "#server/harness-types.ts"
import {
  type ContextCompactedNotification,
  type CodexRequestId,
  type InitializeParams,
  type ItemCompletedNotification,
  type ItemStartedNotification,
  type JsonRpcResponse,
  type PlanDeltaNotification,
  type ServerNotification,
  type ServerRequest,
  type ThreadResumeParams,
  type ThreadForkParams,
  type ThreadPolicyParams,
  type ThreadStartParams,
  type ThreadTokenUsageUpdatedNotification,
  type ToolRequestUserInputQuestion,
  type ToolRequestUserInputResponse,
  type TurnPlanUpdatedNotification,
  type TurnCompletedNotification,
  type TurnInterruptParams,
  type TurnStartParams,
  type TurnSteerParams,
  isJsonRpcRequest,
  isJsonRpcResponse,
  isServerNotification,
  isServerRequest,
} from "#server/codex-app-server-protocol.ts"
import { safeJsonParse } from "#shared/json.ts"
import { AsyncQueue } from "#server/async-queue.ts"
import type { PendingTurn } from "#server/codex-pending-turn.ts"
import { CodexLiveBlocks } from "#server/codex-live-block.ts"
import { timestamped } from "#shared/transcript-entry.ts"
import { toError } from "#shared/errors.ts"
import type { JsonObject, JsonValue } from "#shared/json.ts"
import { log } from "#shared/log.ts"
import type { CustomMcpServerGrant, ResolveCustomMcpServers } from "#server/claude-session-config-helpers.ts"
import { type CodexErrorInfo } from "#shared/codex-error-classification.ts"
import {
  type TranslationContext,
  buildResultEntry,
  codexSystemInitEntry,
  normalizeCodexTokenUsage,
  renderPlanMarkdownFromSteps,
  todoToolCall,
  toAskUserQuestionItems,
  translateItemToToolCalls,
  translateItemToToolResults,
  webSearchQuery,
  DEFERRED_DYNAMIC_TOOLS,
} from "#server/codex-transcript-translator.ts"
import { toAskUserQuestionRawInput, toToolRequestUserInputResponse } from "#server/codex-tool-payloads.ts"
import { answersFor, codexApprovalDecision, codexApprovalQuestion, codexBoundaryKey, codexThreadPolicy, codexTurnPolicy, type CodexApprovalAsk, type CodexApprovalDecision } from "#server/codex-boundary.ts"
import { answerApprovalRequest, refuseUnknownServerRequest } from "#server/codex-approval-request.ts"
import type { HarnessBoundary } from "#server/harness-boundary.ts"
import { answerDynamicToolCall, type CodexKannaTools } from "#server/codex-dynamic-tool-call.ts"
import { decodeNestedId, type CodexRequestParams, type OutgoingCodexMessage, isRecoverableResumeError } from "#server/codex-app-server-decode.ts"
import { CodexRateLimits } from "#server/codex-rate-limits.ts"
export { normalizeCodexTokenUsage } from "#server/codex-transcript-translator.ts"

export type SpawnCodexAppServer = (cwd: string, variables: RunVariables) => StdioProcess

const CODEX_THREAD_CONFIG: JsonObject = { "tools.update_plan": { enabled: true } }

const KANNA_THREAD_PERSISTENCE = { persistExtendedHistory: false } as const

const NO_CUSTOM_MCP_SERVERS: CustomMcpServerGrant = { servers: [], usableUntil: null }

function codexMcpServerEntries(grant: CustomMcpServerGrant): JsonObject {
  const entries: [string, JsonObject][] = []
  const skipped: string[] = []
  for (const server of grant.servers) {
    if (server.transport === "stdio") {
      entries.push([`mcp_servers.${server.name}`, {
        command: server.command,
        args: server.args,
        env: server.env,
        ...(server.cwd ? { cwd: server.cwd } : {}),
      }])
    } else if (server.transport === "http") {
      entries.push([`mcp_servers.${server.name}`, { url: server.url, http_headers: server.headers }])
    } else {
      skipped.push(server.name)
    }
  }
  if (skipped.length > 0) {
    log.warn("[kanna/codex] custom MCP servers skipped, Codex supports only stdio and http:", skipped.join(", "))
  }
  return Object.fromEntries(entries)
}

const QUICK_SERVICE_TIER = "fast"

interface PendingRequest<TResult> {
  method: string
  resolve: (value: TResult) => void
  reject: (error: Error) => void
}

interface SessionContext {
  chatId: string
  scope: CodexSessionScope
  cwd: string
  variablesKey: string
  projectId: string | null
  child: StdioProcess
  pendingRequests: Map<CodexRequestId, PendingRequest<JsonValue>>
  pendingTurn: PendingTurn | null
  sessionToken: string | null
  mcpUsableUntil: number | null
  boundary: HarnessBoundary | undefined
  stderrLines: string[]
  closed: boolean
  rateLimits: CodexRateLimits
}

export type CodexSessionScope = "main" | `sub:${string}`

export interface StartCodexSessionArgs {
  chatId: string
  scope?: CodexSessionScope
  cwd: string
  projectId?: string | null
  model: string
  serviceTier?: ServiceTier
  sessionToken: string | null
  pendingForkSessionToken?: string | null
  developerInstructions?: string
  boundary?: HarnessBoundary
}

export interface StartCodexTurnArgs {
  chatId: string
  scope?: CodexSessionScope
  model: string
  effort?: CodexReasoningEffort
  serviceTier?: ServiceTier
  content: string
  planMode: boolean
  outputSchema?: JsonObject
  onToolRequest: (request: HarnessToolRequest) => Promise<JsonValue>
  onApprovalRequest?: PendingTurn["onApprovalRequest"]
}

export interface GenerateStructuredArgs {
  cwd: string
  prompt: string
  outputSchema?: JsonObject
  model?: string
  effort?: CodexReasoningEffort
  serviceTier?: ServiceTier
}

function notificationThreadId(notification: ServerNotification): string | null {
  if (notification.method === "thread/started") return notification.params.thread.id
  return "threadId" in notification.params ? notification.params.threadId ?? null : null
}

export class CodexAppServerManager {
  private readonly sessions = new Map<string, SessionContext>()
  private readonly spawnProcess: SpawnCodexAppServer
  private readonly kannaTools: CodexKannaTools | undefined
  private readonly resolveCustomMcpServers: ResolveCustomMcpServers | undefined
  private readonly getRunVariables: () => RunVariables
  private readonly now: () => number

  private static keyFor(chatId: string, scope: CodexSessionScope = "main"): string {
    if (scope === "sub:") {
      throw new Error(`Invalid CodexSessionScope: empty sub-id (got "sub:")`)
    }
    return `${chatId}::${scope}`
  }

  constructor(
    args: {
      spawnProcess?: SpawnCodexAppServer
      kannaTools?: CodexKannaTools
      resolveCustomMcpServers?: ResolveCustomMcpServers
      getRunVariables?: () => RunVariables
      now?: () => number
    } = {},
  ) {
    this.spawnProcess = args.spawnProcess ?? defaultSpawnCodexAppServer
    this.kannaTools = args.kannaTools
    this.resolveCustomMcpServers = args.resolveCustomMcpServers
    this.getRunVariables = args.getRunVariables ?? (() => ({}))
    this.now = args.now ?? Date.now
  }

  get offersKannaTools(): boolean {
    return this.kannaTools !== undefined
  }

  async startSession(args: StartCodexSessionArgs) {
    const scope: CodexSessionScope = args.scope ?? "main"
    const key = CodexAppServerManager.keyFor(args.chatId, scope)
    const existing = this.sessions.get(key)
    const variables = this.getRunVariables()
    if (
      existing
      && servesNextTurn(existing, { cwd: args.cwd, variables }, this.now())
      && codexBoundaryKey(existing.boundary) === codexBoundaryKey(args.boundary)
      && !args.pendingForkSessionToken
    ) {
      return
    }

    if (existing) {
      this.stopSession(args.chatId, scope)
    }

    const child = this.spawnProcess(args.cwd, variables)
    const context: SessionContext = {
      chatId: args.chatId,
      scope,
      cwd: args.cwd,
      variablesKey: variablesKeyOf(variables),
      projectId: args.projectId ?? null,
      child,
      pendingRequests: new Map(),
      pendingTurn: null,
      sessionToken: null,
      mcpUsableUntil: null,
      boundary: args.boundary,
      stderrLines: [],
      closed: false,
      rateLimits: new CodexRateLimits((method) => this.sendRequest(context, method)),
    }
    this.sessions.set(key, context)
    this.attachListeners(context)

    await this.sendRequest(context, "initialize", {
      clientInfo: {
        name: "kanna_desktop",
        title: "Kanna",
        version: "0.1.0",
      },
      capabilities: {
        experimentalApi: true,
      },
    } satisfies InitializeParams)
    this.writeMessage(context, {
      method: "initialized",
    })

    const customMcp = this.resolveCustomMcpServers ? await this.resolveCustomMcpServers() : NO_CUSTOM_MCP_SERVERS
    context.mcpUsableUntil = customMcp.usableUntil
    const sharedThreadParams = {
      ...KANNA_THREAD_PERSISTENCE,
      ...codexThreadPolicy(args.boundary),
      config: { ...CODEX_THREAD_CONFIG, ...codexMcpServerEntries(customMcp) },
      model: args.model,
      cwd: args.cwd,
      serviceTier: args.serviceTier,
      developerInstructions: args.developerInstructions?.trim() || null,
    } satisfies ThreadPolicyParams

    const threadParams = {
      ...sharedThreadParams,
      experimentalRawEvents: false,
      ...(scope === "main" && this.kannaTools ? { dynamicTools: this.kannaTools.specs } : {}),
    } satisfies ThreadStartParams

    let threadId: string
    if (args.pendingForkSessionToken) {
      threadId = await this.requestThreadId(context, "thread/fork", {
        ...sharedThreadParams,
        threadId: args.pendingForkSessionToken,
      } satisfies ThreadForkParams)
    } else if (args.sessionToken) {
      try {
        threadId = await this.requestThreadId(context, "thread/resume", {
          ...sharedThreadParams,
          threadId: args.sessionToken,
        } satisfies ThreadResumeParams)
      } catch (error) {
        if (!isRecoverableResumeError(toError(error))) {
          this.stopSession(args.chatId, scope)
          throw error
        }
        threadId = await this.requestThreadId(context, "thread/start", threadParams)
      }
    } else {
      threadId = await this.requestThreadId(context, "thread/start", threadParams)
    }

    context.sessionToken = threadId
    return context.sessionToken
  }

  async startTurn(args: StartCodexTurnArgs): Promise<HarnessTurn> {
    const scope: CodexSessionScope = args.scope ?? "main"
    const context = this.requireSession(args.chatId, scope)
    if (context.pendingTurn) {
      throw new Error("Codex turn is already running")
    }

    const queue = new AsyncQueue<HarnessEvent>()
    if (context.sessionToken) {
      queue.push({ type: "session_token", sessionToken: context.sessionToken })
    }
    queue.push({ type: "transcript", entry: codexSystemInitEntry(args.model) })

    const pendingTurn: PendingTurn = {
      turnId: null,
      model: args.model,
      planMode: args.planMode,
      queue,
      startedToolIds: new Set(),
      handledDynamicToolIds: new Set(),
      latestPlanExplanation: null,
      latestPlanSteps: [],
      latestPlanText: null,
      planTextByItemId: new Map(),
      liveBlocks: new CodexLiveBlocks((block) => queue.push({ type: "live", block })),
      todoSequence: 0,
      pendingWebSearchResultToolId: null,
      onToolRequest: args.onToolRequest,
      onApprovalRequest: args.onApprovalRequest,
    }
    context.pendingTurn = pendingTurn

    try {
      const turnId = decodeNestedId("turn/start", await this.sendRequest(context, "turn/start", {
        threadId: context.sessionToken ?? "",
        input: [
          {
            type: "text",
            text: args.content,
            text_elements: [],
          },
        ],
        ...codexTurnPolicy(context.boundary),
        model: args.model,
        effort: args.effort,
        serviceTier: args.serviceTier,
        ...(args.outputSchema ? { outputSchema: args.outputSchema } : {}),
      } satisfies TurnStartParams), "turn")
      if (context.pendingTurn) {
        context.pendingTurn.turnId = turnId
      } else {
        pendingTurn.turnId = turnId
      }
    } catch (error) {
      this.settleTurn(context, pendingTurn)
      throw error
    }

    return {
      provider: "codex",
      stream: queue,
      interrupt: async () => {
        const pendingTurn = context.pendingTurn
        if (!pendingTurn) return

        this.settleTurn(context, pendingTurn)

        if (!pendingTurn.turnId || !context.sessionToken) return

        await this.sendRequest(context, "turn/interrupt", {
          threadId: context.sessionToken,
          turnId: pendingTurn.turnId,
        } satisfies TurnInterruptParams)
      },
      close: () => {},
    }
  }

  async steerTurn(chatId: string, text: string, clientUserMessageId: string): Promise<boolean> {
    const context = this.sessions.get(CodexAppServerManager.keyFor(chatId, "main"))
    const turnId = context?.pendingTurn?.turnId
    if (!context || !turnId || !context.sessionToken) return false
    try {
      await this.sendRequest(context, "turn/steer", {
        threadId: context.sessionToken,
        expectedTurnId: turnId,
        input: [{ type: "text", text, text_elements: [] }],
        clientUserMessageId,
      } satisfies TurnSteerParams)
      return true
    } catch {
      return false
    }
  }

  async generateStructured(args: GenerateStructuredArgs): Promise<string | null> {
    const chatId = `quick-${randomUUID()}`
    let turn: HarnessTurn | null = null
    let assistantText = ""
    let resultText = ""

    const model = args.model ?? DEFAULT_CODEX_CHAT_MODEL
    const serviceTier = args.serviceTier ?? QUICK_SERVICE_TIER

    try {
      await this.startSession({
        chatId,
        cwd: args.cwd,
        model,
        serviceTier,
        sessionToken: null,
      })

      turn = await this.startTurn({
        chatId,
        model,
        effort: args.effort,
        serviceTier,
        content: args.prompt,
        planMode: false,
        outputSchema: args.outputSchema,
        onToolRequest: async () => ({}),
      })

      for await (const event of turn.stream) {
        switch (event.type) {
          case "session_token": break
          case "rate_limit": break
          case "live": break
          case "prompt_delivered": break
          case "cli_capabilities": break
          case "transcript": {
            if (event.entry.kind === "assistant_text") {
              assistantText += assistantText ? `\n${event.entry.text}` : event.entry.text
            }
            if (event.entry.kind === "result" && !event.entry.isError && event.entry.result.trim()) {
              resultText = event.entry.result
            }
            break
          }
          default: {
            const _never: never = event
            void _never
          }
        }
      }

      const candidate = assistantText.trim() || resultText.trim()
      return candidate || null
    } finally {
      turn?.close()
      this.stopSession(chatId)
    }
  }

  stopSession(chatId: string, scope: CodexSessionScope = "main") {
    const key = CodexAppServerManager.keyFor(chatId, scope)
    const context = this.sessions.get(key)
    if (!context) return
    context.closed = true
    context.pendingTurn?.queue.finish()
    this.sessions.delete(key)
    try {
      context.child.kill("SIGKILL")
    } catch {
    }
  }

  stopAll() {
    const contexts = Array.from(this.sessions.values())
    for (const ctx of contexts) {
      this.stopSession(ctx.chatId, ctx.scope)
    }
  }

  activeSessionCount(): number {
    return this.sessions.size
  }

  hasSession(chatId: string, scope: CodexSessionScope = "main"): boolean {
    return this.sessions.has(CodexAppServerManager.keyFor(chatId, scope))
  }

  private requireSession(chatId: string, scope: CodexSessionScope = "main"): SessionContext {
    const key = CodexAppServerManager.keyFor(chatId, scope)
    const context = this.sessions.get(key)
    if (!context || context.closed) {
      throw new Error(`Codex session ${key} is not running`)
    }
    return context
  }

  private buildTranslationContext(context: SessionContext): TranslationContext {
    return {
      projectId: context.projectId,
      cwd: context.cwd,
      relocate: (path) => relocateExternalFileIntoProject(path, context.cwd).relativePath,
    }
  }

  private attachListeners(context: SessionContext) {
    const lines = createInterface({ input: context.child.stdout })
    void (async () => {
      for await (const line of lines) {
        const parsed = safeJsonParse(line)
        if (!parsed) continue

        if (isJsonRpcResponse(parsed)) {
          this.handleResponse(context, parsed)
          continue
        }

        if (isServerRequest(parsed)) {
          void this.handleServerRequest(context, parsed)
          continue
        }

        if (isJsonRpcRequest(parsed)) {
          this.writeMessage(context, refuseUnknownServerRequest(parsed))
          continue
        }

        if (isServerNotification(parsed)) {
          void this.handleNotification(context, parsed)
        }
      }
    })()

    const stderr = createInterface({ input: context.child.stderr })
    void (async () => {
      for await (const line of stderr) {
        if (line.trim()) {
          context.stderrLines.push(line.trim())
        }
      }
    })()

    context.child.on("error", (error) => {
      this.failContext(context, error.message)
    })

    context.child.on("close", (code) => {
      if (context.closed) return
      queueMicrotask(() => {
        if (context.closed) return
        const message = context.stderrLines.at(-1) || `Codex app-server exited with code ${code ?? 1}`
        this.failContext(context, message)
      })
    })
  }

  private handleResponse(context: SessionContext, response: JsonRpcResponse) {
    const pending = context.pendingRequests.get(response.id)
    if (!pending) return
    context.pendingRequests.delete(response.id)
    if (response.error) {
      pending.reject(new Error(`${pending.method} failed: ${response.error.message ?? "Unknown error"}`))
      return
    }
    pending.resolve(response.result ?? null)
  }

  private async handleServerRequest(context: SessionContext, request: ServerRequest) {
    const pendingTurn = context.pendingTurn
    if (!pendingTurn) {
      this.writeMessage(context, {
        id: request.id,
        error: {
          message: "No active turn",
        },
      })
      return
    }

    if (request.method === "item/tool/requestUserInput") {
      this.writeMessage(context, {
        id: request.id,
        result: await this.askUser(pendingTurn, request.params.itemId, request.params.questions),
      })
      return
    }

    if (request.method === "item/tool/call") {
      const result = await answerDynamicToolCall({
        request,
        turn: pendingTurn,
        chatId: context.chatId,
        isMainScope: context.scope === "main",
        kannaTools: this.kannaTools,
      })
      this.writeMessage(context, { id: request.id, result })
      return
    }

    const result = await answerApprovalRequest(request, (approval) => this.decideApproval(context, pendingTurn, approval))
    this.writeMessage(context, { id: request.id, result })
  }

  private async askUser(
    pendingTurn: PendingTurn,
    toolId: string,
    questions: ToolRequestUserInputQuestion[],
  ): Promise<ToolRequestUserInputResponse> {
    const toolRequest: HarnessToolRequest = {
      tool: {
        kind: "tool",
        toolKind: "ask_user_question",
        toolName: "AskUserQuestion",
        toolId,
        input: { questions: toAskUserQuestionItems({ questions }) },
        rawInput: toAskUserQuestionRawInput(questions),
      },
    }
    pendingTurn.queue.push({
      type: "transcript",
      entry: timestamped({
        kind: "tool_call",
        tool: toolRequest.tool,
      }),
    })
    return toToolRequestUserInputResponse(await pendingTurn.onToolRequest(toolRequest), questions)
  }

  private async decideApproval(
    context: SessionContext,
    pendingTurn: PendingTurn,
    request: Parameters<CodexApprovalAsk>[0],
  ): Promise<CodexApprovalDecision> {
    if (pendingTurn.onApprovalRequest) return await pendingTurn.onApprovalRequest(request)
    if (context.boundary === undefined) return "decline"
    const question = codexApprovalQuestion(request)
    const response = await this.askUser(pendingTurn, question.id, [question])
    return codexApprovalDecision(answersFor(response, question.id))
  }

  private async handleNotification(context: SessionContext, notification: ServerNotification) {
    if (context.rateLimits.observe(notification)) return
    const threadId = notificationThreadId(notification)
    if (context.sessionToken && threadId && threadId !== context.sessionToken) return

    if (notification.method === "thread/started") {
      context.sessionToken = notification.params.thread.id
      if (context.pendingTurn) {
        context.pendingTurn.queue.push({
          type: "session_token",
          sessionToken: notification.params.thread.id,
        })
      }
      return
    }

    const pendingTurn = context.pendingTurn
    if (!pendingTurn) return

    switch (notification.method) {
      case "thread/tokenUsage/updated":
        this.handleTokenUsageUpdated(pendingTurn, notification.params)
        return
      case "turn/plan/updated":
        this.handlePlanUpdated(pendingTurn, notification.params)
        return
      case "item/started":
        this.handleItemStarted(context, pendingTurn, notification.params)
        return
      case "item/completed":
        this.handleItemCompleted(context, pendingTurn, notification.params)
        return
      case "item/plan/delta":
        this.handlePlanDelta(pendingTurn, notification.params)
        return
      case "item/agentMessage/delta":
        pendingTurn.liveBlocks.text(notification.params.itemId, notification.params.delta)
        return
      case "item/commandExecution/outputDelta":
        pendingTurn.liveBlocks.output(notification.params.itemId, notification.params.delta)
        return
      case "item/mcpToolCall/progress":
        pendingTurn.liveBlocks.progress(notification.params.itemId, notification.params.message)
        return
      case "item/reasoning/summaryTextDelta":
        pendingTurn.liveBlocks.thinking(notification.params.itemId, notification.params.summaryIndex, notification.params.delta)
        return
      case "turn/completed":
        await this.handleTurnCompleted(context, notification.params)
        return
      case "thread/compacted":
        this.handleContextCompacted(pendingTurn, notification.params)
        return
      case "error":
        if (notification.params.willRetry === true) return
        await context.rateLimits.reportUsageLimit(pendingTurn.queue, notification.params.error.codexErrorInfo)
        this.failContext(context, notification.params.error.message, notification.params.error.codexErrorInfo)
        break
      default:
    }
  }

  private handleItemStarted(context: SessionContext, pendingTurn: PendingTurn, notification: ItemStartedNotification) {
    if (notification.item.type === "plan") {
      pendingTurn.planTextByItemId.set(notification.item.id, notification.item.text)
      pendingTurn.latestPlanText = notification.item.text
      return
    }

    if (
      notification.item.type === "commandExecution"
      || notification.item.type === "webSearch"
      || notification.item.type === "mcpToolCall"
      || notification.item.type === "dynamicToolCall"
      || notification.item.type === "collabAgentToolCall"
      || notification.item.type === "fileChange"
      || notification.item.type === "error"
    ) {
      if (pendingTurn.handledDynamicToolIds.has(notification.item.id)) {
        return
      }
      if (notification.item.type === "webSearch" && !webSearchQuery(notification.item)) {
        return
      }
    }

    if (notification.item.type === "dynamicToolCall" && DEFERRED_DYNAMIC_TOOLS.has(notification.item.tool)) {
      return
    }

    const entries = translateItemToToolCalls(notification.item, context.projectId)
    for (const entry of entries) {
      if (entry.kind === "tool_call") {
        pendingTurn.startedToolIds.add(entry.tool.toolId)
        pendingTurn.liveBlocks.track(entry.tool.toolId, entry.tool.toolName)
      }
      pendingTurn.queue.push({ type: "transcript", entry })
    }
  }

  private handleItemCompleted(context: SessionContext, pendingTurn: PendingTurn, notification: ItemCompletedNotification) {
    pendingTurn.liveBlocks.complete(notification.item.id)
    if (notification.item.type === "agentMessage") {
      if (!notification.item.text.trim()) {
        return
      }
      pendingTurn.queue.push({
        type: "transcript",
        entry: timestamped({
          kind: "assistant_text",
          text: notification.item.text,
        }),
      })
      if (pendingTurn.pendingWebSearchResultToolId && notification.item.text.trim()) {
        pendingTurn.queue.push({
          type: "transcript",
          entry: timestamped({
            kind: "tool_result",
            toolId: pendingTurn.pendingWebSearchResultToolId,
            content: notification.item.text,
          }),
        })
        pendingTurn.pendingWebSearchResultToolId = null
      }
      return
    }

    if (notification.item.type === "plan") {
      pendingTurn.planTextByItemId.set(notification.item.id, notification.item.text)
      pendingTurn.latestPlanText = notification.item.text
      return
    }

    if (pendingTurn.handledDynamicToolIds.has(notification.item.id)) {
      return
    }

    const startedEntries = translateItemToToolCalls(notification.item, context.projectId)
    for (const entry of startedEntries) {
      if (entry.kind !== "tool_call") {
        continue
      }
      if (pendingTurn.startedToolIds.has(entry.tool.toolId)) {
        continue
      }
      pendingTurn.startedToolIds.add(entry.tool.toolId)
      pendingTurn.queue.push({ type: "transcript", entry })
    }

    const resultEntries = translateItemToToolResults(notification.item, this.buildTranslationContext(context))
    for (const entry of resultEntries) {
      pendingTurn.queue.push({ type: "transcript", entry })
      if (notification.item.type === "webSearch" && entry.kind === "tool_result" && !entry.isError) {
        pendingTurn.pendingWebSearchResultToolId = notification.item.id
      }
    }
  }

  private handlePlanUpdated(pendingTurn: PendingTurn, notification: TurnPlanUpdatedNotification) {
    pendingTurn.latestPlanExplanation = notification.explanation ?? null
    pendingTurn.latestPlanSteps = notification.plan
    if (notification.plan.length === 0) {
      return
    }
    pendingTurn.todoSequence += 1
    pendingTurn.queue.push({
      type: "transcript",
      entry: todoToolCall(
        `${notification.turnId}:todo-${pendingTurn.todoSequence}`,
        notification.plan
      ),
    })
  }

  private handlePlanDelta(pendingTurn: PendingTurn, notification: PlanDeltaNotification) {
    const current = pendingTurn.planTextByItemId.get(notification.itemId) ?? ""
    const next = `${current}${notification.delta}`
    pendingTurn.planTextByItemId.set(notification.itemId, next)
    pendingTurn.latestPlanText = next
  }

  private handleContextCompacted(pendingTurn: PendingTurn, _notification: ContextCompactedNotification) {
    pendingTurn.queue.push({
      type: "transcript",
      entry: timestamped({ kind: "compact_boundary" }),
    })
  }

  private handleTokenUsageUpdated(
    pendingTurn: PendingTurn,
    notification: ThreadTokenUsageUpdatedNotification,
  ) {
    const usage = normalizeCodexTokenUsage(notification, () => resolveModelPrice(pendingTurn.model))
    if (!usage) {
      return
    }

    pendingTurn.lastUsageSnapshot = usage

    pendingTurn.queue.push({
      type: "transcript",
      entry: timestamped({
        kind: "context_window_updated",
        usage,
      }),
    })
  }

  private async handleTurnCompleted(context: SessionContext, notification: TurnCompletedNotification) {
    const pendingTurn = context.pendingTurn
    if (!pendingTurn) return
    const status = notification.turn.status
    const isCancelled = status === "interrupted"
    const isError = status === "failed"
    pendingTurn.pendingWebSearchResultToolId = null

    if (!isCancelled && !isError && pendingTurn.planMode) {
      const planText = pendingTurn.latestPlanText?.trim()
        || renderPlanMarkdownFromSteps(pendingTurn.latestPlanSteps).trim()

      if (planText) {
        pendingTurn.turnId = null
        const planSummary = pendingTurn.latestPlanExplanation ?? undefined
        const planRawInput: JsonObject = planSummary === undefined
          ? { plan: planText }
          : { plan: planText, summary: planSummary }
        const tool = {
          kind: "tool" as const,
          toolKind: "exit_plan_mode" as const,
          toolName: "ExitPlanMode",
          toolId: `${notification.turn.id}:exit-plan`,
          input: {
            plan: planText,
            summary: planSummary,
          },
          rawInput: planRawInput,
        }
        pendingTurn.queue.push({
          type: "transcript",
          entry: timestamped({
            kind: "tool_call",
            tool,
          }),
        })
        await pendingTurn.onToolRequest({ tool })
        this.settleTurn(context, pendingTurn)
        return
      }
    }

    let subtype: "cancelled" | "error" | "success"
    if (isCancelled) {
      subtype = "cancelled"
    } else if (isError) {
      subtype = "error"
    } else {
      subtype = "success"
    }
    await context.rateLimits.reportUsageLimit(pendingTurn.queue, notification.turn.error?.codexErrorInfo)
    this.settleTurn(
      context,
      pendingTurn,
      buildResultEntry(subtype, notification.turn.error?.message ?? "", notification.turn.error?.codexErrorInfo, pendingTurn.lastUsageSnapshot),
    )
  }

  private settleTurn(context: SessionContext, turn: PendingTurn, final?: TranscriptEntry) {
    if (final) turn.queue.push({ type: "transcript", entry: final })
    turn.queue.finish()
    if (context.pendingTurn === turn) context.pendingTurn = null
  }

  private async requestThreadId(
    context: SessionContext,
    method: "thread/start" | "thread/resume" | "thread/fork",
    params: ThreadStartParams | ThreadResumeParams | ThreadForkParams,
  ): Promise<string> {
    return decodeNestedId(method, await this.sendRequest(context, method, params), "thread")
  }

  private failContext(context: SessionContext, message: string, errorInfo?: CodexErrorInfo | null) {
    const pendingTurn = context.pendingTurn
    if (pendingTurn) {
      this.settleTurn(context, pendingTurn, buildResultEntry("error", message, errorInfo, pendingTurn.lastUsageSnapshot))
    }

    for (const pending of context.pendingRequests.values()) {
      pending.reject(new Error(message))
    }
    context.pendingRequests.clear()
    context.closed = true
  }

  private async sendRequest(context: SessionContext, method: string, params?: CodexRequestParams): Promise<JsonValue> {
    const id = randomUUID()
    const promise = new Promise<JsonValue>((resolve, reject) => {
      context.pendingRequests.set(id, {
        method,
        resolve,
        reject,
      })
    })
    this.writeMessage(context, {
      id,
      method,
      params,
    })
    return await promise
  }

  private writeMessage(context: SessionContext, message: OutgoingCodexMessage) {
    context.child.stdin.write(`${JSON.stringify(message)}\n`)
  }
}
