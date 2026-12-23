import type { JsonValue } from "#shared/json.ts"

export const CLAUDE_AUTO_COMPACT_WINDOW_AUTO = "auto"

export const CLAUDE_AUTO_COMPACT_WINDOW_CHOICES = [
  100_000,
  200_000,
  300_000,
  400_000,
  500_000,
  600_000,
  700_000,
  800_000,
  900_000,
  1_000_000,
] as const

export type ClaudeAutoCompactWindow = typeof CLAUDE_AUTO_COMPACT_WINDOW_AUTO | number

export function isClaudeAutoCompactWindow(
  value: JsonValue | undefined,
): value is JsonValue & ClaudeAutoCompactWindow {
  return value === CLAUDE_AUTO_COMPACT_WINDOW_AUTO
    || CLAUDE_AUTO_COMPACT_WINDOW_CHOICES.some((tokens) => tokens === value)
}
