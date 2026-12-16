import type { SidebarChatRow, SidebarData, KannaStatus, AgentProvider } from "../../shared/types"

export const SESSION_FILTERS = ["all", "needs_you", "running", "failed", "idle"] as const
export type SessionFilter = (typeof SESSION_FILTERS)[number]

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

export function buildSessionIndex(_data: SidebarData): SessionIndex {
  return { sessions: [], archived: [], byId: new Map() }
}

export function railSessionLists(_index: SessionIndex, _recentLimit: number): RailSessionLists {
  return { pinned: [], recent: [], hiddenCount: 0 }
}

export function sessionsInFilter(_sessions: readonly SessionEntry[], _filter: SessionFilter): SessionEntry[] {
  return []
}

export function countSessionsByFilter(_sessions: readonly SessionEntry[]): Record<SessionFilter, number> {
  return { all: 0, needs_you: 0, running: 0, failed: 0, idle: 0 }
}
