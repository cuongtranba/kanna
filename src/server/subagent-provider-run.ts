import { renderClaudeMemoryPromptSection } from "#shared/memory/prompt.ts"
import type { MemoryPromptAccess, MemoryPromptOptions } from "#shared/memory/prompt.ts"
import type { JsonValue } from "#shared/json.ts"
import type { HarnessEvent, HarnessToolRequest, HarnessTurn } from "#server/harness-types.ts"
import type { CodexAppServerManager } from "#server/codex-app-server.ts"
import type { AntigravityAcpManager } from "#server/antigravity-acp.ts"
import type {
  AgentProvider,
  CustomModelEntry,
  ProviderUsage,
  ResolvedProjectBinding,
  Subagent,
  TranscriptEntry,
} from "#shared/types.ts"
import {
  isAntigravityReasoningEffort,
  isEndpointProvider,
  normalizeClaudeContextWindow,
  resolveClaudeApiModelId,
} from "#shared/types.ts"
import { endpointEnvOf, type SdkEndpoint } from "#server/sdk-endpoint.ts"
import {
  buildCodexDeveloperInstructions,
  renderInstructionSections,
  renderBoundProjectsBlock,
  type KannaSystemPromptOptions,
} from "#shared/kanna-system-prompt.ts"
import type { ClaudeSessionHandle } from "#server/harness-types.ts"
import type { LiveTurnSource, ProviderRunStart } from "#server/subagent-orchestrator.ts"
import type { RunInjection } from "#server/subagent-run-injection.ts"
import type { StartClaudeSessionArgs } from "#server/claude-session-start.ts"
import { boundaryRefusal, type HarnessBoundary } from "#server/harness-boundary.ts"
import { log } from "#shared/log.ts"
import { unattendedFraming } from "#shared/harness-problem.ts"
import { subagentTimeLimitNotice } from "#shared/run-time.ts"
import { ToolCallMeter } from "#server/tool-call-meter.ts"

export type SubagentSessionArgs = Pick<
  StartClaudeSessionArgs,
  | "projectId"
  | "localPath"
  | "model"
  | "effort"
  | "planMode"
  | "sessionToken"
  | "forkSession"
  | "oauthToken"
  | "oauthBaseUrl"
  | "endpoint"
  | "contextWindowOverride"
  | "additionalDirectories"
  | "chatId"
  | "onToolRequest"
  | "systemPromptAppend"
  | "initialPrompt"
  | "restrictedAllowedPaths"
  | "keepAlive"
  | "maxTurns"
  | "boundary"
>

export interface BuildSubagentProviderRunArgs {
  subagent: Subagent
  chatId: string
  primer: string | null
  userInstruction: string | null
  runId: string
  abortSignal: AbortSignal
  cwd: string
  additionalDirectories?: string[]
  allowedPaths?: string[]
  boundary?: HarnessBoundary
  startClaudeSession: (args: SubagentSessionArgs) => Promise<ClaudeSessionHandle>
  codexManager: CodexAppServerManager
  antigravityManager: AntigravityAcpManager
  onToolRequest: (request: HarnessToolRequest) => Promise<JsonValue>
  authReady: (provider: AgentProvider) => Promise<boolean>
  pickOauthToken: () => { token: string; baseUrl?: string } | null
  resolveEndpoint?: (provider: AgentProvider, model: string) => Promise<SdkEndpoint | null>
  projectId: string
  customModels?: readonly CustomModelEntry[]
  globalPromptAppend?: string
  boundProjects?: ResolvedProjectBinding[]
  instructions?: Omit<KannaSystemPromptOptions, "boundProjects" | "globalPromptAppend">
  memoryPrompt?: (access: MemoryPromptAccess) => Promise<MemoryPromptOptions | undefined>
}

function subagentPromptOptions(args: BuildSubagentProviderRunArgs): KannaSystemPromptOptions {
  return {
    globalPromptAppend: args.globalPromptAppend,
    ...args.instructions,
    boundProjects: args.boundProjects,
  }
}

