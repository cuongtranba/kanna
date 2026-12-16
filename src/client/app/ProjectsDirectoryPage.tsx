export interface ProjectsDirectoryViewProps {
  projects: ReadonlyArray<{ projectId: string; label: string; localPath: string; starred: boolean; sessionCount: number }>
  discovered: ReadonlyArray<{ localPath: string; title: string }>
  stacks: ReadonlyArray<{ stackId: string; title: string; memberLabels: readonly string[] }>
  onNavigate: (path: string) => void
  onOpenDiscovered: (localPath: string) => Promise<string>
  onAddProject: () => void
  onImportSessions: () => void
  onCreateStack: () => void
}

export function ProjectsDirectoryView(_props: ProjectsDirectoryViewProps) {
  return null
}
