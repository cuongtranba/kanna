import { afterEach, expect, test } from "vite-plus/test"
import { act, createElement } from "react"
import "#client/lib/testing/setupHappyDom.ts"
import type { ChatHistoryPage, HydratedTranscriptMessage, SubagentRunSummary, TranscriptEntry } from "#shared/types.ts"
import { buttonNamed, clickOn, mountView, type MountedView } from "#client/lib/testing/mountView.tsx"
import { useInspectorActivityStore } from "#client/stores/inspectorActivityStore.ts"
import { useTranscriptJumpStore } from "#client/stores/transcriptJumpStore.ts"
import { InspectorReviewProvider, type InspectorReview } from "#client/components/inspector/reviewTarget.tsx"
import { ActivityPanel, ArtifactsPanel, Inspector, SessionContext, TerminalPanel, type InspectorSection } from "#client/components/inspector/Inspector.tsx"

let view: MountedView | null = null

afterEach(() => {
  view?.unmount()
  view = null
  useInspectorActivityStore.setState({ pages: {}, expanded: {} })
  useTranscriptJumpStore.setState({ pending: null, claimant: null, outcomes: {} })
})

function sectionTabs(container: HTMLElement): string[] {
  return [...container.querySelectorAll('[role="tab"]')].map((tab) => `${tab.textContent}${tab.getAttribute("aria-selected") === "true" ? "*" : ""}`)
}

async function pressKey(target: Element, key: string) {
  await act(async () => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }))
  })
}

test("the inspector names the session and checkout it describes, offers five sections as tabs and closes from its own button", async () => {
  const picked: InspectorSection[] = []
  const closed: string[] = []
  view = await mountView(createElement(Inspector, {
    owner: { title: "Review sidebar layout", checkoutLabel: "kanna-app · alpha · main checkout" },
    section: "activity",
    onSectionChange: (section: InspectorSection) => picked.push(section),
    onClose: () => closed.push("close"),
    panels: { overview: "overview body", changes: "changes body", terminal: "terminal body", activity: "activity body", artifacts: "artifacts body" },
    focusRequest: null,
    onFocusRequestHandled: () => {},
  }))
  const region = view.container.querySelector('[role="region"][aria-label="Inspector"]')
  expect(region?.textContent).toContain("Review sidebar layout")
  expect(region?.textContent).toContain("kanna-app · alpha · main checkout")
  expect(sectionTabs(view.container)).toEqual(["Overview", "Changes", "Terminal", "Activity*", "Artifacts"])
  expect(view.container.querySelector('[role="tabpanel"]')?.textContent).toBe("activity body")
  const selected = view.container.querySelector('[role="tab"][aria-selected="true"]')
  if (!selected) throw new Error("no selected tab")
  await pressKey(selected, "ArrowRight")
  await pressKey(selected, "Home")
  expect(picked).toEqual(["artifacts", "overview"])
  await clickOn(buttonNamed(view.container, "Close inspector"))
  expect(closed).toEqual(["close"])
})

test("a review takes the place of the sections until it is closed, and the session stays named above it", async () => {
  const props = {
    owner: { title: "Review sidebar layout", checkoutLabel: null },
    section: "overview" as const,
    onSectionChange: () => {},
    onClose: () => {},
    panels: { overview: "overview body", changes: "", terminal: "", activity: "", artifacts: "" },
    focusRequest: null,
    onFocusRequestHandled: () => {},
  }
  view = await mountView(createElement(Inspector, { ...props, review: "reviewing rail.ts" }))
  const region = view.container.querySelector('[role="region"][aria-label="Inspector"]')
  expect(region?.textContent).toContain("Review sidebar layout")
  expect(region?.textContent).toContain("reviewing rail.ts")
  expect(view.container.querySelector('[role="tablist"]')?.hasAttribute("hidden")).toBe(true)
  expect(view.container.querySelector('[role="tabpanel"]')?.hasAttribute("hidden")).toBe(true)
  await view.render(createElement(Inspector, props))
  expect(view.container.querySelector('[role="tablist"]')?.hasAttribute("hidden")).toBe(false)
  expect(view.container.querySelector('[role="tabpanel"]')?.textContent).toBe("overview body")
})

