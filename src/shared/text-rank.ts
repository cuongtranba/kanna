export interface RankedText {
  headline: string
  body: string
}

const HEADLINE_WEIGHT = 3

function wordsOf(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
}

export function rankByQuery<T>(items: readonly T[], textOf: (item: T) => RankedText, query: string, limit: number): T[] {
  const terms = [...new Set(wordsOf(query))]
  const indexed = items.map((item) => {
    const text = textOf(item)
    return { item, headline: new Set(wordsOf(text.headline)), body: new Set(wordsOf(text.body)) }
  })
  const rarity = new Map(
    terms.map((term) => {
      const holders = indexed.filter((entry) => entry.headline.has(term) || entry.body.has(term)).length
      return [term, holders === 0 ? 0 : Math.log(1 + indexed.length / holders)]
    }),
  )
  return indexed
    .map((entry) => ({
      item: entry.item,
      score: terms.reduce(
        (score, term) =>
          score + (rarity.get(term) ?? 0) * ((entry.headline.has(term) ? HEADLINE_WEIGHT : 0) + (entry.body.has(term) ? 1 : 0)),
        0,
      ),
    }))
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((hit) => hit.item)
}
