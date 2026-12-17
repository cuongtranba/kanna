import path from "node:path"
import { isJsonArray, isJsonObject, type JsonObject, type JsonValue } from "#shared/json.ts"
import type { McpServerConfig } from "#shared/mcp-types.ts"
import { runDatasetQuery, type DatasetDecl, type DatasetQuery } from "#shared/genui/index.ts"
import { projectDatasetRows } from "#shared/genui/datasets.ts"
import { jsonByteLength } from "#shared/genui/json-schema.ts"
import type { FrozenDataset } from "#shared/session-share/types.ts"
import type { DatasetErrorCode, DatasetQueryOutcome } from "#shared/genui/protocol.ts"
import { formatForPath, rowsFromJson, rowsFromText, type RowsParse } from "#shared/genui/rows.ts"
import { contentHash } from "#shared/genui/hash.ts"
import {
  addCounter,
  GENUI_DATASET_QUERY,
  GENUI_DATASET_QUERY_DURATION_MS,
  GENUI_TOOL_APPROVED,
  recordHistogram,
  withSpan,
} from "#server/observability.ts"
import { policy } from "#server/permission-gate.ts"
import { mcpServerKey, type DatasetFileReader, type GenUIDataScope, type McpDataClient, type McpToolDescriptor, type ResolvedDatasetFile } from "#server/genui/dataset-ports.ts"

export const DATASET_FILE_MAX_BYTES = 20 * 1024 * 1024
export const FROZEN_DATASET_MAX_BYTES = 8 * 1024 * 1024
const CACHE_MAX_BYTES = 32 * 1024 * 1024
const CACHE_MAX_ENTRIES = 32
const MCP_DEFAULT_TTL_SECONDS = 60
const TOOL_LIST_TTL_MS = 5 * 60_000

export interface GenUIDatasetSources {
  files: DatasetFileReader
  mcp: McpDataClient
  scopeOf(chatId: string): GenUIDataScope | null
  mcpServers(): readonly McpServerConfig[]
  now?(): number
}

interface CachedRows {
  rows: readonly JsonObject[]
  revision: string
  bytes: number
  fetchedAt: number
}

type Loaded =
  | { ok: true; rows: readonly JsonObject[]; revision: string; fetchedAt: number }
  | { ok: false; outcome: Exclude<DatasetQueryOutcome, { status: "ok" }> }

type ToolAccess = "allowed" | "ask" | "missing" | "unavailable"

interface DatasetProblem {
  code: DatasetErrorCode
  message: string
}

type Located<T> = { ok: true; value: T } | { ok: false; problem: DatasetProblem }

type ResolvedFile = Extract<ResolvedDatasetFile, { ok: true }>

function failure(code: DatasetErrorCode, message: string): Loaded {
  return { ok: false, outcome: { status: "error", code, message } }
}

function problemOutcome(problem: DatasetProblem): Loaded {
  return failure(problem.code, problem.message)
}

async function locateDatasetFile(
  files: DatasetFileReader,
  cwd: string,
  relativePath: string,
): Promise<Located<ResolvedFile>> {
  const resolved = await files.resolve(cwd, relativePath)
  if (resolved.ok) return { ok: true, value: resolved }
  if (resolved.reason === "outside_root") {
    return { ok: false, problem: { code: "unauthorized", message: `"${relativePath}" resolves outside the working directory` } }
  }
  return {
    ok: false,
    problem: {
      code: "not_found",
      message: `"${relativePath}" does not exist in ${cwd} — embed the rows inline instead, or point at a file that exists`,
    },
  }
}

export async function checkFileDatasetInCwd(files: DatasetFileReader, cwd: string, decl: DatasetDecl): Promise<string | null> {
  if (decl.source !== "file") return null
  const located = await locateDatasetFile(files, cwd, decl.path)
  return located.ok ? null : located.problem.message
}

export function stableStringify(value: JsonValue): string {
  if (isJsonArray(value)) return `[${value.map(stableStringify).join(",")}]`
  if (isJsonObject(value)) {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key] ?? null)}`).join(",")}}`
  }
  return JSON.stringify(value)
}

function rowsFromMcpValue(value: JsonValue, rowsPath: string | undefined): RowsParse {
  if (typeof value !== "string") return rowsFromJson(value, rowsPath)
  const asJson = rowsFromText(value, "json", rowsPath)
  return asJson.ok ? asJson : rowsFromText(value, "csv")
}

export class GenUIDatasetService {
  private readonly cache = new Map<string, CachedRows>()
  private cacheBytes = 0
  private readonly approvals = new Set<string>()
  private readonly toolLists = new Map<string, { at: number; tools: McpToolDescriptor[] }>()