test("without a session the inspector says so instead of naming one", async () => {
  view = await mountView(createElement(Inspector, {
    owner: null,
    section: "changes",
    onSectionChange: () => {},
    onClose: () => {},
    panels: { overview: "", changes: "", terminal: "", activity: "", artifacts: "" },
    focusRequest: null,
    onFocusRequestHandled: () => {},
  }))
  expect(view.container.textContent).toContain("No session in focus")
})

function run(overrides: Partial<SubagentRunSummary>): SubagentRunSummary {
  return {
    runId: "run-1", chatId: "chat-a", subagentId: null, subagentName: "researcher", label: "Survey rail tests", provider: "claude", model: "claude-sonnet-5-5",
    status: "running", parentUserMessageId: "u1", parentRunId: null, depth: 0, startedAt: 1_000, finishedAt: null, finalText: null, error: null, usage: null,
    pendingTool: null, entryCount: 240, recentEntries: [], ...overrides,
  }
}

function textEntry(id: string, text: string): TranscriptEntry {
  return { _id: id, createdAt: 1_000, kind: "assistant_text", text }
}

test("activity summarises the queue, background tasks and subagent runs, and pages a run's steps only when asked, newest first", async () => {
  const requests: Array<{ chatId: string; runId: string; beforeCursor?: string }> = []
  const pages: Record<string, ChatHistoryPage> = {
    newest: { messages: [textEntry("e239", "Ran the rail tests"), textEntry("e240", "Read SessionRail.tsx")], hasOlder: true, olderCursor: "idx:238" },
    "idx:238": { messages: [textEntry("e237", "Opened the rail"), textEntry("e238", "Listed the fixtures")], hasOlder: false, olderCursor: null },
  }
  view = await mountView(createElement(ActivityPanel, {
    chatId: "chat-a",
    queuedMessages: [{ id: "q1", content: "Then tidy the rail spacing", attachments: [], createdAt: 2_000 }],
    backgroundTasks: [{ id: "bg-1", taskType: "bash", description: "bun run test --watch", startedAt: 1_000, hasOutput: false }],
    subagentRuns: { "run-1": run({}) },
    loadRunEntries: async (chatId: string, runId: string, beforeCursor?: string) => {
      requests.push(beforeCursor === undefined ? { chatId, runId } : { chatId, runId, beforeCursor })
      return pages[beforeCursor ?? "newest"] ?? { messages: [], hasOlder: false, olderCursor: null }
    },
  }))
  const text = view.container.textContent ?? ""
  expect(text).toContain("1 queued")
  expect(text).toContain("Then tidy the rail spacing")
  expect(text).toContain("bun run test --watch")
  expect(text).toContain("Survey rail tests")
  expect(text).toContain("240 steps")
  expect(requests).toEqual([])
  await clickOn(buttonNamed(view.container, "Show steps"))
  expect(requests).toEqual([{ chatId: "chat-a", runId: "run-1" }])
  expect(view.container.textContent).toContain("Read SessionRail.tsx")
  await clickOn(buttonNamed(view.container, "Load older steps"))
  expect(requests).toEqual([{ chatId: "chat-a", runId: "run-1" }, { chatId: "chat-a", runId: "run-1", beforeCursor: "idx:238" }])
  const runsSection = [...view.container.querySelectorAll("section")].find((section) => section.querySelector("h3")?.textContent === "Subagent runs")
  expect([...(runsSection?.querySelectorAll("ol > li") ?? [])].map((node) => node.textContent)).toEqual(["Read SessionRail.tsx", "Ran the rail tests", "Listed the fixtures", "Opened the rail"])
  expect(view.container.textContent).not.toContain("Load older steps")
})

