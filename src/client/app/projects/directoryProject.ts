import { formatSidebarAgeLabel } from "../../lib/formatters"
import type { ProjectActivity } from "../../lib/sessionIndex"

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
  const age = formatSidebarAgeLabel(activity.lastActivityAt, nowMs)
  if (age === null) return "New"
  return age === "now" ? "Just now" : `${age} ago`
}
