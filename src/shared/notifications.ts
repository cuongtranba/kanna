import { APP_NAME } from "#shared/branding.ts"
import type { InboxActivityItem } from "#shared/inbox/types.ts"
import { namedBusSubject } from "#shared/service-bus/subjects.ts"
import type { StatusTone } from "#shared/status-tone.ts"
import type { PushPreferences } from "#shared/types.ts"

const HOUR_SECONDS = 60 * 60
const DAY_SECONDS = 24 * HOUR_SECONDS

interface NotificationRule {
  label: string
  tone: StatusTone
  toast: boolean
  device: { urgency: "low" | "normal" | "high"; lifetimeSeconds: number }
}

export const NOTIFICATIONS = {
  waiting_for_user: { label: "Needs you", tone: "attention", toast: true, device: { urgency: "high", lifetimeSeconds: DAY_SECONDS } },
  inbox: { label: "Needs you", tone: "attention", toast: true, device: { urgency: "high", lifetimeSeconds: DAY_SECONDS } },
  inbox_proposal: { label: "Agent wants to reply", tone: "attention", toast: true, device: { urgency: "high", lifetimeSeconds: DAY_SECONDS } },
  failed: { label: "Failed", tone: "destructive", toast: true, device: { urgency: "high", lifetimeSeconds: DAY_SECONDS } },
  background_failure: { label: "Failed", tone: "destructive", toast: true, device: { urgency: "normal", lifetimeSeconds: DAY_SECONDS } },
  problem: { label: "Needs you", tone: "attention", toast: true, device: { urgency: "normal", lifetimeSeconds: DAY_SECONDS } },
  completed: { label: "Finished", tone: "muted", toast: true, device: { urgency: "normal", lifetimeSeconds: 12 * HOUR_SECONDS } },
  update: { label: "Update", tone: "active", toast: false, device: { urgency: "low", lifetimeSeconds: DAY_SECONDS } },
} as const satisfies Record<string, NotificationRule>

export type NotificationKind = keyof typeof NOTIFICATIONS

export const PRESENCE_LEASE_MS = 45_000
export const PRESENCE_RENEW_MS = 20_000

export const INBOX_PATH = "/inbox"
export const UPDATE_PATH = "/settings/changelog"

export function notificationHeadline(kind: NotificationKind, title: string): string {
  return `${NOTIFICATIONS[kind].label}: ${title}`
}

export function updateTitle(version: string | null): string {
  return version === null ? `A new ${APP_NAME} is available` : `${APP_NAME} ${version} is available`
}

export interface NotificationSubject {
  chatId: string | null
  projectPath: string | null
}

export function isSilenced(subject: NotificationSubject, preferences: Pick<PushPreferences, "mutedChatIds" | "mutedProjectPaths"> | null): boolean {
  if (preferences === null) return false
  if (subject.chatId !== null && preferences.mutedChatIds.includes(subject.chatId)) return true
  return subject.projectPath !== null && preferences.mutedProjectPaths.includes(subject.projectPath)
}

const ACTIVITY_KINDS: Readonly<Record<string, NotificationKind>> = {
  [namedBusSubject("toolRequestPut")]: "waiting_for_user",
  [namedBusSubject("turnFailed")]: "failed",
  [namedBusSubject("harnessProblem")]: "problem",
}

export function activityNotificationKind(item: Pick<InboxActivityItem, "subject">): NotificationKind {
  return ACTIVITY_KINDS[item.subject] ?? "background_failure"
}

export function isReportedByItsChat(item: Pick<InboxActivityItem, "subject">): boolean {
  const kind = activityNotificationKind(item)
  return kind === "waiting_for_user" || kind === "failed"
}