export function buildSubagentProviderRun(args: BuildSubagentProviderRunArgs): ProviderRunStart {
  return {
    provider: args.subagent.provider,
    model: args.subagent.model,
    systemPrompt: args.subagent.systemPrompt,
    preamble: args.primer,
    maxTurns: args.subagent.maxTurns,
    nativeMaxTurns: args.subagent.provider === "claude",
    authReady: async () => args.authReady(args.subagent.provider),
    async start(onChunk, onEntry, opts) {
      const runsOnClaudeSdk = args.subagent.provider === "claude" || isEndpointProvider(args.subagent.provider)
      const memory = await args.memoryPrompt?.(runsOnClaudeSdk ? "read" : "none")
      const run: BuildSubagentProviderRunArgs = { ...args, instructions: { ...args.instructions, memory } }
      const initialPrompt = composeInitialPrompt(args.subagent, args.primer, args.userInstruction, {
        background: opts?.background === true,
        stallLimitMs: opts?.stallLimitMs,
      })
      const keepAlive = Boolean(opts?.keepAlive) && args.subagent.provider === "claude"
      if (runsOnClaudeSdk) {
        const endpoint = await args.resolveEndpoint?.(args.subagent.provider, args.subagent.model) ?? null
        return runClaudeSubagent({ args: run, initialPrompt, onChunk, onEntry, keepAlive, endpoint, injection: opts?.injection })
      }
      if (args.subagent.provider === "antigravity") {
        return runAntigravitySubagent({ args: run, initialPrompt, onChunk, onEntry })
      }
      return runCodexSubagent({ args: run, initialPrompt, onChunk, onEntry })
    },
  }
}

export function composeSubagentSystemPrompt(
  subagentSystemPrompt: string,
  options: KannaSystemPromptOptions = {},
): string {
  const boundProjectsBlock = renderBoundProjectsBlock(options.boundProjects ?? [])
  const instructionSections = renderInstructionSections(options)
  return withSubagentRole(
    subagentSystemPrompt,
    instructionSections.join("\n"),
    boundProjectsBlock,
    options.memory ? renderClaudeMemoryPromptSection(options.memory) : "",
  )
}

function composeSubagentDeveloperInstructions(args: BuildSubagentProviderRunArgs): string {
  return withSubagentRole(
    args.subagent.systemPrompt,
    buildCodexDeveloperInstructions(subagentPromptOptions(args)) ?? "",
  )
}

function withSubagentRole(role: string, ...sections: string[]): string {
  return [role.trimEnd(), ...sections].filter((s) => s !== "").join("\n\n")
}

export function composeInitialPrompt(
  subagent: Subagent,
  primer: string | null,
  userInstruction: string | null,
  options: { background?: boolean; stallLimitMs?: number } = {},
): string {
  const notes = [
    options.background === true ? unattendedFraming("background_subagent", subagent.provider) : null,
    options.stallLimitMs === undefined ? null : subagentTimeLimitNotice(options.stallLimitMs),
  ].filter((note) => note !== null)
  return [...notes, composeInitialPromptBody(subagent, primer, userInstruction)].join("\n\n")
}

function composeInitialPromptBody(
  subagent: Subagent,
  primer: string | null,
  userInstruction: string | null,
): string {
  const instruction = userInstruction?.trim() ?? ""
  const primerText = primer?.trim() ?? ""
  if (instruction && primerText) {
    return `${primerText}\n\nUser asked: ${instruction}`
  }
  if (instruction) return `User asked: ${instruction}`
  if (primerText) return primerText
  return `(no prior context — proceed based on your system prompt and the @agent/${subagent.name} mention)`
}

function claudeSubagentModelId(args: BuildSubagentProviderRunArgs): string {
  const { model, provider, modelOptions } = args.subagent
  if (provider !== "claude") return model
  const requested = "contextWindow" in modelOptions ? modelOptions.contextWindow : undefined
  return resolveClaudeApiModelId(model, normalizeClaudeContextWindow(model, requested, args.customModels))
}

