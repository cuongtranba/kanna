import type {
  KeybindingAction,
  KeybindingsSnapshot,
  LocalProjectSummary,
  SidebarChatRow,
  SidebarData,
  SidebarProjectGroup,
} from "#shared/types.ts"
import { actionMatchesEvent } from "#client/lib/keybindings.ts"
import { fileNameOfPath } from "#client/lib/pathUtils.ts"
import { allProjectGroups } from "#shared/sidebar-data.ts"
import type { SessionEntry } from "#client/lib/sessionIndex.ts"

export const TERMINAL_CONTAINER_SELECTOR = ".kanna-terminal"

export interface QuickSwitcherProject {
  projectId: string | null
  name: string
  localPath: string
  starred: boolean
  sessionCount: number
  lastActivityAt: number
}

export interface QuickSwitcherSession {
  chatId: string
  title: string
  status: SidebarChatRow["status"]
  unread: boolean
  lastMessageAt: number | undefined
}

const MATCH_PREFIX = 4000
const MATCH_WORD_START = 3000
const MATCH_SUBSTRING = 2000
const MATCH_SUBSEQUENCE = 1000

export function scoreMatch(haystack: string, needle: string): number | null {
  if (needle === "") return 0

  const text = haystack.toLowerCase()
  const query = needle.toLowerCase()

  if (text.startsWith(query)) return MATCH_PREFIX - text.length

  const index = text.indexOf(query)
  if (index >= 0) {
    const previous = text[index - 1]
    const atWordStart = previous === undefined || previous === "-" || previous === "_" || previous === "." || previous === "/" || previous === " "
    const base = atWordStart ? MATCH_WORD_START : MATCH_SUBSTRING
    return base - index - text.length
  }

  const span = subsequenceSpan(text, query)
  if (span === null) return null
  return MATCH_SUBSEQUENCE - span
}

function subsequenceSpan(text: string, query: string): number | null {
  let start = -1
  let cursor = 0
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] !== query[cursor]) continue
    if (cursor === 0) start = index
    cursor += 1
    if (cursor === query.length) return index - start
  }
  return null
}

export function toQuickSwitcherProjects(
  data: SidebarData,
  localProjects: readonly LocalProjectSummary[] = [],
): QuickSwitcherProject[] {
  const groups = allProjectGroups(data)
  const seenIds = new Set<string>()
  const seenPaths = new Set<string>()
  const projects: QuickSwitcherProject[] = []

  for (const group of groups) {
    if (seenIds.has(group.groupKey)) continue
    seenIds.add(group.groupKey)
    seenPaths.add(group.localPath)
    const sessions = selectableChats(group)
    projects.push({
      projectId: group.groupKey,
      name: fileNameOfPath(group.localPath),
      localPath: group.localPath,
      starred: group.starredAt !== undefined,
      sessionCount: sessions.length,
      lastActivityAt: mostRecentActivity(sessions),
    })
  }

  for (const project of localProjects) {
    if (seenPaths.has(project.localPath)) continue
    seenPaths.add(project.localPath)
    projects.push({
      projectId: null,
      name: fileNameOfPath(project.localPath),
      localPath: project.localPath,
      starred: false,
      sessionCount: 0,
      lastActivityAt: project.lastOpenedAt ?? 0,
    })
  }

  return projects
}

export function toQuickSwitcherSessions(data: SidebarData, projectId: string): QuickSwitcherSession[] {
  const groups = allProjectGroups(data)
  const group = groups.find((candidate) => candidate.groupKey === projectId)
  if (!group) return []

  return selectableChats(group)
    .map((chat) => ({
      chatId: chat.chatId,
      title: chat.title,
      status: chat.status,
      unread: chat.unread,
      lastMessageAt: chat.lastMessageAt,
    }))
    .sort((left, right) => (right.lastMessageAt ?? 0) - (left.lastMessageAt ?? 0))
}

