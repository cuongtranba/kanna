import { readFile, realpath, stat } from "node:fs/promises"
import path from "node:path"
import { isPathInside } from "#server/path-containment.ts"
import type { DatasetFileReader, ResolvedDatasetFile } from "#server/genui/dataset-ports.ts"

async function realpathOrNull(target: string): Promise<string | null> {
  return await realpath(target).catch(() => null)
}

export async function resolveDatasetFile(root: string, relativePath: string): Promise<ResolvedDatasetFile> {
  const realRoot = await realpathOrNull(root)
  if (!realRoot) return { ok: false, reason: "not_found" }
  const lexical = path.resolve(root, relativePath)
  if (!isPathInside(path.resolve(root), lexical)) return { ok: false, reason: "outside_root" }
  const real = await realpathOrNull(lexical)
  if (!real) return { ok: false, reason: "not_found" }
  if (!isPathInside(realRoot, real)) return { ok: false, reason: "outside_root" }
  const info = await stat(real).catch(() => null)
  if (!info) return { ok: false, reason: "not_found" }
  if (!info.isFile()) return { ok: false, reason: "not_a_file" }
  return { ok: true, absolutePath: real, revision: `${info.mtimeMs}:${info.size}`, size: info.size }
}

export const datasetFileReader: DatasetFileReader = {
  resolve: resolveDatasetFile,
  readText: async (absolutePath) => await readFile(absolutePath, "utf8"),
}
