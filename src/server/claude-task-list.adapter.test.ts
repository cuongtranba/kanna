import { afterEach, expect, test } from "vite-plus/test"
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { resetClaudeTaskList } from "#server/claude-task-list.adapter.ts"

const tempDirs: string[] = []

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

async function listWithTasks(ids: readonly number[]) {
  const configDir = await mkdtemp(join(tmpdir(), "kanna-claude-tasks-"))
  tempDirs.push(configDir)
  const dir = join(configDir, "tasks", "kanna-chat-1")
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, ".lock"), "")
  for (const id of ids) {
    await writeFile(join(dir, `${String(id)}.json`), JSON.stringify({ id: String(id), subject: "done", status: "completed" }))
  }
  return { configDir, dir }
}

test("a reset empties the list and records its highest id, so the CLI never reuses one", async () => {
  const { configDir, dir } = await listWithTasks([1, 2, 131])

  expect(await resetClaudeTaskList("kanna-chat-1", configDir)).toBe(true)

  expect((await readdir(dir)).sort()).toEqual([".highwatermark", ".lock"])
  expect(await readFile(join(dir, ".highwatermark"), "utf8")).toBe("131")
})

test("a list another process holds the lock on is left for the next reset", async () => {
  const { configDir, dir } = await listWithTasks([1])
  await mkdir(join(dir, ".lock.lock"))

  expect(await resetClaudeTaskList("kanna-chat-1", configDir)).toBe(false)

  expect(await readdir(dir)).toContain("1.json")
})
