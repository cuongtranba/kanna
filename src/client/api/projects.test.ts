import { describe, expect, test } from "vite-plus/test"
import { fetchProjectPaths } from "#client/api/projects.ts"
import { makeFakeCommandPort } from "#client/adapters/testing/makeFakePorts.ts"

describe("fetchProjectPaths", () => {
  test("asks the project.listPaths command and returns the paths it answers with", async () => {
    const paths = [
      { path: "src/index.ts", kind: "file" as const },
      { path: "src/", kind: "dir" as const },
    ]
    const commands = makeFakeCommandPort(() => ({ paths }))

    const result = await fetchProjectPaths(commands, "proj1", "src")

    expect(result).toEqual(paths)
    expect(commands.calls).toEqual([{ type: "project.listPaths", projectId: "proj1", query: "src" }])
  })

  test("returns an empty list when no socket is connected yet", async () => {
    expect(await fetchProjectPaths(null, "proj1", "x")).toEqual([])
  })

  test("lets a rejected command surface so the typeahead can report it", async () => {
    const commands = makeFakeCommandPort(() => {
      throw new Error("Project not found")
    })

    await expect(fetchProjectPaths(commands, "gone", "x")).rejects.toThrow("Project not found")
  })
})
