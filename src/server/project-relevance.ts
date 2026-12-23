const WORD = /[^\W_]{2,}/gu
export const INDEXED_CHARS = 4_000
const TERM_SATURATION = 1.2
const LENGTH_WEIGHT = 0.75
const MATCH_LIMIT = 12
const MATCH_DECAY = 0.8
const FULL_TEXT_SCORE = 12
const RECENT_SESSION_LIMIT = 60
const RECENCY_SCALE_MS = 3 * 24 * 60 * 60 * 1_000
const MIN_NAME_LENGTH = 4
const TEXT_WEIGHT = 0.5
const NAME_WEIGHT = 2
const RECENCY_WEIGHT = 0.6

export interface RelevanceProject {
  id: string
  title: string
  localPath: string
}

export interface RelevanceSession {
  projectId: string
  startedAt: number
  text: string
}

export interface RankedProject {
  project: RelevanceProject
  score: number
}

export interface ProjectRelevance {
  ranked: RankedProject[]
  similar: RelevanceSession[]
}

interface IndexedText {
  projectId: string
  session: RelevanceSession | null
  counts: ReadonlyMap<string, number>
  length: number
}

function wordsOf(text: string): string[] {
  return text.slice(0, INDEXED_CHARS).toLowerCase().match(WORD) ?? []
}

function indexText(projectId: string, session: RelevanceSession | null, text: string): IndexedText {
  const counts = new Map<string, number>()
  const words = wordsOf(text)
  for (const word of words) counts.set(word, (counts.get(word) ?? 0) + 1)
  return { projectId, session, counts, length: words.length }
}

function folderName(localPath: string): string {
  return localPath.split(/[\\/]/).filter(Boolean).at(-1) ?? localPath
}

function namesProject(message: string, project: RelevanceProject): boolean {
  if (message.includes(project.localPath.toLowerCase())) return true
  return [project.title, folderName(project.localPath)].some((raw) => {
    const name = raw.toLowerCase()
    if (name.length < MIN_NAME_LENGTH) return false
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    return new RegExp(`(?<![\\w-])${escaped}(?![\\w-])`, "u").test(message)
  })
}

function matchTexts(message: string, texts: readonly IndexedText[]): Array<{ text: IndexedText; score: number }> {
  const averageLength = texts.reduce((sum, text) => sum + text.length, 0) / Math.max(1, texts.length)
  const weights = new Map<string, number>()
  for (const word of new Set(wordsOf(message))) {
    const holders = texts.filter((text) => text.counts.has(word)).length
    if (holders > 0) weights.set(word, Math.log(1 + (texts.length - holders + 0.5) / (holders + 0.5)))
  }
  return texts
    .map((text) => {
      const damping = TERM_SATURATION * (1 - LENGTH_WEIGHT + LENGTH_WEIGHT * text.length / averageLength)
      let score = 0
      for (const [word, weight] of weights) {
        const count = text.counts.get(word) ?? 0
        score += weight * count * (TERM_SATURATION + 1) / (count + damping)
      }
      return { text, score }
    })
    .filter((match) => match.score > 0)
    .sort((left, right) => right.score - left.score)
    .slice(0, MATCH_LIMIT)
}

function shares(totals: ReadonlyMap<string, number>, whole: number): (projectId: string) => number {
  return (projectId) => (whole === 0 ? 0 : (totals.get(projectId) ?? 0) / whole)
}

function addTo(totals: Map<string, number>, key: string, amount: number): void {
  totals.set(key, (totals.get(key) ?? 0) + amount)
}

export function rankProjects(message: string, projects: readonly RelevanceProject[], sessions: readonly RelevanceSession[], now: number): ProjectRelevance {
  const texts = [
    ...projects.map((project) => indexText(project.id, null, `${project.title} ${folderName(project.localPath)}`)),
    ...sessions.map((session) => indexText(session.projectId, session, session.text)),
  ].filter((text) => text.length > 0)
  const matches = matchTexts(message, texts)
  const best = matches[0]?.score ?? 0

  const textTotals = new Map<string, number>()
  matches.forEach((match, rank) => addTo(textTotals, match.text.projectId, match.score * MATCH_DECAY ** rank))
  const textShare = shares(textTotals, Math.max(0, ...textTotals.values()))
  const textTrust = Math.min(1, best / FULL_TEXT_SCORE)

  const recentTotals = new Map<string, number>()
  const newest = [...sessions].sort((left, right) => right.startedAt - left.startedAt).slice(0, RECENT_SESSION_LIMIT)
  for (const session of newest) addTo(recentTotals, session.projectId, Math.exp(-Math.max(0, now - session.startedAt) / RECENCY_SCALE_MS))
  const recentShare = shares(recentTotals, [...recentTotals.values()].reduce((sum, value) => sum + value, 0))

  const lowered = message.toLowerCase()
  const ranked = projects
    .map((project) => ({
      project,
      score: TEXT_WEIGHT * textTrust * textShare(project.id)
        + (namesProject(lowered, project) ? NAME_WEIGHT : 0)
        + RECENCY_WEIGHT * recentShare(project.id),
    }))
    .sort((left, right) => right.score - left.score)
  return { ranked, similar: matches.flatMap((match) => (match.text.session === null ? [] : [match.text.session])) }
}
