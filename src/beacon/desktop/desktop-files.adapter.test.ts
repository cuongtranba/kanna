import { afterEach, beforeEach, expect, test } from "vite-plus/test"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { BeaconActivity } from "#beacon/activity.ts"
import { createActivityLog, createLineLog, createPrefsStore } from "#beacon/desktop/desktop-files.adapter.ts"

let dir = ""

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "beacon-desktop-files-"))
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

function activity(id: string): BeaconActivity {
  return { id, at: Number(id), verb: "read", target: `/f/${id}`, outcome: { kind: "done" } }
}

function storedLines(path: string): string[] {
  return readFileSync(path, "utf8").split("\n").filter(Boolean)
}

test("prefs round-trip and a missing or damaged file reads as unset", async () => {
  const path = join(dir, "nested", "desktop.json")
  const store = createPrefsStore(path)
  expect(await store.load()).toBeNull()
  await store.save({ paused: true, launchAtLogin: false })
  expect(await store.load()).toEqual({ paused: true, launchAtLogin: false })
  writeFileSync(path, "{not json")
  expect(await store.load()).toBeNull()
})

test("the activity log keeps only its newest entries and skips damaged lines", async () => {
  const path = join(dir, "activity.jsonl")
  const log = createActivityLog(path, 3)
  for (const id of ["1", "2", "3", "4", "5", "6"]) await log.append(activity(id))
  expect(storedLines(path)).toHaveLength(3)
  expect((await log.load()).map((entry) => entry.id)).toEqual(["4", "5", "6"])
  writeFileSync(path, `${JSON.stringify(activity("7"))}\ngarbage\n${JSON.stringify({ id: "x" })}\n`)
  expect((await log.load()).map((entry) => entry.id)).toEqual(["7"])
  await log.clear()
  expect(await log.load()).toEqual([])
})

test("the activity file stays bounded when every run of the app adds only a few entries", async () => {
  const path = join(dir, "activity.jsonl")
  for (let run = 0; run < 10; run += 1) {
    const log = createActivityLog(path, 3)
    await log.load()
    await log.append(activity(String(run * 2 + 1)))
    await log.append(activity(String(run * 2 + 2)))
  }
  expect(storedLines(path).length).toBeLessThan(2 * 3)
  expect((await createActivityLog(path, 3).load()).map((entry) => entry.id)).toEqual(["18", "19", "20"])
})

test("the line log starts over instead of growing past its cap", () => {
  const path = join(dir, "logs", "desktop.log")
  const log = createLineLog(path, 120)
  log("first line")
  log("second line")
  expect(readFileSync(path, "utf8").split("\n").filter(Boolean)).toHaveLength(2)
  log("x".repeat(80))
  expect(readFileSync(path, "utf8").split("\n").filter(Boolean)).toHaveLength(1)
})