test("a run's steps that arrive after the inspector moved to another session never show in that session", async () => {
  let finish: (page: ChatHistoryPage) => void = () => {}
  const props = (chatId: string, runs: Record<string, SubagentRunSummary>) => ({
    chatId,
    queuedMessages: [],
    backgroundTasks: [],
    environmentId: "local",
    cloudRun: null,
    subagentRuns: runs,
    loadRunEntries: () => new Promise<ChatHistoryPage>((resolve) => { finish = resolve }),
  })
  view = await mountView(createElement(ActivityPanel, props("chat-a", { "run-1": run({}) })))
  await clickOn(buttonNamed(view.container, "Show steps"))
  await view.render(createElement(ActivityPanel, props("chat-b", { "run-1": run({ chatId: "chat-b", label: "Other session's run" }) })))
  await act(async () => finish({ messages: [textEntry("late", "Step from session A")], hasOlder: false, olderCursor: null }))
  expect(view.container.textContent).not.toContain("Step from session A")
  await view.render(createElement(ActivityPanel, props("chat-a", { "run-1": run({}) })))
  expect(view.container.textContent).toContain("Step from session A")
})

function hydrated(message: HydratedTranscriptMessage): HydratedTranscriptMessage {
  return message
}

const ARTIFACT_MESSAGES: HydratedTranscriptMessage[] = [
  hydrated({ id: "m-user", kind: "user_prompt", timestamp: "2026-01-01T00:00:00.000Z", content: "Show the rail", attachments: [{ id: "att-1", kind: "image", displayName: "rail.png", absolutePath: "/work/app/rail.png", relativePath: "rail.png", contentUrl: "/u/rail.png", mimeType: "image/png", size: 10 }] }),
  hydrated({ id: "m-diagram", kind: "assistant_text", timestamp: "2026-01-01T00:00:01.000Z", text: "Here:\n\n```mermaid\nflowchart LR\n  A --> B\n```" }),
  hydrated({ id: "m-view", kind: "assistant_text", timestamp: "2026-01-01T00:00:02.000Z", text: "```kanna-ui\n{\"version\":1,\"title\":\"Rail sizes\",\"root\":\"a\",\"elements\":{\"a\":{\"type\":\"Text\",\"props\":{\"text\":\"hi\"}}}}\n```" }),
  hydrated({ id: "m-broken", kind: "assistant_text", timestamp: "2026-01-01T00:00:03.000Z", text: "```kanna-ui\n{not json\n```" }),
  hydrated({ id: "m-plain", kind: "assistant_text", timestamp: "2026-01-01T00:00:04.000Z", text: "Plain words only." }),
  hydrated({ id: "m-code", kind: "assistant_text", timestamp: "2026-01-01T00:00:05.000Z", text: "Set it:\n\n```ts\nexport const GAP = 8\n```" }),
  hydrated({ id: "m-write", kind: "tool", toolKind: "write_file", toolName: "Write", toolId: "t-write", timestamp: "2026-01-01T00:00:06.000Z", input: { filePath: "/work/app/src/rail.ts", content: "export const RAIL = []\n" } }),
]

function artifactLabels(container: HTMLElement): string[] {
  return [...container.querySelectorAll("[data-artifact-id]")].map((node) => `${node.getAttribute("data-artifact-id")}|${node.querySelector("[data-artifact-label]")?.textContent ?? ""}`)
}

test("artifacts index the session's rendered output and code by message, name written files from the session's folder, and give unreadable output a readable fallback", async () => {
  view = await mountView(createElement(ArtifactsPanel, { viewer: { chatId: "chat-a", paneId: "pane-left" }, localPath: "/work/app", messages: ARTIFACT_MESSAGES }))
  expect(artifactLabels(view.container)).toEqual([
    "m-user:0|rail.png",
    "m-diagram:0|Diagram (mermaid)",
    "m-view:0|Rail sizes",
    "m-broken:0|Generated view that could not be read",
    "m-code:0|Code (ts)",
    "m-write:0|src/rail.ts",
  ])
})

