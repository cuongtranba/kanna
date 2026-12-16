import { StaleStateError } from "../shared/errors"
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
  const present = folderIdentity(project.localPath) !== null
  await refreshFolderPresence()
  if (!present) {
    throw new StaleStateError(`${project.localPath} no longer exists, so no session can start in ${project.title}. Restore the folder and try again.`)
  }
}
