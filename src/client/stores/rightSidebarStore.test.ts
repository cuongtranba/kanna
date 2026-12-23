import { checkoutOwnerKey } from "#client/lib/checkoutOwner.ts"
import { beforeEach, describe, expect, test } from "vite-plus/test"
import {
  DEFAULT_RIGHT_SIDEBAR_SIZE,
  DEFAULT_RIGHT_SIDEBAR_VISIBILITY_STATE,
  migrateRightSidebarStore,
  RIGHT_SIDEBAR_MIN_WIDTH_PX,
  useRightSidebarStore,
} from "#client/stores/rightSidebarStore.ts"

const PROJECT_ID = "project-1"

describe("rightSidebarStore", () => {
  beforeEach(() => {
    useRightSidebarStore.setState({ size: DEFAULT_RIGHT_SIDEBAR_SIZE, projects: {}, projectUi: {} })
  })

  test("defaults to a closed drawer", () => {
    const visibility = useRightSidebarStore.getState().projects[PROJECT_ID] ?? DEFAULT_RIGHT_SIDEBAR_VISIBILITY_STATE
    expect(visibility.isVisible).toBe(false)
    expect(useRightSidebarStore.getState().size).toBe(DEFAULT_RIGHT_SIDEBAR_SIZE)
  })

  test("exports the expected pixel min width", () => {
    expect(RIGHT_SIDEBAR_MIN_WIDTH_PX).toBe(370)
  })

  test("keeps visibility isolated per project while sharing width", () => {
    useRightSidebarStore.getState().toggleVisibility(PROJECT_ID)
    useRightSidebarStore.getState().setSize(34)
    useRightSidebarStore.getState().toggleVisibility("project-2")

    expect(useRightSidebarStore.getState().projects[PROJECT_ID]).toEqual({
      isVisible: true,
    })
    expect(useRightSidebarStore.getState().projects["project-2"]).toEqual({
      isVisible: true,
    })
    expect(useRightSidebarStore.getState().size).toBe(34)
  })

  test("clamps resized widths", () => {
    useRightSidebarStore.getState().setSize(4)
    expect(useRightSidebarStore.getState().size).toBe(20)

    useRightSidebarStore.getState().setSize(80)
    expect(useRightSidebarStore.getState().size).toBe(80)
  })

  test("clearing a project removes its saved drawer state without resetting global width", () => {
    useRightSidebarStore.getState().toggleVisibility(PROJECT_ID)
    useRightSidebarStore.getState().setSize(42)
    useRightSidebarStore.getState().setViewMode(PROJECT_ID, "changes")
    useRightSidebarStore.getState().clearProject(PROJECT_ID)

    const visibility = useRightSidebarStore.getState().projects[PROJECT_ID] ?? DEFAULT_RIGHT_SIDEBAR_VISIBILITY_STATE
    expect(visibility.isVisible).toBe(false)
    expect(useRightSidebarStore.getState().size).toBe(42)
    expect(useRightSidebarStore.getState().projectUi[PROJECT_ID]).toBeUndefined()
  })

  test("clearing a project also forgets the commit drafts of its worktree checkouts but not another project's", () => {
    const worktree = checkoutOwnerKey(PROJECT_ID, "/work/.kanna-worktrees/app/feature-x")
    const otherProject = checkoutOwnerKey("project-2", "/work/other")
    useRightSidebarStore.getState().setCommitSummary(worktree, "wip")
    useRightSidebarStore.getState().setCommitSummary(otherProject, "keep")
    useRightSidebarStore.getState().clearProject(PROJECT_ID)

    expect(useRightSidebarStore.getState().projectUi[worktree]).toBeUndefined()
    expect(useRightSidebarStore.getState().projectUi[otherProject]?.summary).toBe("keep")
  })

  test("migration preserves per-project visibility and promotes the first valid project size to global width", async () => {
    const migrated = await migrateRightSidebarStore({
        projects: {
          [PROJECT_ID]: {
            isVisible: true,
            size: 34,
          },
          "project-2": {
            isVisible: false,
            size: 26,
          },
        },
      })

    expect(migrated).toEqual({
      size: 34,
      projects: {
        [PROJECT_ID]: {
          isVisible: true,
        },
        "project-2": {
          isVisible: false,
        },
      },
      projectUi: {},
    })
  })

  test("keeps sidebar ui state isolated per project", () => {
    useRightSidebarStore.getState().setViewMode(PROJECT_ID, "changes")
    useRightSidebarStore.getState().setCommitDraft(PROJECT_ID, { summary: "feat: one", description: "body" })
    useRightSidebarStore.getState().reconcileCollapsedPaths(PROJECT_ID, ["a.ts"])
    useRightSidebarStore.getState().toggleCollapsedPath(PROJECT_ID, "a.ts")

    useRightSidebarStore.getState().setViewMode("project-2", "history")
    useRightSidebarStore.getState().setCommitDraft("project-2", { summary: "feat: two", description: "" })

    expect(useRightSidebarStore.getState().projectUi[PROJECT_ID]).toEqual({
      viewMode: "changes",
      summary: "feat: one",
      description: "body",
      collapsedPaths: { "a.ts": false },
    })
    expect(useRightSidebarStore.getState().projectUi["project-2"]).toEqual({
      viewMode: "history",
      summary: "feat: two",
      description: "",
      collapsedPaths: {},
    })
  })

  test("migration preserves persisted global size and project ui when already present", async () => {
    const migrated = await migrateRightSidebarStore({
      size: 44,
      projects: {
        [PROJECT_ID]: {
          isVisible: true,
          size: 34,
        },
      },
      projectUi: {
        [PROJECT_ID]: {
          viewMode: "changes",
          collapsedPaths: { "a.ts": false },
          summary: "feat: one",
          description: "body",
        },
      },
    })

    expect(migrated).toEqual({
      size: 44,
      projects: {
        [PROJECT_ID]: {
          isVisible: true,
        },
      },
      projectUi: {
        [PROJECT_ID]: {
          viewMode: "changes",
          collapsedPaths: { "a.ts": false },
          summary: "feat: one",
          description: "body",
        },
      },
    })
  })
})

describe("rightSidebarStore — commit field actions", () => {
  beforeEach(() => {
    useRightSidebarStore.setState({ size: DEFAULT_RIGHT_SIDEBAR_SIZE, projects: {}, projectUi: {} })
  })

  test("setCommitSummary leaves the description untouched", () => {
    useRightSidebarStore.getState().setCommitDraft("p1", { summary: "old", description: "body" })
    useRightSidebarStore.getState().setCommitSummary("p1", "feat: new")

    expect(useRightSidebarStore.getState().projectUi.p1?.summary).toBe("feat: new")
    expect(useRightSidebarStore.getState().projectUi.p1?.description).toBe("body")
  })

  test("setCommitDescription leaves the summary untouched", () => {
    useRightSidebarStore.getState().setCommitDraft("p1", { summary: "feat: x", description: "old" })
    useRightSidebarStore.getState().setCommitDescription("p1", "new body")

    expect(useRightSidebarStore.getState().projectUi.p1?.summary).toBe("feat: x")
    expect(useRightSidebarStore.getState().projectUi.p1?.description).toBe("new body")
  })

  test("re-setting the same value is a no-op", () => {
    useRightSidebarStore.getState().setCommitSummary("p1", "same")
    const after = useRightSidebarStore.getState()
    after.setCommitSummary("p1", "same")
    expect(useRightSidebarStore.getState()).toBe(after)
  })
})
