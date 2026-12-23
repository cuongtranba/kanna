import type { HydratedTranscriptMessage } from "#shared/transcript-types.ts"
import type { ResolvedTranscriptRow } from "#client/app/KannaTranscript.tsx"

export type TranscriptGapPx = 0 | 4 | 8 | 16 | 18 | 26 | 28

export type TranscriptRowTone = "user" | "assistant" | "tool" | "chrome" | "card"

export const TRANSCRIPT_ROW_TONE_BY_MESSAGE_KIND: Record<
  HydratedTranscriptMessage["kind"],
  TranscriptRowTone
> = {
  user_prompt: "user",

  assistant_text: "assistant",
  assistant_thinking: "assistant",
  compact_summary: "assistant",

  tool: "tool",

  system_init: "chrome",
  account_info: "chrome",
  result: "chrome",
  status: "chrome",
  compact_boundary: "chrome",
  context_cleared: "chrome",
  interrupted: "chrome",
  memory_loaded: "chrome",
  context_window_updated: "chrome",

  api_error: "card",
  policy_refusal: "card",
  pending_tool_request: "card",
  auto_continue_prompt: "card",
  unknown: "card",

  loop_disarmed: "card",

  cron_armed: "card",
  cron_command_error: "card",
  cron_run: "card",
  cron_list: "card",
  cron_run_skipped: "chrome",
  cron_job_change: "chrome",

  webhook_delivery: "card",
  inbound_delivery: "card",
}

export function transcriptRowTone(row: ResolvedTranscriptRow): TranscriptRowTone {
  if (row.kind === "tool-group") return "tool"
  if (row.completedTurn !== null) return "card"
  return TRANSCRIPT_ROW_TONE_BY_MESSAGE_KIND[row.message.kind] ?? "card"
}

export function getTranscriptGapAboveForTones(
  above: TranscriptRowTone | null,
  below: TranscriptRowTone,
): TranscriptGapPx {
  if (above === null) return 0

  if (above === "chrome" && below === "chrome") return 0
  if (above === "chrome" || below === "chrome") return 4

  if (above === "user" && below === "user") return 4
  if (below === "user") return 28
  if (above === "user") return 26

  if (above === "tool" && below === "tool") return 0

  if (above === "assistant" && below === "tool") return 4
  if (above === "tool" && below === "assistant") return 4

  if (above === "assistant" && below === "assistant") return 16

  return 18
}

export function getTranscriptRowGapAbove(
  above: ResolvedTranscriptRow | null,
  below: ResolvedTranscriptRow,
): TranscriptGapPx {
  return getTranscriptGapAboveForTones(
    above ? transcriptRowTone(above) : null,
    transcriptRowTone(below),
  )
}

export const TRANSCRIPT_GAP_CLASS: Record<TranscriptGapPx, string> = {
  0: "pb-0",
  4: "pb-1",
  8: "pb-2",
  16: "pb-4",
  18: "pb-4.5",
  26: "pb-6.5",
  28: "pb-7",
}

export function buildTranscriptGapClassMap(
  rows: readonly ResolvedTranscriptRow[],
): Map<string, string> {
  const gapById = new Map<string, string>()

  rows.forEach((row, index) => {
    const below = rows[index + 1]
    const gap = below === undefined ? 0 : getTranscriptRowGapAbove(row, below)
    gapById.set(row.id, TRANSCRIPT_GAP_CLASS[gap])
  })

  return gapById
}
