import { query, type Options } from "@anthropic-ai/claude-agent-sdk"
import { log } from "#shared/log.ts"
import { homedir } from "node:os"
import OpenAI from "openai"
import { getDataRootDir } from "#shared/branding.ts"
import { QUICK_RESPONSE_CLAUDE_MODEL, QUICK_RESPONSE_CODEX_MODEL } from "#shared/provider-model-types.ts"
import type { LlmProviderSnapshot } from "#shared/types.ts"
import { ClaudeAuthErrorDetector } from "#server/auto-continue/auth-error-detector.ts"
import { ClaudeLimitDetector } from "#server/auto-continue/limit-detector.ts"
import { CodexAppServerManager } from "#server/codex-app-server.ts"
import { readLlmProviderSnapshot } from "#server/llm-provider.ts"
import type { OAuthTokenPool } from "#server/oauth-pool/oauth-token-pool.ts"
import { configuredClaudeExecutable, withPoolCredential } from "#server/claude-spawn-helpers.ts"
import { isRecord, toError } from "#shared/errors.ts"
import { safeJsonParse, type JsonObject, type JsonValue } from "#shared/json.ts"
import { toJsonValue } from "#server/json-boundary.ts"

const CLAUDE_STRUCTURED_TIMEOUT_MS = 60_000

const CLAUDE_RATE_LIMIT_PATTERNS = [
  /you'?ve hit your limit/i,
  /rate.?limit/i,
  /usage limit/i,
  /resets? \d/i,
] as const

function isClaudeRateLimitMessage(message: string): boolean {
  return CLAUDE_RATE_LIMIT_PATTERNS.some((pattern) => pattern.test(message))
}

const NESTED_CLAUDE_CODE_ENV_KEYS = [
  "CLAUDECODE",
  "CLAUDE_CODE_ENTRYPOINT",
  "CLAUDE_CODE_EXECPATH",
  "CLAUDE_CODE_SUBAGENT_MODEL",
  "CLAUDE_AGENT_SDK_VERSION",
  "AI_AGENT",
] as const

export function envWithoutParentClaudeCode(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const cleaned: NodeJS.ProcessEnv = { ...env }
  for (const key of NESTED_CLAUDE_CODE_ENV_KEYS) {
    delete cleaned[key]
  }
  return cleaned
}

type JsonSchema = {
  type: "object"
  properties: JsonObject
  required?: readonly string[]
  additionalProperties?: boolean
}

export interface StructuredQuickResponseArgs<T> {
  cwd: string
  task: string
  prompt: string
  schema: JsonSchema
  parse: (value: JsonValue) => T | null
}

interface QuickResponseAdapterArgs {
  oauthPool?: OAuthTokenPool | null
  codexManager?: CodexAppServerManager
  readLlmProvider?: () => Promise<LlmProviderSnapshot>
  runOpenAIStructured?: (
    config: LlmProviderSnapshot,
    args: Omit<StructuredQuickResponseArgs<JsonValue>, "parse">
  ) => Promise<JsonValue | null>
  runClaudeStructured?: (args: Omit<StructuredQuickResponseArgs<JsonValue>, "parse">) => Promise<JsonValue | null>
  runCodexStructured?: (args: Omit<StructuredQuickResponseArgs<JsonValue>, "parse">) => Promise<JsonValue | null>
}

export interface StructuredQuickResponseFailure {
  provider: "openai" | "claude" | "codex"
  reason: string
}

export interface StructuredQuickResponseResult<T> {
  value: T | null
  failures: StructuredQuickResponseFailure[]
}

export interface StructuredOrFallbackResult<T> {
  value: T
  usedFallback: boolean
  failureMessage: string | null
}

export function getQuickResponseWorkspace(env: Record<string, string | undefined> = process.env) {
  return getDataRootDir(homedir(), env)
}

function parseJsonText(value: string): JsonValue | null {
  const trimmed = value.trim()
  if (!trimmed) return null

  const candidates = [trimmed]
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i)
  if (fencedMatch?.[1]) {
    candidates.unshift(fencedMatch[1].trim())
  }

  for (const candidate of candidates) {
    const parsed = safeJsonParse(candidate)
    if (parsed !== null) return parsed
  }

  return null
}

function structuredOutputFromSdkMessage<T>(message: T): JsonValue | null {
  if (!isRecord(message)) return null

  if (message.type === "result") {
    return toJsonValue(message.structured_output)
  }

  const assistantMessage = message.message
  if (!isRecord(assistantMessage)) return null
  const { content } = assistantMessage
  if (!Array.isArray(content)) return null

  for (const item of content) {
    if (!isRecord(item)) continue
    if (item.type === "tool_use" && item.name === "StructuredOutput") {
      return toJsonValue(item.input)
    }
  }

  return null
}

