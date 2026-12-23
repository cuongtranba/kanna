import type { AgentProvider, KannaStatus, LocalProjectsSnapshot, SidebarChatRow, SidebarData, SidebarProjectGroup, StackSummary } from "#shared/types.ts"
import { allProjectGroups } from "#shared/sidebar-data.ts"
import { shortenHomePath } from "#client/lib/pathUtils.ts"

export const SESSION_FILTERS = ["all", "needs_you", "running", "failed", "idle"] as const
export type SessionFilter = (typeof SESSION_FILTERS)[number]

const SESSION_FILTER_LABELS: Readonly<Record<SessionFilter, string>> = {
  all: "All",
  needs_you: "Needs you",
  running: "Running",
  failed: "Failed",
  idle: "Idle",
}

export function sessionFilterLabel(filter: SessionFilter): string {
  return SESSION_FILTER_LABELS[filter]
}

export type SessionOwner =
  | { kind: "project"; projectId: string; name: string; localPath: string; label: string }
  | { kind: "stack"; stackId: string; projectId: string; name: string; label: string }

export interface SessionEntry {
  chatId: string
  title: string
  status: KannaStatus
  unread: boolean
  provider: AgentProvider | null
  activityAt: number
  pinnedAt: number | null
  archived: boolean
  owner: SessionOwner
  duplicateTag: string | null
  row: SidebarChatRow
}

export interface SessionIndex {
  sessions: SessionEntry[]
  archived: SessionEntry[]
  byId: ReadonlyMap<string, SessionEntry>
}

export interface RailSessionLists {
  pinned: SessionEntry[]
  recent: SessionEntry[]
  hiddenCount: number
}

function pathSegments(localPath: string): string[] {
  return localPath.split(/[\\/]/).filter((segment) => segment.length > 0)
}

function folderName(localPath: string): string {
  return pathSegments(localPath).at(-1) ?? localPath
}

function suffixLabel(localPath: string, depth: number): string {
  const segments = pathSegments(localPath)
  const name = segments.at(-1) ?? localPath
  if (depth === 0) return name
  const parents = segments.slice(Math.max(0, segments.length - 1 - depth), -1)
  return parents.length > 0 ? `${name} · ${parents.join("/")}` : name
}

export function projectOwnerLabels(groups: readonly Pick<SidebarProjectGroup, "groupKey" | "localPath">[]): Map<string, string> {
  const byName = new Map<string, Array<Pick<SidebarProjectGroup, "groupKey" | "localPath">>>()
  for (const group of groups) {
    const name = folderName(group.localPath)
    const bucket = byName.get(name)
    if (bucket) bucket.push(group)
    else byName.set(name, [group])
  }

  const labels = new Map<string, string>()
  for (const [name, bucket] of byName) {
    if (bucket.length === 1) {
      for (const group of bucket) labels.set(group.groupKey, name)
      continue
    }
    const maxDepth = Math.max(...bucket.map((group) => pathSegments(group.localPath).length))
    let depth = 1
    while (depth < maxDepth && new Set(bucket.map((group) => suffixLabel(group.localPath, depth))).size < bucket.length) {
      depth += 1
    }
    for (const group of bucket) labels.set(group.groupKey, suffixLabel(group.localPath, depth))
  }
  return labels
}

export interface ProjectOption {
  projectId: string
  label: string
  localPath: string
  starred: boolean
  folderMissing: boolean
  displayPath: string
}

export function projectOptions(data: SidebarData, localProjects: LocalProjectsSnapshot | null): ProjectOption[] {
  const groups = allProjectGroups(data)
  const labels = projectOwnerLabels(groups)
  const missing = new Set((localProjects?.projects ?? []).flatMap((entry) => (entry.folderMissing ? [entry.localPath] : [])))
  return groups.map((group) => ({
    projectId: group.groupKey,
    label: labels.get(group.groupKey) ?? folderName(group.localPath),
    localPath: group.localPath,
    starred: group.starredAt !== undefined,
    folderMissing: missing.has(group.localPath),
    displayPath: shortenHomePath(group.localPath, localProjects?.machine.homeDir ?? ""),
  }))
}