function selectableChats(group: SidebarProjectGroup): SidebarChatRow[] {
  return group.chats.filter((chat) => chat.stackId === undefined)
}

function mostRecentActivity(chats: readonly SidebarChatRow[]): number {
  let latest = 0
  for (const chat of chats) {
    const at = chat.lastMessageAt ?? 0
    if (at > latest) latest = at
  }
  return latest
}

export function filterProjects(
  projects: readonly QuickSwitcherProject[],
  query: string,
): QuickSwitcherProject[] {
  const scored: Array<{ project: QuickSwitcherProject; score: number }> = []

  for (const project of projects) {
    const nameScore = scoreMatch(project.name, query)
    const pathScore = scoreMatch(project.localPath, query)
    const score = bestScore(nameScore, pathScore)
    if (score === null) continue
    scored.push({ project, score })
  }

  return scored
    .sort((left, right) => compareProjects(left, right))
    .map((entry) => entry.project)
}

function bestScore(left: number | null, right: number | null): number | null {
  if (left === null) return right
  if (right === null) return left
  return Math.max(left, right)
}

function compareProjects(
  left: { project: QuickSwitcherProject; score: number },
  right: { project: QuickSwitcherProject; score: number },
): number {
  if (left.score !== right.score) return right.score - left.score
  if (left.project.starred !== right.project.starred) return left.project.starred ? -1 : 1
  if (left.project.lastActivityAt !== right.project.lastActivityAt) {
    return right.project.lastActivityAt - left.project.lastActivityAt
  }
  return left.project.name.localeCompare(right.project.name)
}

export function filterSessions(
  sessions: readonly QuickSwitcherSession[],
  query: string,
): QuickSwitcherSession[] {
  if (query === "") return [...sessions]

  const scored: Array<{ session: QuickSwitcherSession; score: number }> = []
  for (const session of sessions) {
    const score = scoreMatch(session.title, query)
    if (score === null) continue
    scored.push({ session, score })
  }

  return scored
    .sort((left, right) => {
      if (left.score !== right.score) return right.score - left.score
      return (right.session.lastMessageAt ?? 0) - (left.session.lastMessageAt ?? 0)
    })
    .map((entry) => entry.session)
}

export function isTerminalEventTarget(target: EventTarget | null): boolean {
  if (target === null) return false
  if (!(target instanceof Element)) return false
  return target.closest(TERMINAL_CONTAINER_SELECTOR) !== null
}

export function shouldToggleQuickSwitcher(
  keybindings: KeybindingsSnapshot | null,
  event: KeyboardEvent,
): boolean {
  if (event.isComposing) return false
  if (isTerminalEventTarget(event.target)) return false
  return actionMatchesEvent(keybindings, "openProjectSwitcher", event)
}

export function isMacUserAgent(userAgent: string): boolean {
  return /mac|iphone|ipad|ipod/i.test(userAgent)
}

export function resolveHighlight(keys: readonly string[], highlightKey: string | null): number {
  if (highlightKey === null) return keys.length > 0 ? 0 : -1
  return keys.indexOf(highlightKey)
}

export function clampHighlight(index: number, length: number): number {
  if (length <= 0) return 0
  if (index < 0) return length - 1
  if (index >= length) return 0
  return index
}

export const SWITCHER_RECENT_SESSION_LIMIT = 8
export const SWITCHER_SESSION_RESULT_LIMIT = 40

export interface QuickSwitcherStack {
  stackId: string
  title: string
  memberCount: number
}

export type QuickSwitcherCommandTarget =
  | { kind: "path"; path: string }
  | { kind: "new-session"; projectId: string }

export interface QuickSwitcherCommand {
  id: string
  label: string
  keywords: string
  target: QuickSwitcherCommandTarget | null
  unavailableReason: string | null
  keybindingAction: KeybindingAction | null
}