const QUICK_RESPONSE_ISOLATION_ENV = {
  CLAUDE_CODE_DISABLE_CLAUDE_MDS: "1",
  ENABLE_CLAUDEAI_MCP_SERVERS: "false",
} as const

export function isolatedClaudeOptions(args: { cwd: string; env: NodeJS.ProcessEnv }): Options {
  return {
    cwd: args.cwd,
    tools: [],
    systemPrompt: "",
    permissionMode: "bypassPermissions",
    env: { ...args.env, ...QUICK_RESPONSE_ISOLATION_ENV },
    strictMcpConfig: true,
    mcpServers: {},
    persistSession: false,
    settingsDelivery: "initialize",
    settings: { disableAllHooks: true, disableClaudeAiConnectors: true },
  }
}

export function claudeStructuredOptions(args: { cwd: string; schema: JsonSchema; env: NodeJS.ProcessEnv }): Options {
  return {
    ...isolatedClaudeOptions(args),
    model: QUICK_RESPONSE_CLAUDE_MODEL,
    outputFormat: {
      type: "json_schema",
      schema: args.schema,
    },
  }
}

export async function runClaudeStructured(
  pool: OAuthTokenPool | null,
  args: Omit<StructuredQuickResponseArgs<JsonValue>, "parse">,
  processEnv: NodeJS.ProcessEnv = process.env,
): Promise<JsonValue | null> {
  const lease = pool?.pickEphemeral() ?? null
  const picked = lease?.token ?? null
  if (pool && pool.hasAnyToken() && !picked) {
    lease?.release()
    log.warn("[quick-response] no usable OAuth token in pool; skipping claude provider")
    return null
  }
  if (picked && pool) pool.markUsed(picked.id)
  const parentEnv = envWithoutParentClaudeCode(processEnv)
  const env = picked ? withPoolCredential(parentEnv, picked.token) : parentEnv
  if (picked?.baseUrl) env.ANTHROPIC_BASE_URL = picked.baseUrl

  const detector = new ClaudeLimitDetector()
  let detectedLimit: { resetAt: number; tz: string } | null = null

  const q = query({
    prompt: args.prompt,
    options: {
      ...claudeStructuredOptions({ cwd: args.cwd, schema: args.schema, env }),
      pathToClaudeCodeExecutable: configuredClaudeExecutable(processEnv),
    },
  })

  try {
    const result = await Promise.race<JsonValue | null>([
      (async () => {
        for await (const message of q) {
          if (message.type === "rate_limit_event") {
            const detection = detector.detectFromSdkRateLimitInfo("", toJsonValue(message.rate_limit_info))
            if (detection) {
              detectedLimit = { resetAt: detection.resetAt, tz: detection.tz }
            }
          }
          const structuredOutput = structuredOutputFromSdkMessage(message)
          if (structuredOutput !== null) {
            return structuredOutput
          }
        }
        return null
      })(),
      new Promise<null>((_, reject) => {
        setTimeout(() => {
          reject(new Error(`Claude structured response timed out after ${CLAUDE_STRUCTURED_TIMEOUT_MS}ms`))
        }, CLAUDE_STRUCTURED_TIMEOUT_MS)
      }),
    ])

    return result
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    const errorLimit = detector.detectFromResultText("", reason)
    const rateLimited = Boolean(detectedLimit) || errorLimit !== null || isClaudeRateLimitMessage(reason)
    if (rateLimited) {
      log.info(`[quick-response] claude rate-limited, falling back: ${reason}`)
      if (picked && pool) {
        const limit = detectedLimit ?? (errorLimit ? { resetAt: errorLimit.resetAt, tz: errorLimit.tz } : null)
        const resetAt = limit?.resetAt ?? Date.now() + 5 * 60_000
        pool.markLimited(picked.id, resetAt)
      }
    } else {
      const authDetection = new ClaudeAuthErrorDetector().detect("", toError(error))
      if (authDetection && picked && pool) {
        log.warn(`[quick-response] claude auth error, marking token ${picked.id} errored: ${reason}`)
        pool.markError(picked.id, authDetection.reason)
      } else {
        log.warn(`[quick-response] claude structured request failed: ${reason}`)
      }
    }
    return null
  } finally {
    lease?.release()
    try {
      q.close()
    } catch {
    }
  }
}

export async function runOpenAIStructured(
  config: LlmProviderSnapshot,
  args: Omit<StructuredQuickResponseArgs<JsonValue>, "parse">
): Promise<JsonValue | null> {
  const client = new OpenAI({
    apiKey: config.apiKey,
    baseURL: config.resolvedBaseUrl,
  })

  const response = await client.responses.create({
    model: config.model,
    input: args.prompt,
    text: {
      format: {
        type: "json_schema",
        name: "quick_response",
        schema: args.schema,
        strict: true,
      },
    },
  })

  return parseJsonText(response.output_text)
}

