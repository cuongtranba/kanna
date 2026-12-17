import { readdir } from "node:fs/promises"
import { existsSync, realpathSync, statSync, type Dirent } from "node:fs"

export type DirEntry = Dirent

export function pathExists(p: string): boolean {
  return existsSync(p)
}

export function realFolderPath(p: string): string | null {
  try {
    const real = realpathSync(p)
    return statSync(real).isDirectory() ? real : null
  } catch {
    return null
  }
}

export function statMtimeMsOrNull(p: string): number | null {
  try {
    return statSync(p).mtimeMs
  } catch {
    return null
  }
}

export function readDirEntries(p: string): Promise<DirEntry[]> {
  return readdir(p, { withFileTypes: true })
}
