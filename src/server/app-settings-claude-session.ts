import type { JsonValue } from "#shared/json.ts"
import {
  CLAUDE_AUTO_COMPACT_WINDOW_AUTO,
  isClaudeAutoCompactWindow,
  type ClaudeAutoCompactWindow,
} from "#shared/settings/claude-auto-compact-window.ts"
import { normalizeBooleanSetting } from "#server/app-settings-boolean.ts"

export interface ClaudeSessionSettingsFile {
  claudeCodeMode?: boolean
  workspaceBoundaryForNewProjects?: boolean
  claudeAutoCompactWindow?: JsonValue
}

export interface ClaudeSessionSettings {
  claudeCodeMode: boolean
  workspaceBoundaryForNewProjects: boolean
  claudeAutoCompactWindow: ClaudeAutoCompactWindow
}

function normalizeClaudeAutoCompactWindow(value: JsonValue | undefined, warnings: string[]): ClaudeAutoCompactWindow {
  if (isClaudeAutoCompactWindow(value)) return value
  if (value !== undefined) {
    warnings.push(`claudeAutoCompactWindow must be "auto" or a multiple of 100000 from 100000 to 1000000; using "auto"`)
  }
  return CLAUDE_AUTO_COMPACT_WINDOW_AUTO
}

export function normalizeClaudeSessionSettings(
  source: ClaudeSessionSettingsFile | null,
  warnings: string[],
): ClaudeSessionSettings {
  return {
    claudeCodeMode: normalizeBooleanSetting("claudeCodeMode", source?.claudeCodeMode, true, warnings),
    workspaceBoundaryForNewProjects: normalizeBooleanSetting("workspaceBoundaryForNewProjects", source?.workspaceBoundaryForNewProjects, false, warnings),
    claudeAutoCompactWindow: normalizeClaudeAutoCompactWindow(source?.claudeAutoCompactWindow, warnings),
  }
}
