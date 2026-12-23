import { createInterface } from "node:readline"
import { getProviderCatalog, type CodexModelCatalog, type ProviderModelOption } from "#shared/provider-model-types.ts"
import { isJsonObject, safeJsonParse, type JsonValue } from "#shared/json.ts"
import { toError } from "#shared/errors.ts"
import { log } from "#shared/log.ts"
import type { SpawnCodexAppServer } from "#server/codex-app-server.ts"
import { defaultSpawnCodexAppServer } from "#server/codex-spawn.adapter.ts"
import { isJsonRpcResponse, type InitializeParams, type ModelListParams } from "#server/codex-app-server-protocol.ts"
import type { StdioProcess } from "#server/stdio-process.ts"

export const CODEX_MODEL_LIST_TTL_MS = 60 * 60 * 1000
const CODEX_MODEL_LIST_TIMEOUT_MS = 20_000
const MAX_MODEL_LIST_PAGES = 20

const MODEL_LIST_CLIENT: InitializeParams = {
  clientInfo: { name: "kanna_model_list", title: "Kanna", version: "0.1.0" },
  capabilities: { experimentalApi: true },
}

export function staticCodexModelCatalog(): CodexModelCatalog {
  const entry = getProviderCatalog("codex")
  return { models: [...entry.models], defaultModel: entry.defaultModel }
}

interface ListedModel {
  option: ProviderModelOption
  isDefault: boolean
}

function nonEmptyString(value: JsonValue | undefined): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null
}

function listedModelOf(entry: JsonValue): ListedModel | null {
  if (!isJsonObject(entry) || entry.hidden === true) return null
  const id = nonEmptyString(entry.model) ?? nonEmptyString(entry.id)
  if (id === null) return null
  return { option: { id, label: nonEmptyString(entry.displayName) ?? id }, isDefault: entry.isDefault === true }
}

export function codexModelCatalogOf(entries: readonly JsonValue[]): CodexModelCatalog | null {
  const byId = new Map<string, ListedModel>()
  for (const listed of entries.map(listedModelOf)) {
    if (listed && !byId.has(listed.option.id)) byId.set(listed.option.id, listed)
  }
  const listed = [...byId.values()]
  const first = listed[0]
  if (first === undefined) return null
  const defaultModel = (listed.find((m) => m.isDefault) ?? first).option.id
  return { models: listed.map((m) => m.option), defaultModel }
}

interface Waiter {
  resolve: (value: JsonValue) => void
  reject: (error: Error) => void
}

class OneShotRpc {
  private readonly waiters = new Map<number, Waiter>()
  private nextId = 0
  private failure: Error | null = null

  constructor(private readonly child: StdioProcess) {
    createInterface({ input: child.stdout }).on("line", (line) => this.receive(safeJsonParse(line)))
    child.on("error", (error) => this.fail(error))
    child.on("close", (code) => this.fail(new Error(`Codex app-server exited with code ${code ?? 1}`)))
  }

  request(method: string, params: JsonValue): Promise<JsonValue> {
    if (this.failure) return Promise.reject(this.failure)
    const id = ++this.nextId
    const result = new Promise<JsonValue>((resolve, reject) => this.waiters.set(id, { resolve, reject }))
    this.write({ id, method, params })
    return result
  }

  notify(method: string) {
    this.write({ method })
  }

  close() {
    this.fail(new Error("Codex model list closed"))
    try {
      this.child.kill("SIGKILL")
    } catch (error) {
      log.warn("[kanna/codex] could not stop the model-list app-server", toError(error).message)
    }
  }

  private write(message: JsonValue) {
    this.child.stdin.write(`${JSON.stringify(message)}\n`)
  }

  private receive(message: JsonValue | null) {
    if (message === null || !isJsonRpcResponse(message) || typeof message.id !== "number") return
    const waiter = this.waiters.get(message.id)
    if (!waiter) return
    this.waiters.delete(message.id)
    if (message.error) waiter.reject(new Error(message.error.message ?? "Codex app-server request failed"))
    else waiter.resolve(message.result ?? null)
  }

  private fail(error: Error) {
    this.failure ??= error
    for (const waiter of this.waiters.values()) waiter.reject(error)
    this.waiters.clear()
  }
}

async function readModelPages(rpc: OneShotRpc): Promise<JsonValue[]> {
  await rpc.request("initialize", { ...MODEL_LIST_CLIENT })
  rpc.notify("initialized")
  const entries: JsonValue[] = []
  let cursor: string | null = null
  for (let page = 0; page < MAX_MODEL_LIST_PAGES; page += 1) {
    const params: ModelListParams = cursor === null ? { includeHidden: false } : { cursor, includeHidden: false }
    const response = await rpc.request("model/list", { ...params })
    if (!isJsonObject(response) || !Array.isArray(response.data)) break
    entries.push(...response.data)
    cursor = nonEmptyString(response.nextCursor)
    if (cursor === null) break
  }
  return entries
}

function timeoutAfter(ms: number): { promise: Promise<never>; cancel: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined
  const promise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Codex model/list timed out after ${ms} ms`)), ms)
  })
  return { promise, cancel: () => clearTimeout(timer) }
}

export async function fetchCodexModels(
  spawnProcess: SpawnCodexAppServer,
  cwd: string,
  timeoutMs = CODEX_MODEL_LIST_TIMEOUT_MS,
): Promise<CodexModelCatalog | null> {
  let rpc: OneShotRpc | null = null
  const timeout = timeoutAfter(timeoutMs)
  try {
    rpc = new OneShotRpc(spawnProcess(cwd))
    return codexModelCatalogOf(await Promise.race([readModelPages(rpc), timeout.promise]))
  } catch (error) {
    log.warn("[kanna/codex] model/list unavailable; using the built-in Codex catalog:", toError(error).message)
    return null
  } finally {
    timeout.cancel()
    rpc?.close()
  }
}

export class CodexModelCache {
  private live: CodexModelCatalog | null = null
  private fetchedAt: number | null = null
  private inflight: Promise<CodexModelCatalog | null> | null = null

  constructor(
    private readonly fetch: () => Promise<CodexModelCatalog | null>,
    private readonly now: () => number = Date.now,
  ) {}

  current(): CodexModelCatalog | null {
    return this.live
  }

  async list(): Promise<CodexModelCatalog> {
    const fresh = this.fetchedAt !== null && this.now() - this.fetchedAt < CODEX_MODEL_LIST_TTL_MS
    if (!fresh) await this.refresh()
    return this.live ?? staticCodexModelCatalog()
  }

  private async refresh() {
    this.inflight ??= this.fetch().finally(() => {
      this.inflight = null
    })
    const fetched = await this.inflight
    this.live = fetched ?? this.live
    this.fetchedAt = this.now()
  }
}

export function createCodexModelCache(cwd: string, spawnProcess: SpawnCodexAppServer = defaultSpawnCodexAppServer): CodexModelCache {
  return new CodexModelCache(() => fetchCodexModels(spawnProcess, cwd))
}
