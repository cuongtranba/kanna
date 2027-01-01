import { isJsonArray, isJsonObject, safeJsonParse, type JsonObject, type JsonValue } from "#shared/json.ts"

export interface SpeechWord {
  readonly text: string
  readonly joinsPrevious: boolean
}

export type SpeechEvent =
  | { readonly type: "commit"; readonly words: readonly SpeechWord[] }
  | { readonly type: "partial"; readonly words: readonly SpeechWord[] }

function wordsOf(value: JsonValue | undefined): SpeechWord[] {
  if (value === undefined || !isJsonArray(value)) return []
  return value.flatMap((entry) => {
    if (!isJsonObject(entry) || typeof entry.text !== "string") return []
    return [{ text: entry.text, joinsPrevious: entry.join === true }]
  })
}

function eventOf(entry: JsonObject): SpeechEvent | null {
  if (entry.type === "commit") return { type: "commit", words: wordsOf(entry.words) }
  if (entry.type === "partial") return { type: "partial", words: [...wordsOf(entry.open), ...wordsOf(entry.tail)] }
  return null
}

export function parseSpeechEvents(json: string): SpeechEvent[] {
  const parsed = safeJsonParse(json)
  if (parsed === null || !isJsonArray(parsed)) return []
  return parsed.flatMap((entry) => {
    const event = isJsonObject(entry) ? eventOf(entry) : null
    return event ? [event] : []
  })
}

export function wordsToText(words: readonly SpeechWord[]): string {
  return words.reduce((text, word) => (text.length > 0 && !word.joinsPrevious ? `${text} ${word.text}` : text + word.text), "")
}
