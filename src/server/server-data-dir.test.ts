import { afterEach, expect, test } from "vite-plus/test"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { getKeybindingsFilePath } from "#shared/branding.ts"
import { DEFAULT_KEYBINDINGS } from "#shared/types.ts"
import type { LaunchAnalyticsOptions } from "#server/analytics.ts"
import { startOfflineServer } from "#server/test-helpers/offline-server.ts"

const tempDirs: string[] = []

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

test("a server started with a dataDir writes store events there, never to the real home store", async () => {
  const projectDir = await mkdtemp(path.join(tmpdir(), "kanna-data-dir-project-"))
  const dataDir = await mkdtemp(path.join(tmpdir(), "kanna-data-dir-"))
  tempDirs.push(projectDir, dataDir)
  const server = await startOfflineServer({ port: 0, strictPort: false, dataDir, discoverProjects: () => [] })
  try {
    await server.store.openProject(projectDir, "t")

    expect(server.store.dataDir).toBe(dataDir)
    expect(await readFile(path.join(dataDir, "projects.jsonl"), "utf8")).toContain(projectDir)
  } finally {
    await server.stop()
  }
}, 30_000)

test("a server started with a homeDir keeps the user's keybindings there", async () => {
  const homeDir = await mkdtemp(path.join(tmpdir(), "kanna-data-dir-home-"))
  const dataDir = await mkdtemp(path.join(tmpdir(), "kanna-data-dir-"))
  tempDirs.push(homeDir, dataDir)
  const server = await startOfflineServer({ port: 0, strictPort: false, dataDir, homeDir })
  try {
    expect(JSON.parse(await readFile(getKeybindingsFilePath(homeDir), "utf8"))).toEqual(DEFAULT_KEYBINDINGS)
  } finally {
    await server.stop()
  }
}, 30_000)

test("a server reports its launch only to the analytics reporter it was given", async () => {
  const dataDir = await mkdtemp(path.join(tmpdir(), "kanna-data-dir-"))
  tempDirs.push(dataDir)
  const launchedPorts: number[] = []
  const analytics = { track: () => {}, trackLaunch: ({ port }: LaunchAnalyticsOptions) => { launchedPorts.push(port) } }
  const server = await startOfflineServer({ port: 0, strictPort: false, dataDir, analytics })
  try {
    expect(launchedPorts).toEqual([server.port])
  } finally {
    await server.stop()
  }
}, 30_000)
