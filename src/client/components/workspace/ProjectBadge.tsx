import { allProjectGroups } from "#shared/sidebar-data.ts"
import type { SidebarData, SidebarProjectGroup } from "#shared/types.ts"
import { cn } from "#client/lib/utils.ts"
import { useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { KannaMark, WorkspaceIcon, type WorkspaceIconName } from "#client/components/workspace/WorkspaceIcon.tsx"

interface ProjectTone {
  readonly surface: string
  readonly icon: WorkspaceIconName | "mark"
}

const FIRST_TONE: ProjectTone = { surface: "bg-badge-0-bg text-badge-0-fg", icon: "mark" }

const PROJECT_TONES: readonly ProjectTone[] = [
  FIRST_TONE,
  { surface: "bg-badge-1-bg text-badge-1-fg", icon: "cube" },
  { surface: "bg-badge-2-bg text-badge-2-fg", icon: "code" },
  { surface: "bg-badge-3-bg text-badge-3-fg", icon: "layers" },
]

export const PROJECT_TONE_COUNT = PROJECT_TONES.length

export function projectToneIndex(projectId: string): number {
  let hash = 0x811c9dc5
  for (let index = 0; index < projectId.length; index++) {
    hash ^= projectId.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash % PROJECT_TONE_COUNT
}

const TONES_BY_SIDEBAR = new WeakMap<SidebarData, ReadonlyMap<string, number>>()

function firstChatAt(group: SidebarProjectGroup): number {
  let earliest = Number.POSITIVE_INFINITY
  for (const chat of group.chats) earliest = Math.min(earliest, chat._creationTime)
  for (const chat of group.archivedChats ?? []) earliest = Math.min(earliest, chat._creationTime)
  return earliest
}

function compareProjectAge(left: { projectId: string; firstChatAt: number }, right: { projectId: string; firstChatAt: number }): number {
  if (left.firstChatAt !== right.firstChatAt) return left.firstChatAt < right.firstChatAt ? -1 : 1
  if (left.projectId === right.projectId) return 0
  return left.projectId < right.projectId ? -1 : 1
}

function tonesByProject(data: SidebarData): ReadonlyMap<string, number> {
  const known = TONES_BY_SIDEBAR.get(data)
  if (known) return known
  const oldestFirst = allProjectGroups(data)
    .map((group) => ({ projectId: group.groupKey, firstChatAt: firstChatAt(group) }))
    .sort(compareProjectAge)
  const tones = new Map(oldestFirst.map((entry, ordinal) => [entry.projectId, ordinal % PROJECT_TONE_COUNT]))
  TONES_BY_SIDEBAR.set(data, tones)
  return tones
}

export function projectToneOf(data: SidebarData, projectId: string): number {
  return tonesByProject(data).get(projectId) ?? projectToneIndex(projectId)
}

export function useProjectTone(projectId: string): number {
  return useKannaStateStore((store) => projectToneOf(store.sidebarData, projectId))
}

export interface ProjectBadgeProps {
  readonly projectId: string
  readonly className?: string
  readonly iconClassName?: string
}

export function ProjectBadge({ projectId, className, iconClassName }: ProjectBadgeProps) {
  const tone = PROJECT_TONES[useProjectTone(projectId)] ?? FIRST_TONE
  return (
    <span aria-hidden className={cn("grid size-9 shrink-0 place-items-center rounded-[11px]", tone.surface, className)}>
      {tone.icon === "mark" ? <KannaMark className={cn("size-[21px]", iconClassName)} /> : <WorkspaceIcon name={tone.icon} className={cn("size-[21px]", iconClassName)} />}
    </span>
  )
}
