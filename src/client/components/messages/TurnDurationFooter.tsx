import { formatTurnDuration } from "#client/lib/formatDuration.ts"
import { RuledLabel } from "#client/components/messages/shared.tsx"

interface Props {
  durationMs: number
  prefix?: string
}

export function TurnDurationFooter({ durationMs, prefix = "Worked for" }: Props) {
  if (durationMs <= 0) return null
  return <RuledLabel>{prefix} {formatTurnDuration(durationMs)}</RuledLabel>
}
