import { afterEach, describe, expect, test } from "vite-plus/test"
import {
  selectPluginCommandCenterItems,
  usePluginContributionsStore,
} from "#client/stores/pluginContributionsStore.ts"

afterEach(() => {
  usePluginContributionsStore.getState().clearContributions()
})

describe("selectPluginCommandCenterItems", () => {
  test("returns a stable identity while nothing is contributed", () => {
    const first = selectPluginCommandCenterItems(usePluginContributionsStore.getState())
    const second = selectPluginCommandCenterItems(usePluginContributionsStore.getState())
    expect(first).toBe(second)
    expect(first).toHaveLength(0)
  })

  test("surfaces what was set", () => {
    usePluginContributionsStore.getState().setContributions({
      sidebarItems: [],
      panels: [],
      commandCenterItems: [
        { pluginId: "hello", name: "greet", description: "Say hello", prompt: "Say hello." },
      ],
    })

    expect(selectPluginCommandCenterItems(usePluginContributionsStore.getState())).toHaveLength(1)
  })

  test("a clear over an already-empty store is a no-op on state identity", () => {
    const before = usePluginContributionsStore.getState()
    usePluginContributionsStore.getState().clearContributions()
    expect(usePluginContributionsStore.getState()).toBe(before)
  })

  test("a clear after a contribution restores the empty identity", () => {
    const initial = selectPluginCommandCenterItems(usePluginContributionsStore.getState())
    usePluginContributionsStore.getState().setContributions({
      sidebarItems: [],
      panels: [],
      commandCenterItems: [
        { pluginId: "hello", name: "greet", description: "", prompt: "Say hello." },
      ],
    })
    usePluginContributionsStore.getState().clearContributions()

    expect(selectPluginCommandCenterItems(usePluginContributionsStore.getState())).toBe(initial)
  })
})
