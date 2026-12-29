import { describe, expect, test } from "vite-plus/test"
import { GLOBAL_MEMORY, MemoryStore, type MemoryStoreRef } from "#server/memory/memory-store.ts"
import { createInMemoryMemoryFiles } from "#server/memory/test-helpers/in-memory-memory-files.ts"
import { MEMORY_STORE_MAX_NOTES } from "#shared/memory/vocabulary.ts"

const PROJECT: MemoryStoreRef = { scope: "project", projectId: "project-a" }

function note(name: string, content = "Use pnpm, never npm.") {
  return { name, description: `About ${name}`, type: "feedback", content }
}

function tickingStore(files = createInMemoryMemoryFiles()) {
  let clock = 1_000
  return { files, store: new MemoryStore(files, () => (clock += 1_000)) }
}

describe("MemoryStore", () => {
  test("a saved note is read back by a second store over the same files, newest first", async () => {
    const { files, store } = tickingStore()
    await store.save(PROJECT, note("package-manager"))
    await store.save(PROJECT, note("testing-policy", "Integration tests hit a real database."))

    const reopened = new MemoryStore(files)

    expect((await reopened.list(PROJECT)).map((record) => record.name)).toEqual(["testing-policy", "package-manager"])
    expect((await reopened.read(PROJECT, "package-manager"))?.content).toBe("Use pnpm, never npm.")
  })

  test("saving to an existing name replaces the note instead of adding a second one", async () => {
    const { store } = tickingStore()
    await store.save(PROJECT, note("package-manager"))

    const outcome = await store.save(PROJECT, note("package-manager", "Use bun."))

    expect(outcome).toEqual({ ok: true, replaced: true })
    expect((await store.list(PROJECT)).map((record) => record.content)).toEqual(["Use bun."])
  })

  test("a note that holds a credential is refused and nothing is written", async () => {
    const { files, store } = tickingStore()
    const token = `ghp_${"a1B2".repeat(10)}`

    const outcome = await store.save(PROJECT, note("deploy-token", `The deploy token is ${token}`))

    expect(outcome.ok).toBe(false)
    expect(files.paths()).toEqual([])
  })

  test("a note with a name that is not a slug is refused", async () => {
    const { files, store } = tickingStore()

    const outcome = await store.save(PROJECT, note("../escape"))

    expect(outcome.ok).toBe(false)
    expect(files.paths()).toEqual([])
  })

  test("project notes stay in their project and global notes are shared", async () => {
    const { store } = tickingStore()
    const other: MemoryStoreRef = { scope: "project", projectId: "project-b" }
    await store.save(PROJECT, note("merge-freeze"))
    await store.save(GLOBAL_MEMORY, note("terse-replies"))

    expect(await store.list(other)).toEqual([])
    expect((await store.search([other, GLOBAL_MEMORY], "terse freeze", 5)).map((entry) => [entry.scope, entry.name])).toEqual([
      ["global", "terse-replies"],
    ])
  })

  test("forgetting a note removes it and reports whether it existed", async () => {
    const { store } = tickingStore()
    await store.save(PROJECT, note("package-manager"))

    expect(await store.forget(PROJECT, "package-manager")).toBe(true)
    expect(await store.forget(PROJECT, "package-manager")).toBe(false)
    expect(await store.list(PROJECT)).toEqual([])
  })

  test("a full store refuses a new note but still accepts an update", async () => {
    const { store } = tickingStore()
    for (let index = 0; index < MEMORY_STORE_MAX_NOTES; index += 1) await store.save(PROJECT, note(`note-${index}`))

    expect((await store.save(PROJECT, note("one-too-many"))).ok).toBe(false)
    expect(await store.save(PROJECT, note("note-0", "Updated."))).toEqual({ ok: true, replaced: true })
  })

  test("a file that is not a valid note is left out of the list", async () => {
    const files = createInMemoryMemoryFiles({ "projects/project-a/broken.md": "no frontmatter here" })
    const store = new MemoryStore(files)

    expect(await store.list(PROJECT)).toEqual([])
  })
})