  constructor(private readonly sources: GenUIDatasetSources) {}

  private now(): number {
    return this.sources.now?.() ?? Date.now()
  }

  async query(chatId: string, decl: DatasetDecl, query: DatasetQuery, refresh = false): Promise<DatasetQueryOutcome> {
    const started = this.now()
    return await withSpan("kanna.genui.dataset.query", { "kanna.genui.source": decl.source }, async () => {
      const outcome = await this.run(chatId, decl, query, refresh)
      const result = outcome.status === "error" ? outcome.code : outcome.status
      addCounter(GENUI_DATASET_QUERY, 1, { source: decl.source, result })
      recordHistogram(GENUI_DATASET_QUERY_DURATION_MS, this.now() - started, { source: decl.source })
      return outcome
    })
  }

  async freeze(chatId: string, decl: DatasetDecl): Promise<FrozenDataset> {
    const loaded = await this.load(chatId, decl, false)
    if (!loaded.ok) {
      return { status: "unavailable", message: loaded.outcome.message }
    }
    const rows = projectDatasetRows(decl, loaded.rows)
    if (jsonByteLength(rows) > FROZEN_DATASET_MAX_BYTES) {
      return { status: "unavailable", message: `This data is larger than ${FROZEN_DATASET_MAX_BYTES / 1024 / 1024} MB, too large to include in a shared view` }
    }
    return { status: "ok", rows }
  }

  approveTool(chatId: string, server: string, tool: string): void {
    this.approvals.add(approvalKey(chatId, server, tool))
    addCounter(GENUI_TOOL_APPROVED, 1)
  }

  async checkResolvable(chatId: string, decl: DatasetDecl): Promise<string | null> {
    if (decl.source === "inline") return null
    if (decl.source === "mcp") {
      const located = this.locateMcpServer(decl)
      return located.ok ? null : located.problem.message
    }
    const scope = this.sources.scopeOf(chatId)
    return scope ? await checkFileDatasetInCwd(this.sources.files, scope.cwd, decl) : null
  }

  private locateMcpServer(decl: Extract<DatasetDecl, { source: "mcp" }>): Located<McpServerConfig> {
    const server = this.sources.mcpServers().find((candidate) => candidate.name === decl.server)
    if (!server) {
      return { ok: false, problem: { code: "not_found", message: `No MCP server named "${decl.server}" is configured in Kanna's Settings` } }
    }
    if (!server.enabled) {
      return { ok: false, problem: { code: "source_unavailable", message: `The MCP server "${decl.server}" is disabled in Settings` } }
    }
    return { ok: true, value: server }
  }

  private async run(chatId: string, decl: DatasetDecl, query: DatasetQuery, refresh: boolean): Promise<DatasetQueryOutcome> {
    const loaded = await this.load(chatId, decl, refresh)
    if (!loaded.ok) return loaded.outcome
    const outcome = runDatasetQuery(decl, loaded.rows, query)
    if (!outcome.ok) return { status: "error", code: "invalid_query", message: outcome.message }
    return { status: "ok", result: outcome.result, revision: loaded.revision, fetchedAt: loaded.fetchedAt }
  }

  private async load(chatId: string, decl: DatasetDecl, refresh: boolean): Promise<Loaded> {
    switch (decl.source) {
      case "inline":
        return { ok: true, rows: decl.rows, revision: "inline", fetchedAt: 0 }
      case "file":
        return await this.loadFile(chatId, decl)
      case "mcp":
        return await this.loadMcp(chatId, decl, refresh)
    }
  }

  private async loadFile(chatId: string, decl: Extract<DatasetDecl, { source: "file" }>): Promise<Loaded> {
    const scope = this.sources.scopeOf(chatId)
    if (!scope) return failure("not_found", "This chat no longer exists")
    const located = await locateDatasetFile(this.sources.files, scope.cwd, decl.path)
    if (!located.ok) return problemOutcome(located.problem)
    const resolved = located.value
    if (policyDeniesRead(scope, [path.resolve(scope.cwd, decl.path), resolved.absolutePath])) {
      return failure("unauthorized", `The chat's permission policy blocks reading "${decl.path}"`)
    }
    if (resolved.size > DATASET_FILE_MAX_BYTES) return failure("too_large", `"${decl.path}" is larger than ${DATASET_FILE_MAX_BYTES / 1024 / 1024} MB`)

    const key = `file\u0001${resolved.absolutePath}\u0001${decl.format ?? ""}\u0001${decl.rowsPath ?? ""}`
    const cached = this.recall(key)
    if (cached && cached.revision === resolved.revision) return { ok: true, rows: cached.rows, revision: cached.revision, fetchedAt: cached.fetchedAt }

    const text = await this.sources.files.readText(resolved.absolutePath)
    const parsed = rowsFromText(text, formatForPath(decl.path, decl.format), decl.rowsPath)
    if (!parsed.ok) return failure("parse_failed", parsed.message)
    const fetchedAt = this.now()
    this.remember(key, { rows: parsed.rows, revision: resolved.revision, bytes: resolved.size, fetchedAt })
    return { ok: true, rows: parsed.rows, revision: resolved.revision, fetchedAt }
  }

