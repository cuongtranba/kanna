const TOKEN = /\s*[\p{L}\p{N}\p{M}]{1,6}|\s+|[^\p{L}\p{N}\p{M}\s]\p{M}*/gu

export interface Replay {
  durationMs: number
  textAt(elapsedMs: number): string
}

export function createReplay(text: string, tokensPerSecond: number): Replay {
  const ends = Array.from(text.matchAll(TOKEN), (match) => match.index + match[0].length)
  return {
    durationMs: (ends.length / tokensPerSecond) * 1_000,
    textAt(elapsedMs) {
      const count = Math.min(ends.length, Math.floor((elapsedMs / 1_000) * tokensPerSecond))
      return count === ends.length ? text : text.slice(0, ends[count - 1] ?? 0)
    },
  }
}
