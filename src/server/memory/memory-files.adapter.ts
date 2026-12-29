import { randomUUID } from "node:crypto"
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises"
import path from "node:path"
import { isRecord } from "#shared/errors.ts"
import type { MemoryFiles } from "#server/memory/memory-store.ts"

function isMissing<T>(error: T): boolean {
  return isRecord(error) && (error.code === "ENOENT" || error.code === "ENOTDIR")
}

export function createMemoryFiles(root: () => string): MemoryFiles {
  const resolve = (dir: string, file?: string): string => path.join(root(), dir, file ?? "")

  return {
    async list(dir) {
      try {
        return await readdir(resolve(dir))
      } catch (error) {
        if (isMissing(error)) return []
        throw error
      }
    },
    async read(dir, file) {
      try {
        return await readFile(resolve(dir, file), "utf8")
      } catch (error) {
        if (isMissing(error)) return null
        throw error
      }
    },
    async write(dir, file, text) {
      await mkdir(resolve(dir), { recursive: true })
      const target = resolve(dir, file)
      const staged = `${target}.${randomUUID()}.tmp`
      await writeFile(staged, text, "utf8")
      await rename(staged, target)
    },
    async remove(dir, file) {
      try {
        await rm(resolve(dir, file))
        return true
      } catch (error) {
        if (isMissing(error)) return false
        throw error
      }
    },
  }
}
