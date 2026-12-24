import { beforeEach, describe, expect, test } from "vite-plus/test"
import {
  DEFAULT_SIDEBAR_WIDTH,
  MAX_SIDEBAR_WIDTH,
  MIN_SIDEBAR_WIDTH,
  SIDEBAR_CONTENT_MIN_WIDTH,
  SIDEBAR_CONTENT_MIN_WIDTH_SETTINGS,
  resolveSidebarWidth,
  useKannaSidebarStore,
} from "#client/stores/kannaSidebarStore.ts"
import { EMPTY_CHAT_ACTIVITY, type SidebarProjectGroup } from "#shared/types.ts"

function reset() {
  useKannaSidebarStore.setState({
    collapsedSections: new Set<string>(),
    expandedGroups: new Set<string>(),
    expandedGroupsSnapshot: new Set<string>(),
    initializedCollapsedGroupKeys: new Set<string>(),
    revealedChatId: null,
    sidebarWidth: DEFAULT_SIDEBAR_WIDTH,
  })
}

const s = () => useKannaSidebarStore.getState()

function group(groupKey: string, rows: { chatId: string }[]): SidebarProjectGroup {
  const chats = rows.map((row) => ({
    _id: row.chatId,
    _creationTime: 1,
    chatId: row.chatId,
    title: row.chatId,
    status: "idle" as const,
    unread: false,
    localPath: `/tmp/${groupKey}`,
    provider: "claude" as const,
    activity: EMPTY_CHAT_ACTIVITY,
  }))
  return { groupKey, localPath: `/tmp/${groupKey}`, chats, previewChats: chats, olderChats: [], defaultCollapsed: true }
}

describe("kannaSidebarStore — sections and groups", () => {
  beforeEach(reset)

  test("toggleSectionCollapsed flips one key", () => {
    s().toggleSectionCollapsed("g1")
    expect(s().collapsedSections.has("g1")).toBe(true)
    s().toggleSectionCollapsed("g1")
    expect(s().collapsedSections.has("g1")).toBe(false)
  })

  test("toggleGroupExpanded flips one key", () => {
    s().toggleGroupExpanded("g1")
    expect(s().expandedGroups.has("g1")).toBe(true)
    s().toggleGroupExpanded("g1")
    expect(s().expandedGroups.has("g1")).toBe(false)
  })

  test("toggleAllSectionsCollapsed collapses everything, then restores the previous expansion", () => {
    s().toggleGroupExpanded("g1")

    s().toggleAllSectionsCollapsed(["g1", "g2"])
    expect(s().collapsedSections).toEqual(new Set(["g1", "g2"]))
    expect(s().expandedGroups.size).toBe(0)

    s().toggleAllSectionsCollapsed(["g1", "g2"])
    expect(s().collapsedSections.size).toBe(0)
    expect(s().expandedGroups).toEqual(new Set(["g1"]))
  })

  test("toggleAllSectionsCollapsed with no groups is a no-op", () => {
    const before = s()
    before.toggleAllSectionsCollapsed([])
    expect(useKannaSidebarStore.getState()).toBe(before)
  })

  describe("reconcileSidebarGroups", () => {
    test("applies defaultCollapsed the first time a group is seen", () => {
      s().reconcileSidebarGroups([
        { groupKey: "g1", defaultCollapsed: true },
        { groupKey: "g2", defaultCollapsed: false },
      ])

      expect(s().collapsedSections).toEqual(new Set(["g1"]))
    })

    test("does not re-apply defaultCollapsed after the user expands the group", () => {
      s().reconcileSidebarGroups([{ groupKey: "g1", defaultCollapsed: true }])
      s().toggleSectionCollapsed("g1")
      expect(s().collapsedSections.has("g1")).toBe(false)

      s().reconcileSidebarGroups([{ groupKey: "g1", defaultCollapsed: true }])

      expect(s().collapsedSections.has("g1")).toBe(false)
    })

    test("drops collapsed keys for groups that no longer exist", () => {
      s().reconcileSidebarGroups([
        { groupKey: "g1", defaultCollapsed: true },
        { groupKey: "g2", defaultCollapsed: true },
      ])
      expect(s().collapsedSections).toEqual(new Set(["g1", "g2"]))

      s().reconcileSidebarGroups([{ groupKey: "g1", defaultCollapsed: true }])

      expect(s().collapsedSections).toEqual(new Set(["g1"]))
    })

    test("re-applies defaultCollapsed once a removed group comes back", () => {
      s().reconcileSidebarGroups([{ groupKey: "g1", defaultCollapsed: true }])
      s().toggleSectionCollapsed("g1")
      s().reconcileSidebarGroups([])

      s().reconcileSidebarGroups([{ groupKey: "g1", defaultCollapsed: true }])

      expect(s().collapsedSections.has("g1")).toBe(true)
    })

    test("keeps the same collapsedSections reference when nothing changed", () => {
      s().reconcileSidebarGroups([{ groupKey: "g1", defaultCollapsed: true }])
      const before = s().collapsedSections

      s().reconcileSidebarGroups([{ groupKey: "g1", defaultCollapsed: true }])

      expect(s().collapsedSections).toBe(before)
    })
  })

  test("revealSidebarChat does not reopen a project the user collapsed while its chat stays open", () => {
    const groups = [group("g1", [{ chatId: "c1" }])]
    s().reconcileSidebarGroups(groups)
    s().revealSidebarChat("c1", groups)
    s().toggleSectionCollapsed("g1")

    s().revealSidebarChat("c1", groups)

    expect(s().collapsedSections.has("g1")).toBe(true)
  })
})

