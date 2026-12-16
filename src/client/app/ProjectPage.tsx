import type { SessionEntry } from "../lib/sessionIndex"

export type ProjectSection = "overview" | "sessions" | "changes"

export interface ProjectViewProps {
  project: { projectId: string; label: string; localPath: string; starred: boolean }
  section: ProjectSection
  sessions: readonly SessionEntry[]
  stacks: ReadonlyArray<{ stackId: string; title: string }>
  nowMs: number
  onNavigate: (path: string) => void
  onOpenChat: (chatId: string) => void
  onStart: (projectId: string, content: string) => Promise<void>
  onCreateChat: (projectId: string) => Promise<void>
  onReviewChanges: (chatId: string) => void
  onToggleStar: () => Promise<void>
}

export function ProjectView(_props: ProjectViewProps) {
  return null
}
