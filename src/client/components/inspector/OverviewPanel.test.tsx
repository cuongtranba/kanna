import { afterEach, expect, test } from "vite-plus/test"
import { createElement } from "react"
import type { ChatDiffSnapshot } from "#shared/git-diff-types.ts"
import { buttonNamed, clickOn, mountView, type MountedView } from "#client/lib/testing/mountView.tsx"
import type { InspectorSection } from "#client/components/inspector/Inspector.tsx"
import { OverviewPanel, type OverviewPanelProps } from "#client/components/inspector/OverviewPanel.tsx"
import { InspectorReviewProvider, type InspectorReview } from "#client/components/inspector/reviewTarget.tsx"

let view: MountedView | undefined

afterEach(() => {
  view?.unmount()
  view = undefined
})

function change(path: string, additions: number, deletions: number, changeType: "modified" | "deleted" = "modified") {
  return { path, changeType, isUntracked: false, additions, deletions, patchDigest: path }
}

function overview(diffs: ChatDiffSnapshot | null, opened: InspectorSection[], reviewed: InspectorReview[]) {
  const props: OverviewPanelProps = {
    chatId: "chat-a",
    viewer: { chatId: "chat-a", paneId: "pane-left" },
    runtime: { localPath: "/work/app", provider: "claude", planMode: false, policyOverride: null },
    entries: [],
    resolvedBindings: [],
    messages: [],
    diffs,
    queuedMessages: [],
    backgroundTasks: [],
    subagentRuns: {},
    loadRunEntries: async () => ({ messages: [], hasOlder: false, olderCursor: null }),
    onOpenSection: (section) => { opened.push(section) },
  }
  return createElement(InspectorReviewProvider, { onReview: (review: InspectorReview) => { reviewed.push(review) }, children: createElement(OverviewPanel, props) })
}

function sectionOf(container: HTMLElement, title: string): HTMLElement {
  const heading = [...container.querySelectorAll("h3")].find((node) => node.textContent === title)
  const section = heading?.closest("section")
  if (!(section instanceof HTMLElement)) throw new Error(`no ${title} section`)
  return section
}

test("the overview totals the session's changes, lists the first five files and says how many more there are", async () => {
  const files = [change("a.ts", 10, 2), change("b.ts", 1, 0), change("c.ts", 0, 3), change("d.ts", 4, 4), change("e.ts", 2, 1), change("f.ts", 5, 5), change("g.ts", 1, 1)]
  view = await mountView(overview({ status: "ready", files }, [], []))
  const changes = sectionOf(view.container, "Changes")
  expect(changes.querySelector("h3")?.nextElementSibling?.textContent).toBe("+23 −16")
  expect([...changes.querySelectorAll("[data-overview-change]")].map((row) => row.getAttribute("data-overview-change"))).toEqual(["a.ts", "b.ts", "c.ts", "d.ts", "e.ts"])
  expect(changes.textContent).toContain("2 more changed files are in Changes.")
})

test("a changed file opens for review from the checkout it lives in, a deleted one cannot be opened, and a heading opens its full section", async () => {
  const opened: InspectorSection[] = []
  const reviewed: InspectorReview[] = []
  view = await mountView(overview({ status: "ready", files: [change("src/a.ts", 1, 1), change("gone.ts", 0, 9, "deleted")] }, opened, reviewed))
  await clickOn(buttonNamed(view.container, "Review src/a.ts"))
  expect(reviewed.map((review) => review.path)).toEqual(["/work/app/src/a.ts"])
  expect([...view.container.querySelectorAll("button")].map((button) => button.getAttribute("aria-label")).filter((label) => label?.startsWith("Review"))).toEqual(["Review src/a.ts"])
  await clickOn(buttonNamed(view.container, "Open Changes"))
  await clickOn(buttonNamed(view.container, "Open Artifacts"))
  expect(opened).toEqual(["changes", "artifacts"])
})

test("the overview says why there are no changes to show instead of an empty list", async () => {
  view = await mountView(overview(null, [], []))
  expect(sectionOf(view.container, "Changes").textContent).toContain("Checking this checkout for changes")
  await view.render(overview({ status: "no_repo", files: [] }, [], []))
  expect(sectionOf(view.container, "Changes").textContent).toContain("This folder is not a Git repository.")
  await view.render(overview({ status: "ready", files: [] }, [], []))
  expect(sectionOf(view.container, "Changes").textContent).toContain("No file changes yet.")
  expect(sectionOf(view.container, "Connectors").textContent).toContain("No MCP servers added yet.")
  expect(sectionOf(view.container, "Session").textContent).toContain("/work/app")
})