describe("kannaSidebarStore — width", () => {
  beforeEach(reset)

  test("nudgeSidebarWidth steps and clamps inside the store", () => {
    s().nudgeSidebarWidth(16)
    expect(s().sidebarWidth).toBe(DEFAULT_SIDEBAR_WIDTH + 16)

    for (let i = 0; i < 100; i++) s().nudgeSidebarWidth(-16)
    expect(s().sidebarWidth).toBe(MIN_SIDEBAR_WIDTH)

    for (let i = 0; i < 100; i++) s().nudgeSidebarWidth(16)
    expect(s().sidebarWidth).toBe(MAX_SIDEBAR_WIDTH)
  })

  test("setSidebarWidth clamps out-of-range values", () => {
    s().setSidebarWidth(10_000)
    expect(s().sidebarWidth).toBe(MAX_SIDEBAR_WIDTH)

    s().setSidebarWidth(0)
    expect(s().sidebarWidth).toBe(MIN_SIDEBAR_WIDTH)
  })
})

describe("resolveSidebarWidth", () => {
  test("honours the requested width when the viewport can afford it", () => {
    expect(resolveSidebarWidth({ requestedWidth: MAX_SIDEBAR_WIDTH, viewportWidth: 1440 })).toBe(
      MAX_SIDEBAR_WIDTH,
    )
  })

  test("gives the content column its minimum before the sidebar gets its wish", () => {
    expect(resolveSidebarWidth({ requestedWidth: MAX_SIDEBAR_WIDTH, viewportWidth: 900 })).toBe(
      900 - SIDEBAR_CONTENT_MIN_WIDTH,
    )
  })

  test("never yields less than the sidebar floor, even on a tiny viewport", () => {
    expect(resolveSidebarWidth({ requestedWidth: MAX_SIDEBAR_WIDTH, viewportWidth: 560 })).toBe(
      MIN_SIDEBAR_WIDTH,
    )
    expect(resolveSidebarWidth({ requestedWidth: MAX_SIDEBAR_WIDTH, viewportWidth: 100 })).toBe(
      MIN_SIDEBAR_WIDTH,
    )
  })

  test("passes the stored width through when the viewport is unmeasured", () => {
    expect(resolveSidebarWidth({ requestedWidth: MAX_SIDEBAR_WIDTH, viewportWidth: 0 })).toBe(
      MAX_SIDEBAR_WIDTH,
    )
  })

  test("still clamps the request to the sidebar's own bounds", () => {
    expect(resolveSidebarWidth({ requestedWidth: 10_000, viewportWidth: 4000 })).toBe(
      MAX_SIDEBAR_WIDTH,
    )
    expect(resolveSidebarWidth({ requestedWidth: 10, viewportWidth: 1440 })).toBe(
      MIN_SIDEBAR_WIDTH,
    )
    expect(resolveSidebarWidth({ requestedWidth: Number.NaN, viewportWidth: 1440 })).toBe(
      DEFAULT_SIDEBAR_WIDTH,
    )
  })

  test("reserves more room for the settings split layout", () => {
    const args = { requestedWidth: MAX_SIDEBAR_WIDTH, viewportWidth: 1000 }
    expect(resolveSidebarWidth(args)).toBe(MAX_SIDEBAR_WIDTH)
    expect(
      resolveSidebarWidth({ ...args, contentMinWidth: SIDEBAR_CONTENT_MIN_WIDTH_SETTINGS }),
    ).toBe(1000 - SIDEBAR_CONTENT_MIN_WIDTH_SETTINGS)
  })

  test("is monotonic in viewport width", () => {
    let previous = 0
    for (let viewportWidth = 300; viewportWidth <= 2000; viewportWidth += 10) {
      const width = resolveSidebarWidth({ requestedWidth: MAX_SIDEBAR_WIDTH, viewportWidth })
      expect(width).toBeGreaterThanOrEqual(previous)
      previous = width
    }
  })
})
