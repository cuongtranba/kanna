import { afterEach, describe, expect, test } from "vite-plus/test"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { STORE_VERSION } from "#shared/types.ts"
import { FULL_ACCESS_HARNESS, WORKSPACE_HARNESS, harnessOf, newProjectHarness, type HarnessProfile } from "#shared/harness-profile.ts"
import { EventStore } from "#server/event-store.ts"

const tempDirs: string[] = []

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

async function openStore(dataDir?: string, newProjectProfile?: () => HarnessProfile) {
  const dir = dataDir ?? await mkdtemp(join(tmpdir(), "kanna-harness-store-"))
  if (dataDir === undefined) tempDirs.push(dir)
  const store = new EventStore(dir, undefined, newProjectProfile)
  await store.initialize()
  return { store, dir }
}

describe("a project's harness profile", () => {
  test("a project created with no new-project profile configured starts with full access", async () => {
    const { store } = await openStore()

    const project = await store.openProject("/tmp/kanna-harness-default")

    expect(project.harness?.boundary).toBe("full")
  })

  test("a project created with the workspace boundary enabled and a sandbox available starts confined, and replay keeps that", async () => {
    const { store, dir } = await openStore(undefined, () => newProjectHarness({ workspaceBoundaryEnabled: true, sandboxAvailable: true }))
    const project = await store.openProject("/tmp/kanna-harness-new")

    const reloaded = (await openStore(dir)).store

    expect(project.harness?.boundary).toBe("workspace")
    expect(reloaded.getProject(project.id)?.harness).toEqual(project.harness)
  })

  test("a project created with the workspace boundary enabled on a machine with no sandbox starts with full access, so Claude can start there", async () => {
    const { store } = await openStore(undefined, () => newProjectHarness({ workspaceBoundaryEnabled: true, sandboxAvailable: false }))

    const project = await store.openProject("/tmp/kanna-harness-no-sandbox")

    expect(project.harness?.boundary).toBe("full")
  })

  test("a saved profile survives a restart with every field", async () => {
    const { store, dir } = await openStore()
    const project = await store.openProject("/tmp/kanna-harness-edit")
    const profile: HarnessProfile = {
      boundary: "workspace",
      network: "allowlist",
      allowedDomains: ["github.com"],
      sections: { genui: false, mermaid: true, workflow: false },
      identity: "general",
      defaults: { claude: { model: "claude-sonnet-5-5", effort: "low" } },
      unattendedTimeBudgetMinutes: 45,
    }

    await store.setProjectHarness(project.id, profile)
    const reloaded = (await openStore(dir)).store

    expect(reloaded.getProject(project.id)?.harness).toEqual(profile)
  })

  test("a project recorded before profiles existed replays with no profile and so keeps full access", async () => {
    const dir = await mkdtemp(join(tmpdir(), "kanna-harness-legacy-"))
    tempDirs.push(dir)
    const opened = { v: STORE_VERSION, type: "project_opened", timestamp: 1, projectId: "legacy", localPath: "/tmp/kanna-legacy", title: "Legacy" }
    await writeFile(join(dir, "projects.jsonl"), `${JSON.stringify(opened)}\n`)

    const { store } = await openStore(dir)
    const project = store.getProject("legacy")

    expect(project?.harness).toBeUndefined()
    expect(harnessOf(project)).toEqual(FULL_ACCESS_HARNESS)
  })

  test("hiding a project and opening its folder again keeps the profile the user chose", async () => {
    const { store } = await openStore()
    const project = await store.openProject("/tmp/kanna-harness-hidden")
    const chosen: HarnessProfile = { ...WORKSPACE_HARNESS, network: "allowlist", allowedDomains: ["github.com"] }
    await store.setProjectHarness(project.id, chosen)
    await store.removeProject(project.id)

    const reopened = await store.openProject("/tmp/kanna-harness-hidden")

    expect(reopened.id).toBe(project.id)
    expect(reopened.harness).toEqual(chosen)
  })
})
