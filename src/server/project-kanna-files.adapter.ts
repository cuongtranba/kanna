import { rm, rmdir } from "node:fs/promises"
import path from "node:path"
import { isErrnoException } from "#shared/errors.ts"
import { cardWorktreeDir } from "#server/board-start-work.ts"
import { projectKannaDir, projectKannaSubdirs, resolveLocalPath } from "#server/paths.ts"

const STILL_IN_USE = new Set(["ENOENT", "ENOTEMPTY", "EEXIST"])

async function removeIfEmpty(dir: string): Promise<void> {
  try {
    await rmdir(dir)
  } catch (error) {
    if (!isErrnoException(error) || !STILL_IN_USE.has(error.code ?? "")) throw error
  }
}

export async function removeProjectKannaFiles(localPath: string): Promise<void> {
  const root = resolveLocalPath(localPath)
  for (const dir of projectKannaSubdirs(root)) await rm(dir, { recursive: true, force: true })
  await removeIfEmpty(projectKannaDir(root))
  const worktreeDir = path.resolve(root, cardWorktreeDir(root))
  await removeIfEmpty(worktreeDir)
  await removeIfEmpty(path.dirname(worktreeDir))
}