  private async loadMcp(chatId: string, decl: Extract<DatasetDecl, { source: "mcp" }>, refresh: boolean): Promise<Loaded> {
    const located = this.locateMcpServer(decl)
    if (!located.ok) return problemOutcome(located.problem)
    const server = located.value

    const access = await this.toolAccess(chatId, server, decl.tool)
    if (access === "missing") return failure("not_found", `The MCP server "${decl.server}" has no tool "${decl.tool}"`)
    if (access === "unavailable") return failure("source_unavailable", `The MCP server "${decl.server}" did not answer`)
    if (access === "ask") {
      return {
        ok: false,
        outcome: {
          status: "needs_approval",
          server: decl.server,
          tool: decl.tool,
          message: `"${decl.tool}" on ${decl.server} does not declare itself read-only. Allow this view to call it in this chat?`,
        },
      }
    }

    const args = decl.arguments ?? {}
    const key = `mcp\u0001${server.id}\u0001${decl.tool}\u0001${stableStringify(args)}\u0001${decl.rowsPath ?? ""}`
    const ttlMs = (decl.refreshSeconds ?? MCP_DEFAULT_TTL_SECONDS) * 1000
    const cached = this.recall(key)
    if (cached && !refresh && this.now() - cached.fetchedAt < ttlMs) {
      return { ok: true, rows: cached.rows, revision: cached.revision, fetchedAt: cached.fetchedAt }
    }

    const result = await this.sources.mcp.callTool(server, decl.tool, args)
    if (!result.ok) return failure("source_unavailable", result.message)
    const parsed = rowsFromMcpValue(result.value, decl.rowsPath)
    if (!parsed.ok) return failure("parse_failed", parsed.message)
    const text = typeof result.value === "string" ? result.value : stableStringify(result.value)
    const fetchedAt = this.now()
    const revision = contentHash(text)
    this.remember(key, { rows: parsed.rows, revision, bytes: text.length, fetchedAt })
    return { ok: true, rows: parsed.rows, revision, fetchedAt }
  }

  private async toolAccess(chatId: string, server: McpServerConfig, tool: string): Promise<ToolAccess> {
    const tools = await this.listTools(server)
    if (!tools) return "unavailable"
    const descriptor = tools.find((candidate) => candidate.name === tool)
    if (!descriptor) return "missing"
    if (descriptor.readOnly || this.approvals.has(approvalKey(chatId, server.name, tool))) return "allowed"
    return "ask"
  }

  private async listTools(server: McpServerConfig): Promise<McpToolDescriptor[] | null> {
    const key = mcpServerKey(server)
    const cached = this.toolLists.get(key)
    if (cached && this.now() - cached.at < TOOL_LIST_TTL_MS) return cached.tools
    try {
      const tools = await this.sources.mcp.listTools(server)
      this.toolLists.set(key, { at: this.now(), tools })
      return tools
    } catch {
      return null
    }
  }

  private recall(key: string): CachedRows | undefined {
    const entry = this.cache.get(key)
    if (!entry) return undefined
    this.cache.delete(key)
    this.cache.set(key, entry)
    return entry
  }

  private remember(key: string, entry: CachedRows): void {
    const previous = this.cache.get(key)
    if (previous) {
      this.cacheBytes -= previous.bytes
      this.cache.delete(key)
    }
    this.cache.set(key, entry)
    this.cacheBytes += entry.bytes
    for (const [oldestKey, oldest] of this.cache) {
      if (this.cache.size <= 1) break
      if (this.cacheBytes <= CACHE_MAX_BYTES && this.cache.size <= CACHE_MAX_ENTRIES) break
      this.cache.delete(oldestKey)
      this.cacheBytes -= oldest.bytes
    }
  }
}

function policyDeniesRead(scope: GenUIDataScope, candidates: readonly string[]): boolean {
  return candidates.some((candidate) =>
    policy.evaluate({ toolName: "mcp__kanna__read", args: { path: candidate }, chatPolicy: scope.policy, cwd: scope.cwd }).verdict === "auto-deny")
}

function approvalKey(chatId: string, server: string, tool: string): string {
  return `${chatId}\u0001${server}\u0001${tool}`
}