async function runClaudeSubagent(opts: {
  args: BuildSubagentProviderRunArgs
  initialPrompt: string
  onChunk: (chunk: string) => void
  onEntry: (entry: TranscriptEntry) => void
  keepAlive: boolean
  endpoint: SdkEndpoint | null
  injection: RunInjection | undefined
}): Promise<{ text: string; usage?: ProviderUsage; live?: LiveTurnSource }> {
  const { args, initialPrompt, onChunk, onEntry, keepAlive, endpoint } = opts
  const injection = keepAlive ? undefined : opts.injection
  const oauth = endpoint ? null : args.pickOauthToken()
  const session = await args.startClaudeSession({
    projectId: args.projectId,
    localPath: args.cwd,
    additionalDirectories: args.additionalDirectories,
    model: endpoint?.vendorModel ?? claudeSubagentModelId(args),
    effort: args.subagent.modelOptions?.reasoningEffort,
    planMode: false,
    sessionToken: null,
    forkSession: false,
    oauthToken: oauth?.token ?? null,
    oauthBaseUrl: oauth?.baseUrl ?? null,
    endpoint: endpointEnvOf(endpoint),
    contextWindowOverride: endpoint?.contextWindow ?? undefined,
    chatId: args.chatId,
    onToolRequest: args.onToolRequest,
    systemPromptAppend: composeSubagentSystemPrompt(args.subagent.systemPrompt, subagentPromptOptions(args)),
    initialPrompt,
    restrictedAllowedPaths: args.allowedPaths,
    boundary: args.boundary,
    keepAlive: keepAlive || injection !== undefined,
    maxTurns: args.subagent.maxTurns,
  })
  args.abortSignal.addEventListener("abort", () => { session.interrupt() }, { once: true })

  if (!keepAlive) {
    injection?.openTurn((promptId, text) => session.injectPrompt?.(promptId, text) ?? false, onEntry)
    try {
      return await drainHarnessTurn(session, onChunk, onEntry, args.subagent.provider, injection)
    } finally {
      injection?.closeTurn()
      session.close()
    }
  }

  const iterator = session.stream[Symbol.asyncIterator]()
  let first: { text: string; usage?: ProviderUsage; sawResult: boolean }
  try {
    first = await drainOneTurn(iterator, onChunk, onEntry, args.subagent.provider)
  } catch (err) {
    session.close()
    throw err
  }

  if (!session.pushChannelPrompt) {
    session.close()
    throw new Error(
      "keep-alive requires channel delivery (pushChannelPrompt missing) — cannot drive turn 2+",
    )
  }

  const pushChannelPrompt = session.pushChannelPrompt

  const live: LiveTurnSource = {
    async runTurn(prompt, oc, oe) {
      await pushChannelPrompt(prompt)
      const result = await drainOneTurn(iterator, oc, oe, args.subagent.provider)
      return { text: result.text, usage: result.usage }
    },
    async close() {
      try { session.close() } catch { }
    },
  }

  return { text: first.text, usage: first.usage, live }
}

async function runCodexSubagent(opts: {
  args: BuildSubagentProviderRunArgs
  initialPrompt: string
  onChunk: (chunk: string) => void
  onEntry: (entry: TranscriptEntry) => void
}): Promise<{ text: string; usage?: ProviderUsage }> {
  const { args, initialPrompt, onChunk, onEntry } = opts
  const scope = `sub:${args.runId}` as const
  args.abortSignal.addEventListener("abort", () => { args.codexManager.stopSession(args.chatId, scope) }, { once: true })
  await args.codexManager.startSession({
    chatId: args.chatId,
    scope,
    cwd: args.cwd,
    model: args.subagent.model,
    serviceTier: undefined,
    sessionToken: null,
    developerInstructions: composeSubagentDeveloperInstructions(args),
    ...(args.boundary ? { boundary: args.boundary } : {}),
  })
  try {
    const turn = await args.codexManager.startTurn({
      chatId: args.chatId,
      scope,
      content: initialPrompt,
      model: args.subagent.model,
      effort: args.subagent.modelOptions && "fastMode" in args.subagent.modelOptions
        ? args.subagent.modelOptions.reasoningEffort
        : undefined,
      serviceTier: undefined,
      planMode: false,
      onToolRequest: args.onToolRequest,
    })
    return await drainHarnessTurn(turn, onChunk, onEntry, args.subagent.provider)
  } finally {
    args.codexManager.stopSession(args.chatId, scope)
  }
}

