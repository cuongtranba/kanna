import type { SessionEntry } from "../lib/sessionIndex"

export interface HomeProject {
  projectId: string
  label: string
  localPath: string
}

export interface HomeViewProps {
  sessions: readonly SessionEntry[]
  projects: readonly HomeProject[]
  nowMs: number
  onOpenChat: (chatId: string) => void
  onCreateChat: (projectId: string) => Promise<void>
  onOpenProjects: () => void
  onCreateProject: () => void
  onImportSessions: () => void
}

export function HomeView(_props: HomeViewProps) {
  return null
}
