import { projectFolderUnavailable } from "../shared/errors"
import type { FolderIdentity } from "./event-store-write-ops"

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
