import { beforeEach, describe, expect, test } from "vite-plus/test"
import { useQuickSwitcherStore } from "#client/stores/quickSwitcherStore.ts"

beforeEach(() => {
  useQuickSwitcherStore.getState().closeSwitcher()
})

describe("quickSwitcherStore", () => {
  test("opens at the project step with an empty query", () => {
    useQuickSwitcherStore.getState().openSwitcher()
    const state = useQuickSwitcherStore.getState()
    expect(state.open).toBe(true)
    expect(state.step).toBe("projects")
    expect(state.query).toBe("")
  })

  test("toggling closes an open switcher", () => {
    useQuickSwitcherStore.getState().openSwitcher()
    useQuickSwitcherStore.getState().toggleSwitcher()
    expect(useQuickSwitcherStore.getState().open).toBe(false)
  })

  test("reopening discards the previous query and step", () => {
    useQuickSwitcherStore.getState().openSwitcher()
    useQuickSwitcherStore.getState().setQuery("kanna")
    useQuickSwitcherStore.getState().drillIntoProject("p1", "kanna")
    useQuickSwitcherStore.getState().closeSwitcher()
    useQuickSwitcherStore.getState().openSwitcher()

    const state = useQuickSwitcherStore.getState()
    expect(state.step).toBe("projects")
    expect(state.query).toBe("")
    expect(state.projectId).toBeNull()
  })

  test("drilling into a project clears the query so sessions start unfiltered", () => {
    useQuickSwitcherStore.getState().openSwitcher()
    useQuickSwitcherStore.getState().setQuery("kan")
    useQuickSwitcherStore.getState().drillIntoProject("p1", "kanna")

    const state = useQuickSwitcherStore.getState()
    expect(state.step).toBe("sessions")
    expect(state.projectId).toBe("p1")
    expect(state.projectName).toBe("kanna")
    expect(state.query).toBe("")
    expect(state.highlightKey).toBeNull()
  })

  test("going back returns to the project step and forgets the project", () => {
    useQuickSwitcherStore.getState().openSwitcher()
    useQuickSwitcherStore.getState().drillIntoProject("p1", "kanna")
    useQuickSwitcherStore.getState().backToProjects()

    const state = useQuickSwitcherStore.getState()
    expect(state.step).toBe("projects")
    expect(state.projectId).toBeNull()
    expect(state.open).toBe(true)
  })

  test("typing resets the highlight to the best match", () => {
    useQuickSwitcherStore.getState().openSwitcher()
    useQuickSwitcherStore.getState().setHighlight("session:c-3", 3)
    useQuickSwitcherStore.getState().setQuery("a")
    expect(useQuickSwitcherStore.getState().highlightKey).toBeNull()
  })

  test("the highlight wraps at both ends of the list", () => {
    useQuickSwitcherStore.getState().openSwitcher()
    const keys = ["a", "b", "c"]
    useQuickSwitcherStore.getState().moveHighlight(-1, keys)
    expect(useQuickSwitcherStore.getState().highlightKey).toBe("c")

    useQuickSwitcherStore.getState().moveHighlight(1, keys)
    expect(useQuickSwitcherStore.getState().highlightKey).toBe("a")
  })
})