function ownerOf(
  row: SidebarChatRow,
  group: SidebarProjectGroup,
  projectLabel: string,
  stacksById: ReadonlyMap<string, StackSummary>,
): SessionOwner {
  const stack = row.stackId ? stacksById.get(row.stackId) : undefined
  if (stack) {
    return { kind: "stack", stackId: stack.id, projectId: group.groupKey, name: stack.title, label: stack.title }
  }
  return {
    kind: "project",
    projectId: group.groupKey,
    name: folderName(group.localPath),
    localPath: group.localPath,
    label: projectLabel,
  }
}

function compareSessions(left: SessionEntry, right: SessionEntry): number {
  if (left.activityAt !== right.activityAt) return right.activityAt - left.activityAt
  if (left.row._creationTime !== right.row._creationTime) return right.row._creationTime - left.row._creationTime
  if (left.chatId === right.chatId) return 0
  return left.chatId < right.chatId ? -1 : 1
}

export function buildSessionIndex(data: SidebarData): SessionIndex {
  const groups = allProjectGroups(data)
  const labels = projectOwnerLabels(groups)
  const stacksById = new Map(data.stacks.map((stack) => [stack.id, stack]))
  const byId = new Map<string, SessionEntry>()
  const sessions: SessionEntry[] = []
  const archived: SessionEntry[] = []

  function admit(row: SidebarChatRow, group: SidebarProjectGroup, isArchived: boolean) {
    if (byId.has(row.chatId)) return
    const entry: SessionEntry = {
      chatId: row.chatId,
      title: row.title,
      status: row.status,
      unread: row.unread,
      provider: row.provider,
      activityAt: row.lastMessageAt ?? row._creationTime,
      pinnedAt: row.pinnedAt ?? null,
      archived: isArchived,
      owner: ownerOf(row, group, labels.get(group.groupKey) ?? folderName(group.localPath), stacksById),
      duplicateTag: null,
      row,
    }
    byId.set(row.chatId, entry)
    if (isArchived) archived.push(entry)
    else sessions.push(entry)
  }

  for (const group of groups) {
    for (const row of group.chats) admit(row, group, false)
    for (const row of group.previewChats) admit(row, group, false)
    for (const row of group.olderChats) admit(row, group, false)
  }
  for (const group of groups) {
    for (const row of group.archivedChats ?? []) admit(row, group, true)
  }

  sessions.sort(compareSessions)
  archived.sort(compareSessions)
  for (const [chatId, tag] of duplicateTitleTags(sessions)) {
    const entry = byId.get(chatId)
    if (entry) entry.duplicateTag = tag
  }
  return { sessions, archived, byId }
}

const DUPLICATE_TAG_MIN_LENGTH = 4

function sharesScope(left: SessionEntry, right: SessionEntry): boolean {
  return left.owner.projectId === right.owner.projectId || left.owner.label === right.owner.label
}

function shortIdTag(chatId: string, siblings: readonly SessionEntry[]): string {
  const hex = (id: string) => id.replaceAll("-", "")
  const own = hex(chatId)
  const others = siblings.filter((entry) => entry.chatId !== chatId).map((entry) => hex(entry.chatId))
  let length = DUPLICATE_TAG_MIN_LENGTH
  while (length < own.length && others.some((other) => other.startsWith(own.slice(0, length)))) length += 1
  return `#${own.slice(0, length)}`
}

function duplicateTitleTags(sessions: readonly SessionEntry[]): Map<string, string> {
  const byTitle = new Map<string, SessionEntry[]>()
  for (const entry of sessions) {
    const bucket = byTitle.get(entry.title)
    if (bucket) bucket.push(entry)
    else byTitle.set(entry.title, [entry])
  }
  const tags = new Map<string, string>()
  for (const bucket of byTitle.values()) {
    for (const entry of bucket) {
      if (bucket.some((other) => other !== entry && sharesScope(entry, other))) tags.set(entry.chatId, shortIdTag(entry.chatId, bucket))
    }
  }
  return tags
}

const INDEX_CACHE = new WeakMap<SidebarData, SessionIndex>()

