import { query, type ModelInfo, type Options, type Query, type SDKUserMessage } from "@anthropic-ai/claude-agent-sdk"
import {
  isClaudeFamilyAlias,
  isClaudeReasoningEffort,
  splitClaudeApiModelId,
  type LiveModelCatalog,
  type ProviderModelOption,
} from "#shared/provider-model-types.ts"
import { log } from "#shared/log.ts"
import { leaseOneShotCredential } from "#server/claude-one-shot-credential.ts"
import { AsyncMessageQueue } from "#server/claude-sdk-queue.ts"
import { configuredClaudeExecutable } from "#server/claude-spawn-helpers.ts"
import { LiveModelCache, readModelList } from "#server/live-model-list.ts"
import type { OAuthTokenPool } from "#server/oauth-pool/oauth-token-pool.ts"

const ACCOUNT_DEFAULT_ROW = "default"
const LABEL_SEPARATOR = " · "

function resolvedIdOf(row: ModelInfo): string | null {
  const id = row.resolvedModel ?? (isClaudeFamilyAlias(row.value) ? "" : row.value)
  return splitClaudeApiModelId(id).modelId || null
}

function labelOf(row: ModelInfo): string {
  const [head, ...rest] = row.description.split(LABEL_SEPARATOR)
  return (rest.length > 0 && head?.trim()) || row.displayName
}

function modelOptionOf(id: string, rows: readonly ModelInfo[]): ProviderModelOption {
  const named = rows.find((row) => row.value !== ACCOUNT_DEFAULT_ROW)
  const efforts = rows.flatMap((row) => row.supportedEffortLevels ?? []).filter(isClaudeReasoningEffort)
  const aliases = rows.map((row) => row.value).filter((value) => value !== ACCOUNT_DEFAULT_ROW && isClaudeFamilyAlias(value))
  return {
    id,
    label: named ? labelOf(named) : id,
    ...(efforts.length > 0 ? { supportedEfforts: [...new Set(efforts)] } : {}),
    ...(aliases.length > 0 ? { aliases } : {}),
  }
}

export function claudeModelCatalogOf(rows: readonly ModelInfo[]): LiveModelCatalog | null {
  const rowsById = new Map<string, ModelInfo[]>()
  for (const row of rows) {
    const id = resolvedIdOf(row)
    if (id !== null) rowsById.set(id, [...(rowsById.get(id) ?? []), row])
  }
  const defaultRow = rows.find((row) => row.value === ACCOUNT_DEFAULT_ROW)
  const defaultModel = defaultRow ? resolvedIdOf(defaultRow) : null
  if (defaultModel === null) return null
  return { models: [...rowsById].map(([id, group]) => modelOptionOf(id, group)), defaultModel }
}

export type ClaudeModelProbe = Pick<Query, "supportedModels" | "close">
export type OpenClaudeModelProbe = (params: { prompt: AsyncIterable<SDKUserMessage>; options: Options }) => ClaudeModelProbe

export interface ClaudeModelListArgs {
  pool: OAuthTokenPool | null
  cwd: string
  processEnv: NodeJS.ProcessEnv
  openProbe?: OpenClaudeModelProbe
  timeoutMs?: number
}

function modelProbeOptions(cwd: string, env: NodeJS.ProcessEnv, processEnv: NodeJS.ProcessEnv): Options {
  return {
    cwd,
    env,
    tools: [],
    settingSources: ["user"],
    strictMcpConfig: true,
    mcpServers: {},
    persistSession: false,
    settingsDelivery: "initialize",
    settings: { disableAllHooks: true, disableClaudeAiConnectors: true },
    pathToClaudeCodeExecutable: configuredClaudeExecutable(processEnv),
  }
}

export function fetchClaudeModels(
  { pool, cwd, processEnv, openProbe = query, timeoutMs }: ClaudeModelListArgs,
): Promise<LiveModelCatalog | null> {
  return readModelList("claude", () => {
    const credential = leaseOneShotCredential(pool, processEnv)
    if (credential === null) {
      log.warn("[kanna/claude] no usable OAuth token in pool; using the built-in Claude catalog")
      return null
    }
    const silentPrompt = new AsyncMessageQueue<SDKUserMessage>()
    let probe: ClaudeModelProbe | null = null
    return {
      read: async () => {
        probe = openProbe({ prompt: silentPrompt, options: modelProbeOptions(cwd, credential.env, processEnv) })
        return claudeModelCatalogOf(await probe.supportedModels())
      },
      close: () => {
        credential.release()
        silentPrompt.close()
        probe?.close()
      },
    }
  }, timeoutMs)
}

export function createClaudeModelCache(args: ClaudeModelListArgs): LiveModelCache<null> {
  return new LiveModelCache(() => fetchClaudeModels(args), () => null)
}
