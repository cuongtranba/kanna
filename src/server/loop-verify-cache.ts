
export interface CachedVerify {
  exitCode: number
  output: string
  timedOut: boolean
  durationMs: number
}

const MAX_ENTRIES = 64

const cache = new Map<string, CachedVerify>()

function keyOf(chatId: string, command: string, digest: string): string {
  return `${chatId}\u0000${command}\u0000${digest}`
}

export function getCachedVerify(
  chatId: string,
  command: string,
  digest: string | null,
): CachedVerify | null {
  if (digest === null) return null
  return cache.get(keyOf(chatId, command, digest)) ?? null
}

export function setCachedVerify(
  chatId: string,
  command: string,
  digest: string | null,
  result: CachedVerify,
): void {
  if (digest === null) return
  const key = keyOf(chatId, command, digest)
  cache.delete(key)
  cache.set(key, result)
  while (cache.size > MAX_ENTRIES) {
    const oldest = cache.keys().next()
    if (oldest.done) break
    cache.delete(oldest.value)
  }
}

export function __resetVerifyCache(): void {
  cache.clear()
}
