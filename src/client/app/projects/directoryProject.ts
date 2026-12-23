import { formatAgoLabel } from "#client/lib/formatters.ts"
import type { ProjectActivity } from "#client/lib/sessionIndex.ts"

export interface DirectoryProject {
  projectId: string
  label: string
  localPath: string
  starred: boolean
  activity: ProjectActivity
  folderMissing?: boolean
}

export function sessionCountLabel(count: number): string {
  return `${count} ${count === 1 ? "session" : "sessions"}`
}

export function lastActivityLabel(activity: ProjectActivity, nowMs: number): string {
  if (activity.lastActivityAt === null) return "New"
  return formatAgoLabel(activity.lastActivityAt, nowMs) ?? "New"
}
