import { timestamped } from "#shared/transcript-entry.ts"
import type { TranscriptEntry } from "#shared/transcript-types.ts"

export function retractionEntries(
  retractedMessageIds: readonly string[],
  source: { messageId?: string; debugRaw?: string },
): TranscriptEntry[] {
  const ids = retractedMessageIds.filter((id) => id.length > 0)
  if (ids.length === 0) return []
  return [timestamped({
    kind: "status",
    ...source,
    status: `Retracted ${ids.length} earlier message${ids.length === 1 ? "" : "s"}`,
    hidden: true,
    retractedMessageIds: ids,
  })]
}

export function withoutRetractedEntries(entries: readonly TranscriptEntry[]): TranscriptEntry[] {
  const retracted = new Set(entries.flatMap((entry) => (entry.kind === "status" ? entry.retractedMessageIds ?? [] : [])))
  return entries.filter((entry) => entry.messageId === undefined || !retracted.has(entry.messageId))
}
