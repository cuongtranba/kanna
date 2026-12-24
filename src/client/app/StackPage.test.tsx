import { afterEach, expect, test } from "vite-plus/test"
import { createElement } from "react"
import "#client/lib/testing/setupHappyDom.ts"
import { buildSessionIndex, sessionsInStack } from "#client/lib/sessionIndex.ts"
import { buttonNamed, clickOn, mountView, type MountedView } from "#client/lib/testing/mountView.tsx"
import { WORKSPACE_DATA, sessionRowIds } from "#client/lib/testing/workspaceFixture.ts"
import { useSessionScopeStore } from "#client/stores/sessionScopeStore.ts"
import { StackView } from "#client/app/StackPage.tsx"

let view: MountedView | null = null

afterEach(() => {
  view?.unmount()
  view = null
  useSessionScopeStore.getState().reset()
})

test("a stack page lists its member projects and only its own sessions, and opens the stack board", async () => {
  const navigations: string[] = []
  const index = buildSessionIndex(WORKSPACE_DATA)
  view = await mountView(createElement(StackView, {
    stack: {
      stackId: "s1",
      title: "Platform stack",
      members: [
        { projectId: "p-alpha", label: "kanna-app · alpha" },
        { projectId: "p-beta", label: "kanna-app · beta" },
      ],
    },
    sessions: sessionsInStack(index.sessions, "s1"),
    nowMs: 1_000,
    onNavigate: (path: string) => navigations.push(path),
    onOpenChat: () => {},
  }))
  expect(sessionRowIds(view.container)).toEqual(["st1"])
  await clickOn(buttonNamed(view.container, "kanna-app · beta"))
  await clickOn(buttonNamed(view.container, "Boards"))
  expect(navigations).toEqual(["/projects/p-beta", "/boards/stack/s1"])
})

test("while reconnecting a stack page keeps its members and sessions and says they may be out of date", async () => {
  const index = buildSessionIndex(WORKSPACE_DATA)
  view = await mountView(createElement(StackView, {
    stack: { stackId: "s1", title: "Platform stack", members: [{ projectId: "p-alpha", label: "kanna-app · alpha" }] },
    sessions: sessionsInStack(index.sessions, "s1"),
    nowMs: 1_000,
    onNavigate: () => {},
    onOpenChat: () => {},
    offline: true,
  }))
  expect(sessionRowIds(view.container)).toEqual(["st1"])
  expect(view.container.textContent).toContain("kanna-app · alpha")
  expect(view.container.querySelector('[role="status"]')?.textContent).toContain("Reconnecting")
})
