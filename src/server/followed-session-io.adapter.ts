import { closeSync, fstatSync, openSync, readSync, statSync } from "node:fs"

export function statSessionFile(path: string): { size: number; mtimeMs: number } | null {
  try {
    const s = statSync(path)
    return s.isFile() ? { size: s.size, mtimeMs: s.mtimeMs } : null
  } catch {
    return null
  }
}

export function readSessionBytesFrom(path: string, offset: number): Uint8Array | null {
  let fd: number
  try {
    fd = openSync(path, "r")
  } catch {
    return null
  }
  try {
    const size = fstatSync(fd).size
    if (size < offset) return null
    const bytes = new Uint8Array(size - offset)
    let filled = 0
    while (filled < bytes.length) {
      const read = readSync(fd, bytes, filled, bytes.length - filled, offset + filled)
      if (read === 0) break
      filled += read
    }
    return bytes.subarray(0, filled)
  } catch {
    return null
  } finally {
    closeSync(fd)
  }
}
