import { beforeEach, describe, expect, test } from "vite-plus/test"
import { useSlashCommandsStore } from "#client/stores/slashCommandsStore.ts"
import { selectSlashCommands, useSlashCommands } from "#client/hooks/useSlashCommands.ts"

describe("useSlashCommands", () => {
  beforeEach(() => {
    useSlashCommandsStore.setState({ byProjectId: {} })
  })

  test("selector returns cached commands for a known project", () => {
    useSlashCommandsStore.getState().setForProject("p1", [
      { name: "review", description: "r", argumentHint: "<pr>" },
    ])
    const result = selectSlashCommands(useSlashCommandsStore.getState(), "p1")
    expect(result).toEqual([
      { name: "review", description: "r", argumentHint: "<pr>" },
    ])
  })

  test("selector returns stable empty array for a missing projectId", () => {
    const state = useSlashCommandsStore.getState()
    const a = selectSlashCommands(state, "missing")
    const b = selectSlashCommands(state, "missing")
    expect(a).toBe(b)
  })

  test("selector returns stable empty array for null projectId", () => {
    const state = useSlashCommandsStore.getState()
    const a = selectSlashCommands(state, null)
    const b = selectSlashCommands(state, null)
    expect(a).toBe(b)
  })

  test("hook is exported as a function", () => {
    expect(useSlashCommands).toBeTypeOf("function")
  })
})
