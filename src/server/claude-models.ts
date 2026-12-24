import { query, type ModelInfo, type SDKUserMessage } from "@anthropic-ai/claude-agent-sdk"
import {
  getProviderCatalog,
  isClaudeReasoningEffort,
  type LiveModelCatalog,
  type OAuthTokenEntry,
  type ProviderModelOption,
} from "#shared/types.ts"
import { toError } from "#shared/errors.ts"
import { log } from "#shared/log.ts"
import { configuredClaudeExecutable, withPoolCredential } from "#server/claude-spawn-helpers.ts"
import { envWithoutParentClaudeCode, isolatedClaudeOptions } from "#server/quick-response.ts"
import { ModelListCache, timeoutAfter } from "#server/model-list-cache.ts"

const CLAUDE_MODEL_LIST_TIMEOUT_MS = 20_000
const DEFAULT_ROW = "default"
const PLAIN_MODEL_ID = /^[a-z0-9][a-z0-9.-]*$/
const DESCRIPTION_SEPARATOR = " · "

export interface ClaudeModelQuery {
  supportedModels(): Promise<ModelInfo[]>
  close(): void
}

export type OpenClaudeModelQuery = (env: NodeJS.ProcessEnv) => ClaudeModelQuery

export function staticClaudeModelCatalog(): LiveModelCatalog {
  const entry = getProviderCatalog("claude")
  return { models: [...entry.models], defaultModel: entry.defaultModel }
}

interface ResolvedRow {
  value: string
  resolvedModel: string
  row: ModelInfo
}

function resolvedRowOf(row: ModelInfo): ResolvedRow | null {
  const value = row.value.trim()
  const resolvedModel = row.resolvedModel?.trim() ?? ""
  if (!PLAIN_MODEL_ID.test(value) || !PLAIN_MODEL_ID.test(resolvedModel)) return null
  return { value, resolvedModel, row }
}

function agreedRows(answers: readonly (readonly ModelInfo[])[]): ResolvedRow[] {
  const [first, ...others] = answers.map((rows) => rows.map(resolvedRowOf).filter((row) => row !== null))
  if (first === undefined) return []
  return first.filter((row) =>
    others.every((rows) => rows.some((other) => other.value === row.value && other.resolvedModel === row.resolvedModel)))
}

function listedOptionOf({ resolvedModel, row }: ResolvedRow): ProviderModelOption {
  const label = row.description.split(DESCRIPTION_SEPARATOR)[0]?.trim()
  const efforts = (row.supportedEffortLevels ?? []).filter(isClaudeReasoningEffort)
  return {
    id: resolvedModel,
    label: label && !label.startsWith("Use ") ? label : resolvedModel,
    ...(efforts.length > 0 ? { supportedEfforts: efforts } : {}),
  }
}

function withoutAliases(option: ProviderModelOption, moved: ReadonlySet<string>): ProviderModelOption {
  if (!option.aliases?.some((alias) => moved.has(alias))) return option
  return { ...option, aliases: option.aliases.filter((alias) => !moved.has(alias)) }
}

function withAlias(option: ProviderModelOption, alias: string): ProviderModelOption {
  if (alias === option.id || option.aliases?.includes(alias)) return option
  return { ...option, aliases: [...(option.aliases ?? []), alias] }
}

export function claudeModelCatalogOf(answers: readonly (readonly ModelInfo[])[]): LiveModelCatalog | null {
  const rows = agreedRows(answers)
  if (rows.length === 0) return null
  const staticModels = staticClaudeModelCatalog().models
  const aliasRows = rows.filter((row) => row.value !== DEFAULT_ROW
    && !staticModels.some((option) => option.id === row.resolvedModel && (option.id === row.value || option.aliases?.includes(row.value))))
  const moved = new Set(aliasRows.map((row) => row.value))
  let models = staticModels.map((option) => withoutAliases(option, moved))
  for (const row of rows) {
    if (!models.some((option) => option.id === row.resolvedModel)) models = [...models, listedOptionOf(row)]
  }
  for (const row of aliasRows) {
    models = models.map((option) => (option.id === row.resolvedModel ? withAlias(option, row.value) : option))
  }
  const defaultRow = rows.find((row) => row.value === DEFAULT_ROW)
  return { models, defaultModel: defaultRow?.resolvedModel ?? staticClaudeModelCatalog().defaultModel }
}

async function readSupportedModels(open: OpenClaudeModelQuery, env: NodeJS.ProcessEnv, timeoutMs: number): Promise<ModelInfo[]> {
  const timeout = timeoutAfter(timeoutMs, `Claude supportedModels() timed out after ${timeoutMs} ms`)
  let modelQuery: ClaudeModelQuery | null = null
  try {
    modelQuery = open(env)
    return await Promise.race([modelQuery.supportedModels(), timeout.promise])
  } finally {
    timeout.cancel()
    modelQuery?.close()
  }
}

export async function fetchClaudeModels(
  open: OpenClaudeModelQuery,
  envs: readonly NodeJS.ProcessEnv[],
  timeoutMs = CLAUDE_MODEL_LIST_TIMEOUT_MS,
): Promise<LiveModelCatalog | null> {
  if (envs.length === 0) return null
  try {
    return claudeModelCatalogOf(await Promise.all(envs.map((env) => readSupportedModels(open, env, timeoutMs))))
  } catch (error) {
    log.warn("[kanna/claude] supportedModels() unavailable; using the built-in Claude catalog:", toError(error).message)
    return null
  }
}

function isProbedAccount(token: OAuthTokenEntry): boolean {
  return token.status !== "error" && token.status !== "disabled"
}

export function claudeAccountEnvs(tokens: readonly OAuthTokenEntry[], processEnv: NodeJS.ProcessEnv): NodeJS.ProcessEnv[] {
  const parentEnv = envWithoutParentClaudeCode(processEnv)
  if (tokens.length === 0) return [parentEnv]
  return tokens.filter(isProbedAccount).map((token) => {
    const env = withPoolCredential(parentEnv, token.token)
    return token.baseUrl ? { ...env, ANTHROPIC_BASE_URL: token.baseUrl } : env
  })
}

const NO_PROMPT: AsyncIterable<SDKUserMessage> = {
  [Symbol.asyncIterator]: () => ({ next: () => new Promise<IteratorResult<SDKUserMessage>>(() => {}) }),
}

export interface ClaudeModelCacheArgs {
  cwd: string
  readTokens: () => readonly OAuthTokenEntry[]
  processEnv: NodeJS.ProcessEnv
}

export function createClaudeModelCache({ cwd, readTokens, processEnv }: ClaudeModelCacheArgs): ModelListCache<LiveModelCatalog> {
  const open: OpenClaudeModelQuery = (env) => query({
    prompt: NO_PROMPT,
    options: { ...isolatedClaudeOptions({ cwd, env }), pathToClaudeCodeExecutable: configuredClaudeExecutable(processEnv) },
  })
  return new ModelListCache(() => fetchClaudeModels(open, claudeAccountEnvs(readTokens(), processEnv)), staticClaudeModelCatalog)
}
