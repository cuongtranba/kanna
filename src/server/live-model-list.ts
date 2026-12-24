import type { LiveModelCatalog } from "#shared/provider-model-types.ts"
import { toError } from "#shared/errors.ts"
import { log } from "#shared/log.ts"

export const MODEL_LIST_TTL_MS = 60 * 60 * 1000
export const MODEL_LIST_TIMEOUT_MS = 20_000

export interface ModelListSource {
  read(): Promise<LiveModelCatalog | null>
  close(): void
}

function timeoutAfter(ms: number): { promise: Promise<never>; cancel: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined
  const promise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms)
  })
  return { promise, cancel: () => clearTimeout(timer) }
}

function closeSource(provider: string, source: ModelListSource | null) {
  try {
    source?.close()
  } catch (error) {
    log.warn(`[kanna/${provider}] could not stop the model-list process`, toError(error).message)
  }
}

export async function readModelList(
  provider: "claude" | "codex",
  open: () => ModelListSource | null,
  timeoutMs = MODEL_LIST_TIMEOUT_MS,
): Promise<LiveModelCatalog | null> {
  let source: ModelListSource | null = null
  const timeout = timeoutAfter(timeoutMs)
  try {
    source = open()
    return source === null ? null : await Promise.race([source.read(), timeout.promise])
  } catch (error) {
    log.warn(`[kanna/${provider}] model list unavailable; using the built-in catalog:`, toError(error).message)
    return null
  } finally {
    timeout.cancel()
    closeSource(provider, source)
  }
}

export class LiveModelCache<TFallback extends LiveModelCatalog | null> {
  private live: LiveModelCatalog | null = null
  private fetchedAt: number | null = null
  private inflight: Promise<LiveModelCatalog | null> | null = null

  constructor(
    private readonly fetch: () => Promise<LiveModelCatalog | null>,
    private readonly fallback: () => TFallback,
    private readonly now: () => number = Date.now,
  ) {}

  current(): LiveModelCatalog | null {
    return this.live
  }

  async list(): Promise<LiveModelCatalog | TFallback> {
    const fresh = this.fetchedAt !== null && this.now() - this.fetchedAt < MODEL_LIST_TTL_MS
    if (!fresh) await this.refresh()
    return this.live ?? this.fallback()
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
