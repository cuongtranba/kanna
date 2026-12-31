import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { afterEach, describe, expect, test } from "vite-plus/test"
import { AppSettingsManager } from "#server/app-settings.ts"
import type { JsonObject } from "#shared/json.ts"
import { CLOUD_ENVIRONMENT_ID, LOCAL_ENVIRONMENT_ID, type RunEnvironmentPatch } from "#shared/run-environments/settings.ts"

const directories: string[] = []

afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

async function openSettings(stored: JsonObject = {}) {
  const directory = await mkdtemp(path.join(tmpdir(), "kanna-run-env-"))
  directories.push(directory)
  const filePath = path.join(directory, "settings.json")
  await writeFile(filePath, JSON.stringify(stored))
  const settings = new AppSettingsManager(filePath)
  await settings.initialize()
  const reopen = async () => {
    const again = new AppSettingsManager(filePath)
    await again.initialize()
    return again
  }
  const updateLocal = (patch: RunEnvironmentPatch) =>
    settings.writePatch({ runEnvironments: { update: { id: LOCAL_ENVIRONMENT_ID, patch } } })
  return { settings, reopen, updateLocal, readStored: () => readFile(filePath, "utf8") }
}

describe("run environment settings", () => {
  test("a stored session cap becomes the warm process count and survives the next start", async () => {
    const { settings, reopen } = await openSettings({ claudeDriver: { lifecycle: { idleTimeoutMs: 900_000, maxConcurrent: 9 } } })
    expect(settings.getSnapshot().runEnvironments).toMatchObject([
      { id: LOCAL_ENVIRONMENT_ID, slots: 3, keptSlots: 1, warmProcesses: 9 },
    ])
    expect(settings.getSnapshot().claudeDriver).toEqual({ lifecycle: { idleTimeoutMs: 900_000 } })
    expect((await reopen()).getSnapshot().runEnvironments[0]?.warmProcesses).toBe(9)
  })

  test("slots, provider limits and warm processes accept numbers far above 16", async () => {
    const { updateLocal, reopen } = await openSettings()
    await updateLocal({ slots: 5_000, warmProcesses: 6_000, providers: { codex: { slotLimit: 4_000 } } })
    expect((await reopen()).getSnapshot().runEnvironments[0]).toMatchObject({
      slots: 5_000,
      warmProcesses: 6_000,
      providers: { codex: { allowed: true, slotLimit: 4_000 } },
    })
  })

  test("refuses zero or fractional slots and keeps the stored value", async () => {
    const { settings, updateLocal } = await openSettings()
    await expect(updateLocal({ slots: 0 })).rejects.toThrow("must be an integer >= 1")
    await expect(updateLocal({ slots: 1.5 })).rejects.toThrow("must be an integer >= 1")
    expect(settings.getSnapshot().runEnvironments[0]?.slots).toBe(3)
  })

  test("kept slots always leave one shared slot", async () => {
    const { updateLocal } = await openSettings()
    await expect(updateLocal({ keptSlots: 3 })).rejects.toThrow("between 0 and 2")
    expect((await updateLocal({ slots: 1 })).runEnvironments[0]?.keptSlots).toBe(0)
  })

  test("a secret variable never reaches the snapshot, survives an edit without a value and reaches its provider only", async () => {
    const { settings, updateLocal } = await openSettings()
    const saved = await updateLocal({
      variables: [
        { name: "SERVICE_TOKEN", value: "hidden-value", scope: "codex" },
        { name: "LOG_LEVEL", value: "debug", scope: "all" },
      ],
    })
    expect(JSON.stringify(saved)).not.toContain("hidden-value")
    const [token, level] = saved.runEnvironments[0]?.variables ?? []
    expect(level).toMatchObject({ value: "debug", secret: false })

    const renamed = await updateLocal({ variables: [{ id: token?.id, name: "SERVICE", value: null, scope: "codex" }] })
    expect(renamed.runEnvironments[0]?.variables).toMatchObject([{ name: "SERVICE", value: null, secret: true }])
    expect(settings.getRunVariables(LOCAL_ENVIRONMENT_ID, "codex")).toEqual({ SERVICE: "hidden-value" })
    expect(settings.getRunVariables(LOCAL_ENVIRONMENT_ID, "claude")).toEqual({})
  })

  test("a custom endpoint gets the Claude variables, which win over the ones for every provider", async () => {
    const { settings, updateLocal } = await openSettings()
    await updateLocal({
      variables: [
        { name: "MODE", value: "claude", scope: "claude" },
        { name: "MODE", value: "any", scope: "all" },
      ],
    })
    expect(settings.getRunVariables(LOCAL_ENVIRONMENT_ID, "custom")).toEqual({ MODE: "claude" })
    expect(settings.getRunVariables(LOCAL_ENVIRONMENT_ID, "codex")).toEqual({ MODE: "any" })
  })

  test("Claude cloud can be added once, refuses Codex and can be removed, while this machine stays", async () => {
    const { settings } = await openSettings()
    const added = await settings.writePatch({ runEnvironments: { create: { kind: "cloud" } } })
    expect(added.runEnvironments[1]).toMatchObject({
      id: CLOUD_ENVIRONMENT_ID,
      providers: { claude: { allowed: true }, codex: { allowed: false }, antigravity: { allowed: false } },
    })
    await expect(settings.writePatch({ runEnvironments: { create: { kind: "cloud" } } })).rejects.toThrow("already added")
    await expect(
      settings.writePatch({ runEnvironments: { update: { id: CLOUD_ENVIRONMENT_ID, patch: { providers: { codex: { allowed: true } } } } } }),
    ).rejects.toThrow("Codex cannot run in Claude cloud")
    await expect(settings.writePatch({ runEnvironments: { delete: { id: LOCAL_ENVIRONMENT_ID } } })).rejects.toThrow("cannot be removed")
    const removed = await settings.writePatch({ runEnvironments: { delete: { id: CLOUD_ENVIRONMENT_ID } } })
    expect(removed.runEnvironments.map((environment) => environment.id)).toEqual([LOCAL_ENVIRONMENT_ID])
  })

  test("another environment becomes the default once it is on, and the default can be neither turned off nor removed", async () => {
    const { settings, reopen } = await openSettings()
    const update = (id: string, patch: RunEnvironmentPatch) => settings.writePatch({ runEnvironments: { update: { id, patch } } })
    const flags = (snapshot: { runEnvironments: { id: string; enabled: boolean; isDefault: boolean }[] }) =>
      snapshot.runEnvironments.map(({ id, enabled, isDefault }) => ({ id, enabled, isDefault }))
    const added = await settings.writePatch({ runEnvironments: { create: { kind: "cloud" } } })
    expect(flags(added)).toEqual([
      { id: LOCAL_ENVIRONMENT_ID, enabled: true, isDefault: true },
      { id: CLOUD_ENVIRONMENT_ID, enabled: true, isDefault: false },
    ])
    await expect(update(LOCAL_ENVIRONMENT_ID, { enabled: false })).rejects.toThrow("This machine is the default environment")
    await update(CLOUD_ENVIRONMENT_ID, { enabled: false })
    await expect(update(CLOUD_ENVIRONMENT_ID, { isDefault: true })).rejects.toThrow("Turn Claude cloud on")
    await update(CLOUD_ENVIRONMENT_ID, { enabled: true })
    await update(CLOUD_ENVIRONMENT_ID, { isDefault: true })
    await expect(settings.writePatch({ runEnvironments: { delete: { id: CLOUD_ENVIRONMENT_ID } } })).rejects.toThrow("Claude cloud is the default environment")
    await update(LOCAL_ENVIRONMENT_ID, { enabled: false })
    expect(flags((await reopen()).getSnapshot())).toEqual([
      { id: LOCAL_ENVIRONMENT_ID, enabled: false, isDefault: false },
      { id: CLOUD_ENVIRONMENT_ID, enabled: true, isDefault: true },
    ])
  })

  test("a settings file that turns every environment off, or names no default, still starts with one enabled default", async () => {
    const { settings } = await openSettings({
      runEnvironments: [
        { id: LOCAL_ENVIRONMENT_ID, enabled: false, isDefault: false },
        { id: CLOUD_ENVIRONMENT_ID, enabled: false, isDefault: true },
      ],
    })
    expect(settings.getSnapshot().runEnvironments).toMatchObject([
      { id: LOCAL_ENVIRONMENT_ID, enabled: true, isDefault: true },
      { id: CLOUD_ENVIRONMENT_ID, enabled: false, isDefault: false },
    ])
  })

  test("a pause threshold outside 1 to 100 percent is refused", async () => {
    const { settings } = await openSettings()
    await expect(settings.writePatch({ runQuotaPause: { claude: 101 } })).rejects.toThrow("between 1 and 100")
    expect((await settings.writePatch({ runQuotaPause: { claude: 65 } })).runQuotaPause).toEqual({ claude: 65, codex: 80 })
  })
})
