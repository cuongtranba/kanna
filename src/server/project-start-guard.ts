import { projectFolderUnavailable } from "#shared/errors.ts"
import type { FolderIdentity } from "#server/event-store-write-ops.ts"

interface StartableProject {
  title: string
  localPath: string
}

export async function requireStartableProject(
  project: StartableProject | null | undefined,
  folderIdentity: FolderIdentity,
  refreshFolderPresence: () => Promise<void>,
): Promise<void> {
  if (!project) return
  await refreshFolderPresence()
  if (folderIdentity(project.localPath) === null) throw projectFolderUnavailable(project.title, project.localPath)
}