async function runAntigravitySubagent(opts: {
  args: BuildSubagentProviderRunArgs
  initialPrompt: string
  onChunk: (chunk: string) => void
  onEntry: (entry: TranscriptEntry) => void
}): Promise<{ text: string; usage?: ProviderUsage }> {
  const { args, initialPrompt, onChunk, onEntry } = opts
  const refusal = boundaryRefusal(args.boundary, "antigravity")
  if (refusal !== null) throw new Error(refusal)
  const scope = `sub:${args.runId}` as const
  args.abortSignal.addEventListener("abort", () => { args.antigravityManager.stopSession(args.chatId, scope) }, { once: true })
  await args.antigravityManager.startSession({
    chatId: args.chatId,
    scope,
    cwd: args.cwd,
    sessionToken: null,
    developerInstructions: composeSubagentDeveloperInstructions(args),
  })
  try {
    const { modelOptions } = args.subagent
    const turn = await args.antigravityManager.startTurn({
      chatId: args.chatId,
      scope,
      content: initialPrompt,
      model: args.subagent.model,
      effort: isAntigravityReasoningEffort(modelOptions?.reasoningEffort) ? modelOptions.reasoningEffort : undefined,
      planMode: false,
      onToolRequest: args.onToolRequest,
    })
    return await drainHarnessTurn(turn, onChunk, onEntry, args.subagent.provider)
  } finally {
    args.antigravityManager.stopSession(args.chatId, scope)
  }
}

function withRunNote(text: string, note: string): string {
  return `${text.trimEnd()}\n\n[Kanna: ${note}]`.trimStart()
}

export async function drainOneTurn(
  iterator: AsyncIterator<HarnessEvent>,
  onChunk: (chunk: string) => void,
  onEntry: (entry: TranscriptEntry) => void,
  provider: AgentProvider,
  injection?: RunInjection,
): Promise<{ text: string; usage?: ProviderUsage; sawResult: boolean }> {
  const toolCalls = new ToolCallMeter({ provider, scope: "subagent" })
  let accumulated = ""
  let usage: ProviderUsage | undefined
  let sawResult = false
  let apiErrorText: string | null = null
  let failedResultText: string | null = null
  let refusalText: string | null = null
  drain: while (true) {
    const next = await iterator.next()
    if (next.done) break
    const event = next.value
    switch (event.type) {
      case "session_token": break
      case "rate_limit": break
      case "live": break
      case "cli_capabilities": break
      case "prompt_delivered": {
        injection?.delivered(event.promptId)
        break
      }
      case "transcript": {
        onEntry(event.entry)
        toolCalls.observe(event.entry)
        if (event.entry.kind === "assistant_text") {
          const fragment = event.entry.text
          accumulated += fragment
          refusalText = null
          onChunk(fragment)
        } else if (event.entry.kind === "policy_refusal") {
          refusalText = event.entry.text
        } else if (event.entry.kind === "api_error") {
          apiErrorText = event.entry.text
        } else if (event.entry.kind === "result") {
          const e = event.entry
          sawResult = true
          if (e.isError) failedResultText = e.result
          if (e.reachedMaxTurns === true) accumulated = withRunNote(accumulated, "this run stopped at its turn limit, so the work may be unfinished.")
          usage = {
            inputTokens: e.usage?.inputTokens,
            outputTokens: e.usage?.outputTokens,
            cachedInputTokens: e.usage?.cachedInputTokens,
            costUsd: e.costUsd,
          }
          break drain
        }
        break
      }
      default: {
        const _never: never = event
        void _never
      }
    }
  }
  const failed = sawResult ? failedResultText !== null : apiErrorText !== null
  if (failed) {
    throw new Error(failedResultText?.trim() || apiErrorText?.trim() || "Provider turn ended with an error")
  }
  if (refusalText !== null) throw new Error(`The model declined this request: ${refusalText.trim()}`)
  if (sawResult && accumulated.trim() === "") accumulated = withRunNote("", "the run ended without a reply.")
  return { text: accumulated, usage, sawResult }
}

async function drainHarnessTurn(
  turn: HarnessTurn,
  onChunk: (chunk: string) => void,
  onEntry: (entry: TranscriptEntry) => void,
  provider: AgentProvider,
  injection?: RunInjection,
): Promise<{ text: string; usage?: ProviderUsage }> {
  const iterator = turn.stream[Symbol.asyncIterator]()
  const { text, usage, sawResult } = await drainOneTurn(iterator, onChunk, onEntry, provider, injection)
  log.info("[kanna/subagent] drainHarnessTurn finished", {
    accumulatedChars: text.length,
    sawResult,
    hasUsage: Boolean(usage),
  })
  return { text, usage }
}