export type QuickSwitcherResult =
  | { kind: "session"; key: string; entry: SessionEntry }
  | { kind: "project"; key: string; project: QuickSwitcherProject }
  | { kind: "stack"; key: string; stack: QuickSwitcherStack }
  | { kind: "command"; key: string; command: QuickSwitcherCommand }

export interface SwitcherResultInput {
  sessions: readonly SessionEntry[]
  projects: readonly QuickSwitcherProject[]
  stacks: readonly QuickSwitcherStack[]
  commands: readonly QuickSwitcherCommand[]
  query: string
}

interface Section {
  best: number
  results: QuickSwitcherResult[]
}

function sessionSection(sessions: readonly SessionEntry[], query: string): Section {
  if (query === "") {
    return {
      best: 0,
      results: sessions.slice(0, SWITCHER_RECENT_SESSION_LIMIT).map((entry) => ({ kind: "session", key: `session:${entry.chatId}`, entry })),
    }
  }
  const scored: Array<{ entry: SessionEntry; score: number }> = []
  for (const entry of sessions) {
    const score = scoreMatch(entry.title, query)
    if (score !== null) scored.push({ entry, score })
  }
  scored.sort((left, right) => right.score - left.score || right.entry.activityAt - left.entry.activityAt)
  return {
    best: scored[0]?.score ?? Number.NEGATIVE_INFINITY,
    results: scored.slice(0, SWITCHER_SESSION_RESULT_LIMIT).map(({ entry }) => ({ kind: "session", key: `session:${entry.chatId}`, entry })),
  }
}

function projectSection(projects: readonly QuickSwitcherProject[], query: string): Section {
  const matches = filterProjects(projects, query)
  let best = matches.length > 0 ? 0 : Number.NEGATIVE_INFINITY
  if (query !== "") {
    for (const project of matches) {
      best = Math.max(best, bestScore(scoreMatch(project.name, query), scoreMatch(project.localPath, query)) ?? best)
    }
  }
  return {
    best,
    results: matches.map((project) => ({ kind: "project", key: `project:${project.localPath}`, project })),
  }
}

function stackSection(stacks: readonly QuickSwitcherStack[], query: string): Section {
  const scored: Array<{ stack: QuickSwitcherStack; score: number }> = []
  for (const stack of stacks) {
    const score = scoreMatch(stack.title, query)
    if (score !== null) scored.push({ stack, score })
  }
  scored.sort((left, right) => right.score - left.score || left.stack.title.localeCompare(right.stack.title))
  return {
    best: scored[0]?.score ?? Number.NEGATIVE_INFINITY,
    results: scored.map(({ stack }) => ({ kind: "stack", key: `stack:${stack.stackId}`, stack })),
  }
}

function commandSection(commands: readonly QuickSwitcherCommand[], query: string): Section {
  const scored: Array<{ command: QuickSwitcherCommand; score: number }> = []
  for (const command of commands) {
    const score = bestScore(scoreMatch(command.label, query), query === "" ? 0 : scoreMatch(command.keywords, query))
    if (score !== null) scored.push({ command, score })
  }
  if (query !== "") scored.sort((left, right) => right.score - left.score)
  return {
    best: scored[0]?.score ?? Number.NEGATIVE_INFINITY,
    results: scored.map(({ command }) => ({ kind: "command", key: `command:${command.id}`, command })),
  }
}

export function buildSwitcherResults(input: SwitcherResultInput): QuickSwitcherResult[] {
  const sections = [
    sessionSection(input.sessions, input.query),
    projectSection(input.projects, input.query),
    stackSection(input.stacks, input.query),
    commandSection(input.commands, input.query),
  ]
  const ordered = input.query === ""
    ? sections
    : sections
      .map((section, order) => ({ section, order }))
      .sort((left, right) => right.section.best - left.section.best || left.order - right.order)
      .map(({ section }) => section)
  return ordered.flatMap((section) => section.results)
}

export function searchArchivedSessions(sessions: readonly SessionEntry[], query: string): QuickSwitcherResult[] {
  return sessionSection(sessions, query).results
}