test("a written file and an attachment open for review from their names, while rendered output only jumps to its source", async () => {
  const reviewed: InspectorReview[] = []
  view = await mountView(createElement(InspectorReviewProvider, {
    onReview: (review: InspectorReview) => { reviewed.push(review) },
    children: createElement(ArtifactsPanel, { viewer: { chatId: "chat-a", paneId: "pane-left" }, localPath: "/work/app", messages: ARTIFACT_MESSAGES }),
  }))
  await clickOn(buttonNamed(view.container, "Review src/rail.ts"))
  await clickOn(buttonNamed(view.container, "Review rail.png"))
  expect(reviewed.map((review) => [review.source.displayName, review.path, review.messageId])).toEqual([
    ["rail.ts", "/work/app/src/rail.ts", "m-write"],
    ["rail.png", "/work/app/rail.png", "m-user"],
  ])
  const diagram = view.container.querySelector('[data-artifact-id="m-diagram:0"]')
  expect(diagram?.querySelector("button[data-artifact-label]")).toBeNull()
})

test("Jump to source asks the transcript for that exact message and says when it is not in the loaded history", async () => {
  view = await mountView(createElement(ArtifactsPanel, { viewer: { chatId: "chat-a", paneId: "pane-left" }, localPath: "/work/app", messages: ARTIFACT_MESSAGES }))
  const row = view.container.querySelector('[data-artifact-id="m-diagram:0"]')
  if (!(row instanceof HTMLElement)) throw new Error("no diagram artifact")
  await clickOn(buttonNamed(row, "Jump to source"))
  const pending = useTranscriptJumpStore.getState().pending
  expect(pending).toMatchObject({ viewer: { chatId: "chat-a", paneId: "pane-left" }, messageId: "m-diagram" })
  if (!pending) throw new Error("no jump requested")
  await act(async () => useTranscriptJumpStore.getState().settle(pending.nonce, "not-loaded"))
  expect(row.textContent).toContain("Not in the loaded transcript")
})

test("the session context shows only the inputs the session actually reports", async () => {
  const runtime = { localPath: "/work/alpha/kanna-app", provider: "claude" as const, planMode: true, policyOverride: null }
  view = await mountView(createElement(SessionContext, {
    runtime,
    entries: [
      { _id: "mem", createdAt: 1, kind: "memory_loaded", path: "/work/alpha/kanna-app/CLAUDE.md" },
      { _id: "ctx", createdAt: 2, kind: "context_window_updated", usage: { usedTokens: 42_000, maxTokens: 200_000, compactsAutomatically: false } },
    ],
    resolvedBindings: [],
  }))
  const text = view.container.textContent ?? ""
  expect(text).toContain("/work/alpha/kanna-app")
  expect(text).toContain("Claude")
  expect(text).toContain("Plan mode on")
  expect(text).toContain("CLAUDE.md")
  expect(text).toContain("42k of 200k tokens")
  view.unmount()
  view = await mountView(createElement(SessionContext, { runtime: { ...runtime, planMode: false }, entries: [], resolvedBindings: [] }))
  expect(view.container.textContent).toContain("No context usage reported yet")
  expect(view.container.textContent).not.toContain("tokens")
})

test("the terminal section lists each terminal of the project and shows the one picked", async () => {
  const shown: string[] = []
  const created: string[] = []
  view = await mountView(createElement(TerminalPanel, {
    terminals: [{ id: "t1", title: "dev server" }, { id: "t2", title: "tests" }],
    onShow: (terminalId: string) => shown.push(terminalId),
    onNew: () => created.push("new"),
  }))
  await clickOn(buttonNamed(view.container, "Show tests"))
  await clickOn(buttonNamed(view.container, "Show dev server"))
  await clickOn(buttonNamed(view.container, "New terminal"))
  expect(shown).toEqual(["t2", "t1"])
  expect(created).toEqual(["new"])
})
