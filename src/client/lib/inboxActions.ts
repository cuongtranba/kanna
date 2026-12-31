import type { InboxThread } from "#shared/inbox/types.ts"
import type { CommandPort } from "#client/ports/commandPort.ts"
import { useInboxStore } from "#client/stores/inboxStore.ts"
import { pendingActionKey, runPendingAction } from "#client/stores/pendingActionsStore.ts"
import { sendCommandWithFeedback } from "#client/lib/commandFeedback.ts"
import { formatSnoozeUntil } from "#client/lib/inboxSnooze.ts"
import { noticeToasts, type NoticeToastPort } from "#client/stores/noticeToastStore.ts"

export function archiveActionKey(threadIds: readonly string[]): string {
  return pendingActionKey("inbox.archive", ...threadIds)
}

export function readActionKey(threadIds: readonly string[], read: boolean): string {
  return pendingActionKey(read ? "inbox.markRead" : "inbox.markUnread", ...threadIds)
}

function archivedTitle(count: number): string {
  return count === 1 ? "Archived" : `Archived ${String(count)} threads`
}

function undoArchive(socket: CommandPort | null, threadIds: readonly string[]): void {
  runPendingAction(pendingActionKey("inbox.unarchive", ...threadIds), async () => {
    for (const threadId of threadIds) await sendCommandWithFeedback(socket, { type: "inbox.unarchive", threadId })
  })
}

export function archiveInboxThreads(
  socket: CommandPort | null,
  threadIds: readonly string[],
  onArchived: () => void,
  toast: NoticeToastPort = noticeToasts,
): void {
  if (threadIds.length === 0) return
  runPendingAction(archiveActionKey(threadIds), async () => {
    await sendCommandWithFeedback(socket, { type: "inbox.archive", threadIds: [...threadIds] })
    onArchived()
    toast.show({
      tone: "muted",
      title: archivedTitle(threadIds.length),
      action: { label: "Undo", run: () => undoArchive(socket, threadIds) },
    })
  })
}

export function snoozeActionKey(threadIds: readonly string[]): string {
  return pendingActionKey("inbox.snooze", ...threadIds)
}

export function unsnoozeActionKey(threadId: string): string {
  return pendingActionKey("inbox.unsnooze", threadId)
}

function snoozedTitle(count: number, until: number, now: number): string {
  const when = formatSnoozeUntil(until, now)
  return count === 1 ? `Snoozed until ${when}` : `Snoozed ${String(count)} threads until ${when}`
}

function undoSnooze(socket: CommandPort | null, threadIds: readonly string[]): void {
  runPendingAction(pendingActionKey("inbox.unsnooze", ...threadIds), async () => {
    for (const threadId of threadIds) await sendCommandWithFeedback(socket, { type: "inbox.unsnooze", threadId })
  })
}

export function snoozeInboxThreads(
  socket: CommandPort | null,
  threadIds: readonly string[],
  until: number,
  onSnoozed: () => void,
  toast: NoticeToastPort = noticeToasts,
  now: number = Date.now(),
): void {
  if (threadIds.length === 0) return
  runPendingAction(snoozeActionKey(threadIds), async () => {
    await sendCommandWithFeedback(socket, { type: "inbox.snooze", threadIds: [...threadIds], until })
    onSnoozed()
    toast.show({
      tone: "muted",
      title: snoozedTitle(threadIds.length, until, now),
      action: { label: "Undo", run: () => undoSnooze(socket, threadIds) },
    })
  })
}

export function unsnoozeInboxThread(socket: CommandPort | null, threadId: string): void {
  runPendingAction(unsnoozeActionKey(threadId), async () => {
    await sendCommandWithFeedback(socket, { type: "inbox.unsnooze", threadId })
  })
}

export function setInboxThreadsRead(
  socket: CommandPort | null,
  threadIds: readonly string[],
  read: boolean,
  onDone?: () => void,
): void {
  if (threadIds.length === 0) return
  const { selectedThreadId, holdUnread } = useInboxStore.getState()
  if (!read && selectedThreadId !== null && threadIds.includes(selectedThreadId)) holdUnread(selectedThreadId)
  runPendingAction(readActionKey(threadIds, read), async () => {
    const ids = [...threadIds]
    await sendCommandWithFeedback(socket, read ? { type: "inbox.markRead", ids } : { type: "inbox.markUnread", ids })
    onDone?.()
  })
}

export function toggleInboxThreadUnread(socket: CommandPort | null, thread: Pick<InboxThread, "id" | "unread">): void {
  setInboxThreadsRead(socket, [thread.id], thread.unread)
}

export function muteInboxSender(socket: CommandPort | null, threadId: string, muted: boolean): void {
  runPendingAction(pendingActionKey("inbox.muteSender", threadId), async () => {
    await sendCommandWithFeedback(socket, { type: "inbox.muteSender", threadId, muted })
  })
}

export function retryProblemActionKey(itemId: string): string {
  return pendingActionKey("inbox.retryProblem", itemId)
}

export function retryInboxProblem(socket: CommandPort | null, itemId: string, note: string): void {
  runPendingAction(retryProblemActionKey(itemId), async () => {
    const trimmed = note.trim()
    await sendCommandWithFeedback(socket, { type: "inbox.retryProblem", itemId, ...(trimmed.length === 0 ? {} : { note: trimmed }) })
    useInboxStore.getState().clearRetryNote(itemId)
  })
}

export function approveInboxProposal(socket: CommandPort | null, threadId: string, proposalId: string): void {
  runPendingAction(pendingActionKey("inbox.approveProposal", proposalId), async () => {
    await sendCommandWithFeedback(socket, { type: "inbox.approveProposal", threadId, proposalId })
  })
}
