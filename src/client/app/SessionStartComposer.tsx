import type { ProjectOption } from "../lib/sessionIndex"

export interface SessionStartComposerProps {
  scope: string
  projects: readonly ProjectOption[]
  fixedProjectId?: string
  autoFocus?: boolean
  onStart: (projectId: string, content: string) => Promise<void>
  onCreateChat: (projectId: string) => Promise<void>
}

export function SessionStartComposer(_props: SessionStartComposerProps) {
  return null
}
