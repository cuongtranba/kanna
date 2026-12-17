import { DEFAULT_CHAT_TITLE } from "#shared/types.ts"
import type { ClaudeSessionRecord, ClaudeSessionUserRecord } from "#server/claude-session-types.ts"

const IMPORTED_SESSION_TITLE = "Imported session"
const TITLE_MAX_LENGTH = 60
const SYNTHETIC_OPENER_TAGS = ["<local-command-caveat>", "<command-message>"] as const

export interface ClaudeSessionTitleSources {
  readonly customTitle: string | null
  readonly summary: string | null
  readonly firstUserText: string | null
}

const NO_TITLE_SOURCES: ClaudeSessionTitleSources = { customTitle: null, summary: null, firstUserText: null }

function trimmedOrNull(text: string | undefined): string | null {
  const trimmed = text?.trim()
  return trimmed ? trimmed : null
}

function firstUserText(content: ClaudeSessionUserRecord["content"]): string | null {
  if (typeof content === "string") return trimmedOrNull(content)
  for (const block of content) {
    if (block.type !== "text") continue
    const trimmed = trimmedOrNull(block.text)
    if (trimmed) return trimmed
  }
  return null
}

function isSyntheticClaudeUserText(text: string): boolean {
  return SYNTHETIC_OPENER_TAGS.some((tag) => text.startsWith(tag))
}

function foldRecord(sources: ClaudeSessionTitleSources, record: ClaudeSessionRecord): ClaudeSessionTitleSources {
  switch (record.type) {
    case "custom-title": {
      const customTitle = trimmedOrNull(record.customTitle)
      return customTitle ? { ...sources, customTitle } : sources
    }
    case "summary": {
      const summary = trimmedOrNull(record.summary)
      return summary ? { ...sources, summary } : sources
    }
    case "user": {
      if (sources.firstUserText) return sources
      const text = firstUserText(record.content)
      return text && !isSyntheticClaudeUserText(text) ? { ...sources, firstUserText: text } : sources
    }
    default:
      return sources
  }
}

export function foldTitleSources(
  records: readonly ClaudeSessionRecord[],
  from: ClaudeSessionTitleSources = NO_TITLE_SOURCES,
): ClaudeSessionTitleSources {
  return records.reduce(foldRecord, from)
}

function truncated(text: string | null): string | null {
  return text === null ? null : text.slice(0, TITLE_MAX_LENGTH).trim()
}

export function importedChatTitle(sources: ClaudeSessionTitleSources): string {
  return truncated(sources.customTitle)
    ?? truncated(sources.summary)
    ?? truncated(sources.firstUserText)
    ?? IMPORTED_SESSION_TITLE
}

function titlesAnEarlierImportGave(sources: ClaudeSessionTitleSources): Set<string> {
  const userTitle = truncated(sources.firstUserText)
  const summaryTitle = truncated(sources.summary)
  return new Set([
    summaryTitle ?? userTitle ?? IMPORTED_SESSION_TITLE,
    userTitle ?? IMPORTED_SESSION_TITLE,
    IMPORTED_SESSION_TITLE,
    DEFAULT_CHAT_TITLE,
  ])
}

export function importedTitleBackfill(currentTitle: string, sources: ClaudeSessionTitleSources): string | null {
  const title = importedChatTitle(sources)
  if (currentTitle === title) return null
  return titlesAnEarlierImportGave(sources).has(currentTitle) ? title : null
}
