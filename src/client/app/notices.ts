import { chatHasPendingWork } from "#shared/chat-activity.ts"
import { raisesNotification } from "#shared/inbox/policy.ts"
import type { InboxActivityItem, InboxThread } from "#shared/inbox/types.ts"
import { activityNotificationKind, INBOX_PATH, NOTIFICATIONS, UPDATE_PATH, updateTitle, type NotificationKind } from "#shared/notifications.ts"
import type { StatusTone } from "#shared/status-tone.ts"
import type { UpdateSnapshot } from "#shared/types.ts"
import { activitySubtitle, activityTitle } from "#client/lib/inboxPresentation.ts"
import { chatPath } from "#client/lib/paneTree/index.ts"
import type { SessionEntry } from "#client/lib/sessionIndex.ts"

export interface AppNotice {
  id: string
  kind: NotificationKind
  tone: StatusTone
  label: string
  title: string
  source: string
  at: number | null
  unread: boolean
  path: string
  chatId: string | null
  projectPath: string | null
}

export interface NoticeSources {
  sessions: readonly SessionEntry[]
  threads: readonly InboxThread[]
  items: readonly InboxActivityItem[]
  update: UpdateSnapshot | null
}

function presentation(kind: NotificationKind): Pick<AppNotice, "kind" | "tone" | "label"> {
  return { kind, tone: NOTIFICATIONS[kind].tone, label: NOTIFICATIONS[kind].label }
}

function sessionNotice(entry: SessionEntry): AppNotice | null {
  const shared = {
    title: entry.title,
    source: entry.owner.label,
    at: entry.row.stateEnteredAt ?? entry.activityAt,
    path: chatPath(entry.chatId),
    chatId: entry.chatId,
    projectPath: entry.owner.localPath,
  }
  if (entry.status === "waiting_for_user") return { ...shared, id: `chat:${entry.chatId}:needs-you`, ...presentation("waiting_for_user"), unread: true }
  if (entry.status === "failed") return { ...shared, id: `chat:${entry.chatId}:failed`, ...presentation("failed"), unread: entry.unread }
  if (entry.status === "idle" && entry.unread && !chatHasPendingWork(entry.row.activity)) return { ...shared, id: `chat:${entry.chatId}:finished`, ...presentation("completed"), unread: true }
  return null
}

function threadNotice(thread: InboxThread): AppNotice {
  return {
    id: `thread:${thread.id}`,
    ...presentation("inbox"),
    title: thread.sender,
    source: `Inbox · ${thread.sourceName}`,
    at: thread.lastMessageAt,
    unread: thread.unread,
    path: `${INBOX_PATH}/${thread.id}`,
    chatId: thread.chatId ?? null,
    projectPath: null,
  }
}

function itemNotice(item: InboxActivityItem, projectPath: string | null): AppNotice {
  return {
    id: `activity:${item.id}`,
    ...presentation(activityNotificationKind(item)),
    title: activityTitle(item),
    source: activitySubtitle(item),
    at: item.ts,
    unread: true,
    path: INBOX_PATH,
    chatId: item.chatId ?? null,
    projectPath,
  }
}

function updateNotice(update: UpdateSnapshot): AppNotice {
  return {
    id: `update:${update.latestVersion ?? "latest"}`,
    ...presentation("update"),
    title: updateTitle(update.latestVersion),
    source: "Settings",
    at: update.lastCheckedAt,
    unread: false,
    path: UPDATE_PATH,
    chatId: null,
    projectPath: null,
  }
}

export function needsYou(notice: Pick<AppNotice, "tone">): boolean {
  return notice.tone === "attention"
}

function newestFirst(left: AppNotice, right: AppNotice): number {
  return (right.at ?? 0) - (left.at ?? 0) || (left.id < right.id ? -1 : 1)
}

export function deriveNotices({ sessions, threads, items, update }: NoticeSources): AppNotice[] {
  const fromSessions = sessions.flatMap((entry) => sessionNotice(entry) ?? [])
  const pathByChat = new Map(sessions.map((entry) => [entry.chatId, entry.owner.localPath]))
  const coveredChats = new Set(fromSessions.map((notice) => notice.chatId))
  const fromThreads = threads.filter((thread) => raisesNotification(thread) && !thread.muted).map(threadNotice)
  const fromItems = items
    .filter((item) => item.attention && item.unread && !(item.chatId !== undefined && coveredChats.has(item.chatId)))
    .map((item) => itemNotice(item, pathByChat.get(item.chatId ?? "") ?? null))
  const all = [...fromSessions, ...fromThreads, ...fromItems, ...(update?.updateAvailable ? [updateNotice(update)] : [])]
  return [...all.filter(needsYou).sort(newestFirst), ...all.filter((notice) => !needsYou(notice)).sort(newestFirst)]
}

export function arrivingNotices(known: ReadonlySet<string>, notices: readonly AppNotice[]): AppNotice[] {
  return notices.filter((notice) => NOTIFICATIONS[notice.kind].toast && !known.has(notice.id))
}
