import { APP_NAME } from "#shared/branding.ts"
import { raisesNotification } from "#shared/inbox/policy.ts"
import type { InboxActivityItem, InboxThread } from "#shared/inbox/types.ts"
import type { PushPreferences, UpdateSnapshot } from "#shared/types.ts"
import { settingsSectionPath } from "#client/app/settingsSections.ts"
import { activitySubtitle, activityTitle, isFailedActivity } from "#client/lib/inboxPresentation.ts"
import { chatPath } from "#client/lib/paneTree/index.ts"
import type { SessionEntry } from "#client/lib/sessionIndex.ts"
import { statusLabel, type StatusTone } from "#client/lib/statusLabel.ts"

export const INBOX_PATH = "/inbox"

export interface AppNotice {
  id: string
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

const NEEDS_YOU_LABEL = statusLabel("waiting_for_user")
const FAILED_LABEL = statusLabel("failed")

function sessionNotice(entry: SessionEntry): AppNotice | null {
  const shared = {
    title: entry.title,
    source: entry.owner.label,
    at: entry.row.stateEnteredAt ?? entry.activityAt,
    path: chatPath(entry.chatId),
    chatId: entry.chatId,
    projectPath: entry.owner.localPath,
  }
  if (entry.status === "waiting_for_user") return { ...shared, id: `chat:${entry.chatId}:needs-you`, tone: "attention", label: NEEDS_YOU_LABEL, unread: true }
  if (entry.status === "failed") return { ...shared, id: `chat:${entry.chatId}:failed`, tone: "destructive", label: FAILED_LABEL, unread: entry.unread }
  if (entry.status === "idle" && entry.unread) return { ...shared, id: `chat:${entry.chatId}:finished`, tone: "muted", label: "Finished", unread: true }
  return null
}

function threadNotice(thread: InboxThread): AppNotice {
  return {
    id: `thread:${thread.id}`,
    tone: "attention",
    label: NEEDS_YOU_LABEL,
    title: thread.sender,
    source: `Inbox · ${thread.sourceName}`,
    at: thread.lastMessageAt,
    unread: thread.unread,
    path: `${INBOX_PATH}/${thread.id}`,
    chatId: thread.chatId ?? null,
    projectPath: null,
  }
}

function itemNotice(item: InboxActivityItem): AppNotice {
  const failed = isFailedActivity(item)
  return {
    id: `activity:${item.id}`,
    tone: failed ? "destructive" : "attention",
    label: failed ? FAILED_LABEL : NEEDS_YOU_LABEL,
    title: activityTitle(item),
    source: activitySubtitle(item),
    at: item.ts,
    unread: true,
    path: INBOX_PATH,
    chatId: item.chatId ?? null,
    projectPath: null,
  }
}

function updateNotice(update: UpdateSnapshot): AppNotice {
  return {
    id: `update:${update.latestVersion ?? "latest"}`,
    tone: "active",
    label: "Update",
    title: update.latestVersion === null ? `A new ${APP_NAME} is available` : `${APP_NAME} ${update.latestVersion} is available`,
    source: "Settings",
    at: update.lastCheckedAt,
    unread: false,
    path: settingsSectionPath("changelog"),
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
  const coveredChats = new Set(fromSessions.map((notice) => notice.chatId))
  const fromThreads = threads.filter((thread) => raisesNotification(thread) && !thread.muted).map(threadNotice)
  const fromItems = items
    .filter((item) => item.attention && item.unread && !(item.chatId !== undefined && coveredChats.has(item.chatId)))
    .map(itemNotice)
  const all = [...fromSessions, ...fromThreads, ...fromItems, ...(update?.updateAvailable ? [updateNotice(update)] : [])]
  return [...all.filter(needsYou).sort(newestFirst), ...all.filter((notice) => !needsYou(notice)).sort(newestFirst)]
}

export function isNoticeMuted(notice: Pick<AppNotice, "chatId" | "projectPath">, preferences: Pick<PushPreferences, "mutedChatIds" | "mutedProjectPaths"> | null): boolean {
  if (preferences === null) return false
  if (notice.chatId !== null && preferences.mutedChatIds.includes(notice.chatId)) return true
  return notice.projectPath !== null && preferences.mutedProjectPaths.includes(notice.projectPath)
}

export function arrivingNotices(known: ReadonlySet<string>, notices: readonly AppNotice[]): AppNotice[] {
  return notices.filter((notice) => notice.tone !== "active" && !known.has(notice.id))
}
