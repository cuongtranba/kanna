export const MODEL_LIST_TTL_MS = 60 * 60 * 1000

export function timeoutAfter(ms: number, message: string): { promise: Promise<never>; cancel: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined
  const promise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms)
  })
  return { promise, cancel: () => clearTimeout(timer) }
}

export class ModelListCache<T> {
  private live: T | null = null
  private fetchedAt: number | null = null
  private inflight: Promise<T | null> | null = null

  constructor(
    private readonly fetch: () => Promise<T | null>,
    private readonly fallback: () => T,
    private readonly now: () => number = Date.now,
  ) {}

  current(): T | null {
    return this.live
  }

  async list(): Promise<T> {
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
