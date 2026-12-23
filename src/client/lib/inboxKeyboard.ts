import type { KeybindingAction } from "#shared/app-settings-types.ts"
import type { InboxRecord } from "#client/lib/inboxFilter.ts"
import { isTypingTarget } from "#client/components/panes/paneKeyboard.ts"
import { KEYBINDING_ACTION_LABELS } from "#client/lib/keybindings.ts"

export type InboxKeyCommand =
  | "nextThread"
  | "prevThread"
  | "focusComposer"
  | "archiveThread"
  | "toggleUnread"
  | "toggleSelect"
  | "snoozeThread"
  | "approveProposal"
  | "closeThread"
  | "focusSearch"
  | "showShortcuts"

export const INBOX_KEY_COMMANDS: ReadonlyArray<readonly [KeybindingAction, InboxKeyCommand]> = [
  ["inboxNextThread", "nextThread"],
  ["inboxPrevThread", "prevThread"],
  ["inboxFocusComposer", "focusComposer"],
  ["inboxArchiveThread", "archiveThread"],
  ["inboxToggleUnread", "toggleUnread"],
  ["inboxToggleSelect", "toggleSelect"],
  ["inboxSnoozeThread", "snoozeThread"],
  ["inboxApproveProposal", "approveProposal"],
  ["inboxCloseThread", "closeThread"],
  ["inboxFocusSearch", "focusSearch"],
  ["inboxShowShortcuts", "showShortcuts"],
]

export const INBOX_SHORTCUT_ACTIONS: readonly KeybindingAction[] = INBOX_KEY_COMMANDS.map(([action]) => action)

export function adjacentThreadId(records: readonly InboxRecord[], selectedId: string | null, delta: 1 | -1): string | null {
  const ids = records.flatMap((record) => (record.kind === "thread" ? [record.id] : []))
  if (ids.length === 0) return null
  const index = selectedId === null ? -1 : ids.indexOf(selectedId)
  if (index === -1) return delta === 1 ? (ids[0] ?? null) : (ids.at(-1) ?? null)
  return ids[index + delta] ?? null
}

export function inboxShortcutLabel(action: KeybindingAction): string {
  return KEYBINDING_ACTION_LABELS[action].replace(/^Inbox: /, "")
}

export function isInboxTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target instanceof HTMLInputElement && target.type === "checkbox") return false
  return isTypingTarget(target)
}
