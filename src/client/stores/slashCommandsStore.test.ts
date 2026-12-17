import { beforeEach, describe, expect, test } from "vite-plus/test"
import { useSlashCommandsStore } from "#client/stores/slashCommandsStore.ts"

describe("slashCommandsStore", () => {
  beforeEach(() => {
    useSlashCommandsStore.setState({ byProjectId: {} })
  })

  test("setForProject stores list", () => {
    useSlashCommandsStore.getState().setForProject("p1", [
      { name: "review", description: "r", argumentHint: "<pr>" },
    ])
    expect(useSlashCommandsStore.getState().byProjectId.p1).toEqual([
      { name: "review", description: "r", argumentHint: "<pr>" },
    ])
  })

  test("setForProject replaces existing list", () => {
    useSlashCommandsStore.getState().setForProject("p1", [{ name: "a", description: "", argumentHint: "" }])
    useSlashCommandsStore.getState().setForProject("p1", [{ name: "b", description: "", argumentHint: "" }])
    expect(useSlashCommandsStore.getState().byProjectId.p1).toEqual([
      { name: "b", description: "", argumentHint: "" },
    ])
  })

  test("setForProject keeps entries for other projects", () => {
    useSlashCommandsStore.getState().setForProject("p1", [{ name: "a", description: "", argumentHint: "" }])
    useSlashCommandsStore.getState().setForProject("p2", [{ name: "b", description: "", argumentHint: "" }])
    expect(Object.keys(useSlashCommandsStore.getState().byProjectId).sort()).toEqual(["p1", "p2"])
    expect(useSlashCommandsStore.getState().byProjectId.p1).toEqual([
      { name: "a", description: "", argumentHint: "" },
    ])
  })

  test("clear removes only the named project", () => {
    useSlashCommandsStore.getState().setForProject("p1", [{ name: "x", description: "", argumentHint: "" }])
    useSlashCommandsStore.getState().setForProject("p2", [{ name: "y", description: "", argumentHint: "" }])
    useSlashCommandsStore.getState().clear("p1")
    expect(useSlashCommandsStore.getState().byProjectId.p1).toBeUndefined()
    expect(useSlashCommandsStore.getState().byProjectId.p2).toHaveLength(1)
  })

  test("clear on unknown project is a no-op", () => {
    const before = useSlashCommandsStore.getState().byProjectId
    useSlashCommandsStore.getState().clear("nope")
    expect(useSlashCommandsStore.getState().byProjectId).toBe(before)
  })
})
