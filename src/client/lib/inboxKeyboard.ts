import { KEYBINDING_DEFINITIONS, keybindingActionsIn, type KeybindingAction } from "#shared/app-settings-types.ts"
import type { InboxRecord } from "#client/lib/inboxFilter.ts"

export const INBOX_SHORTCUT_ACTIONS: readonly KeybindingAction[] = keybindingActionsIn("inbox")

export function adjacentThreadId(records: readonly InboxRecord[], selectedId: string | null, delta: 1 | -1): string | null {
  const ids = records.flatMap((record) => (record.kind === "thread" ? [record.id] : []))
  if (ids.length === 0) return null
  const index = selectedId === null ? -1 : ids.indexOf(selectedId)
  if (index === -1) return delta === 1 ? (ids[0] ?? null) : (ids.at(-1) ?? null)
  return ids[index + delta] ?? null
}

export function inboxShortcutLabel(action: KeybindingAction): string {
  return KEYBINDING_DEFINITIONS[action].label.replace(/^Inbox: /, "")
}