export async function runCodexStructured(
  codexManager: CodexAppServerManager,
  args: Omit<StructuredQuickResponseArgs<JsonValue>, "parse">
): Promise<JsonValue | null> {
  const response = await codexManager.generateStructured({
    cwd: args.cwd,
    model: QUICK_RESPONSE_CODEX_MODEL,
    prompt: args.prompt,
    outputSchema: args.schema,
  })
  if (typeof response !== "string") return null
  return parseJsonText(response)
}

export class QuickResponseAdapter {
  private readonly codexManager: CodexAppServerManager
  private readonly readLlmProvider: () => Promise<LlmProviderSnapshot>
  private readonly runOpenAIStructured: (
    config: LlmProviderSnapshot,
    args: Omit<StructuredQuickResponseArgs<JsonValue>, "parse">
  ) => Promise<JsonValue | null>
  private readonly runClaudeStructured: (args: Omit<StructuredQuickResponseArgs<JsonValue>, "parse">) => Promise<JsonValue | null>
  private readonly runCodexStructured: (args: Omit<StructuredQuickResponseArgs<JsonValue>, "parse">) => Promise<JsonValue | null>

  constructor(args: QuickResponseAdapterArgs = {}) {
    this.codexManager = args.codexManager ?? new CodexAppServerManager()
    this.readLlmProvider = args.readLlmProvider ?? (() => readLlmProviderSnapshot())
    this.runOpenAIStructured = args.runOpenAIStructured ?? runOpenAIStructured
    this.runClaudeStructured = args.runClaudeStructured ?? ((structuredArgs) =>
      runClaudeStructured(args.oauthPool ?? null, structuredArgs))
    this.runCodexStructured = args.runCodexStructured ?? ((structuredArgs) =>
      runCodexStructured(this.codexManager, structuredArgs))
  }

  async generateStructured<T>(args: StructuredQuickResponseArgs<T>): Promise<T | null> {
    const result = await this.generateStructuredWithDiagnostics(args)
    return result.value
  }

  async generateStructuredOrFallback<T>(
    args: StructuredQuickResponseArgs<T>,
    fallback: () => T,
  ): Promise<StructuredOrFallbackResult<T>> {
    const result = await this.generateStructuredWithDiagnostics(args)
    if (result.value !== null) return { value: result.value, usedFallback: false, failureMessage: null }
    const failureMessage = result.failures.length === 0
      ? null
      : result.failures.map((failure) => failure.reason).join("; ")
    return { value: fallback(), usedFallback: true, failureMessage }
  }

  async generateStructuredWithDiagnostics<T>(args: StructuredQuickResponseArgs<T>): Promise<StructuredQuickResponseResult<T>> {
    const request = {
      cwd: getQuickResponseWorkspace(),
      task: args.task,
      prompt: args.prompt,
      schema: args.schema,
    }

    const failures: StructuredQuickResponseFailure[] = []
    const llmProvider = await this.readLlmProvider()
    if (llmProvider.enabled) {
      const openAIResult = await this.tryProvider("openai", args.task, args.parse, () => this.runOpenAIStructured(llmProvider, request))
      if (openAIResult.value !== null) {
        return {
          value: openAIResult.value,
          failures,
        }
      }
      if (openAIResult.failure) {
        failures.push(openAIResult.failure)
      }
    }

    const claudeResult = await this.tryProvider("claude", args.task, args.parse, () => this.runClaudeStructured(request))
    if (claudeResult.value !== null) {
      return {
        value: claudeResult.value,
        failures,
      }
    }
    if (claudeResult.failure) {
      failures.push(claudeResult.failure)
    }

    const codexResult = await this.tryProvider("codex", args.task, args.parse, () => this.runCodexStructured(request))
    if (codexResult.value !== null) {
      return {
        value: codexResult.value,
        failures,
      }
    }
    if (codexResult.failure) {
      failures.push(codexResult.failure)
    }

    return {
      value: null,
      failures,
    }
  }

  private async tryProvider<T>(
    provider: "openai" | "claude" | "codex",
    task: string,
    parse: (value: JsonValue) => T | null,
    run: () => Promise<JsonValue | null>
  ): Promise<{ value: T | null; failure: StructuredQuickResponseFailure | null }> {
    try {
      const result = await run()
      if (result === null) {
        return {
          value: null,
          failure: {
            provider,
            reason: `${provider} returned no result for ${task}`,
          },
        }
      }

      const parsed = parse(result)
      if (parsed === null) {
        return {
          value: null,
          failure: {
            provider,
            reason: `${provider} returned invalid structured output for ${task}`,
          },
        }
      }

      return {
        value: parsed,
        failure: null,
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      return {
        value: null,
        failure: {
          provider,
          reason: `${provider} failed ${task}: ${message}`,
        },
      }
    }
  }
}
