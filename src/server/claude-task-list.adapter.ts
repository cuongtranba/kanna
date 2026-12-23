import { mkdir, readFile, readdir, rm, stat, unlink, writeFile } from "node:fs/promises"
import path from "node:path"
import { isErrnoException } from "#shared/errors.ts"
import { currentHomeDir } from "#server/home-dir.adapter.ts"

const LIST_LOCK_STALE_MS = 10_000
const HIGH_WATER_MARK_FILE = ".highwatermark"

function claudeConfigDir(): string {
  return process.env.CLAUDE_CONFIG_DIR ?? path.join(currentHomeDir(), ".claude")
}

async function listEntries(dir: string): Promise<string[] | null> {
  try {
    return await readdir(dir)
  } catch (error) {
    if (isErrnoException(error) && error.code === "ENOENT") return null
    throw error
  }
}

async function tryLock(lockDir: string): Promise<boolean> {
  try {
    await mkdir(lockDir)
    return true
  } catch (error) {
    if (isErrnoException(error) && error.code === "EEXIST") return false
    throw error
  }
}

async function acquireListLock(dir: string): Promise<string | null> {
  const lockDir = path.join(dir, ".lock.lock")
  if (await tryLock(lockDir)) return lockDir
  const held = await stat(lockDir).catch(() => null)
  if (held !== null && Date.now() - held.mtimeMs < LIST_LOCK_STALE_MS) return null
  await rm(lockDir, { recursive: true, force: true })
  return await tryLock(lockDir) ? lockDir : null
}

async function readHighWaterMark(dir: string): Promise<number> {
  const raw = await readFile(path.join(dir, HIGH_WATER_MARK_FILE), "utf8").catch(() => "")
  const parsed = Number.parseInt(raw.trim(), 10)
  return Number.isFinite(parsed) ? parsed : 0
}

async function deleteTaskFiles(dir: string): Promise<void> {
  const taskFiles = (await readdir(dir)).filter((name) => name.endsWith(".json") && !name.startsWith("."))
  const highest = Math.max(0, ...taskFiles.map((name) => Number.parseInt(name, 10)).filter(Number.isFinite))
  if (highest > await readHighWaterMark(dir)) await writeFile(path.join(dir, HIGH_WATER_MARK_FILE), String(highest))
  await Promise.all(taskFiles.map((name) => unlink(path.join(dir, name)).catch(() => undefined)))
}

export async function resetClaudeTaskList(listId: string, configDir: string = claudeConfigDir()): Promise<boolean> {
  const dir = path.join(configDir, "tasks", listId)
  try {
    if (await listEntries(dir) === null) return true
    const lock = await acquireListLock(dir)
    if (lock === null) return false
    try {
      await deleteTaskFiles(dir)
      return true
    } finally {
      await rm(lock, { recursive: true, force: true })
    }
  } catch {
    return false
  }
}