export function sessionIndexOf(data: SidebarData): SessionIndex {
  const cached = INDEX_CACHE.get(data)
  if (cached) return cached
  const index = buildSessionIndex(data)
  INDEX_CACHE.set(data, index)
  return index
}

export function railSessionLists(index: SessionIndex, recentLimit: number): RailSessionLists {
  const pinned = index.sessions
    .filter((entry) => entry.pinnedAt !== null)
    .sort((left, right) => (right.pinnedAt ?? 0) - (left.pinnedAt ?? 0) || compareSessions(left, right))
  const unpinned = index.sessions.filter((entry) => entry.pinnedAt === null)
  const recent = unpinned.slice(0, Math.max(0, recentLimit))
  return { pinned, recent, hiddenCount: unpinned.length - recent.length }
}

export function sessionFilterOf(status: KannaStatus): Exclude<SessionFilter, "all"> {
  switch (status) {
    case "waiting_for_user": return "needs_you"
    case "starting":
    case "running": return "running"
    case "failed": return "failed"
    case "idle": return "idle"
  }
}

export const SESSION_ORDERS = ["newest", "oldest"] as const
export type SessionOrder = (typeof SESSION_ORDERS)[number]

export function sessionsInOrder(sessions: readonly SessionEntry[], order: SessionOrder): SessionEntry[] {
  return [...sessions].sort(order === "newest" ? compareSessions : (left, right) => compareSessions(right, left))
}

export function sessionsInFilter(sessions: readonly SessionEntry[], filter: SessionFilter): SessionEntry[] {
  if (filter === "all") return [...sessions]
  return sessions.filter((entry) => sessionFilterOf(entry.status) === filter)
}

export function countSessionsByFilter(sessions: readonly SessionEntry[]): Record<SessionFilter, number> {
  const counts: Record<SessionFilter, number> = { all: sessions.length, needs_you: 0, running: 0, failed: 0, idle: 0 }
  for (const entry of sessions) counts[sessionFilterOf(entry.status)] += 1
  return counts
}

export interface ProjectOverviewLists {
  waiting: SessionEntry[]
  recent: SessionEntry[]
}

export function projectOverviewLists(sessions: readonly SessionEntry[], recentLimit: number): ProjectOverviewLists {
  const waiting: SessionEntry[] = []
  const recent: SessionEntry[] = []
  for (const entry of sessions) {
    if (sessionFilterOf(entry.status) === "needs_you") waiting.push(entry)
    else if (recent.length < recentLimit) recent.push(entry)
  }
  return { waiting, recent }
}

export interface ProjectActivity {
  counts: Record<SessionFilter, number>
  lastActivityAt: number | null
}

export const NO_PROJECT_ACTIVITY: ProjectActivity = { counts: { all: 0, needs_you: 0, running: 0, failed: 0, idle: 0 }, lastActivityAt: null }

export function projectActivityById(sessions: readonly SessionEntry[]): Map<string, ProjectActivity> {
  const byProject = new Map<string, SessionEntry[]>()
  for (const entry of sessions) {
    const bucket = byProject.get(entry.owner.projectId)
    if (bucket) bucket.push(entry)
    else byProject.set(entry.owner.projectId, [entry])
  }
  const activity = new Map<string, ProjectActivity>()
  for (const [projectId, entries] of byProject) {
    activity.set(projectId, { counts: countSessionsByFilter(entries), lastActivityAt: Math.max(...entries.map((entry) => entry.activityAt)) })
  }
  return activity
}

export function sessionsOwnedBy(sessions: readonly SessionEntry[], projectId: string): SessionEntry[] {
  return sessions.filter((entry) => entry.owner.kind === "project" && entry.owner.projectId === projectId)
}

export function sessionsInProject(sessions: readonly SessionEntry[], projectId: string): SessionEntry[] {
  return sessions.filter((entry) => entry.owner.projectId === projectId)
}

export function sessionsInStack(sessions: readonly SessionEntry[], stackId: string): SessionEntry[] {
  return sessions.filter((entry) => entry.owner.kind === "stack" && entry.owner.stackId === stackId)
}
