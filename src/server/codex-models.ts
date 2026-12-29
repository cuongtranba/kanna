import { getProviderCatalog, type LiveModelCatalog, type ProviderModelOption } from "#shared/provider-model-types.ts"
import { isJsonObject, type JsonValue } from "#shared/json.ts"
import type { SpawnCodexAppServer } from "#server/codex-app-server.ts"
import { defaultSpawnCodexAppServer } from "#server/codex-spawn.adapter.ts"
import type { ModelListParams } from "#server/codex-app-server-protocol.ts"
import { CodexOneShotRpc } from "#server/codex-one-shot-rpc.ts"
import { LiveModelCache, readModelList } from "#server/live-model-list.ts"

const MAX_MODEL_LIST_PAGES = 20

export function staticCodexModelCatalog(): LiveModelCatalog {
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

export function codexModelCatalogOf(entries: readonly JsonValue[]): LiveModelCatalog | null {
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

async function readModelPages(rpc: CodexOneShotRpc): Promise<JsonValue[]> {
  await rpc.handshake()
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

export function fetchCodexModels(
  spawnProcess: SpawnCodexAppServer,
  cwd: string,
  timeoutMs?: number,
): Promise<LiveModelCatalog | null> {
  return readModelList("codex", () => {
    const rpc = new CodexOneShotRpc(spawnProcess(cwd, {}))
    return {
      read: async () => codexModelCatalogOf(await readModelPages(rpc)),
      close: () => rpc.close(),
    }
  }, timeoutMs)
}

export function createCodexModelCache(
  cwd: string,
  spawnProcess: SpawnCodexAppServer = defaultSpawnCodexAppServer,
): LiveModelCache<LiveModelCatalog> {
  return new LiveModelCache(() => fetchCodexModels(spawnProcess, cwd), staticCodexModelCatalog)
}
