import { expect, test } from "vite-plus/test"
import { createElement } from "react"
import { buttonNamed, clickOn, mountElement } from "#client/lib/testing/mountView.tsx"
import type { CronJobsGlobalRow } from "#shared/cron/types.ts"
import { EMPTY_CHAT_ACTIVITY, type SidebarData } from "#shared/types.ts"
import { buildSessionIndex } from "#client/lib/sessionIndex.ts"
import { AutomationsView } from "#client/app/AutomationsPage.tsx"

const DATA: SidebarData = {
  starredProjectGroups: [],
  projectGroups: [{
    groupKey: "p1",
    localPath: "/work/kanna",
    chats: [{ _id: "c1", _creationTime: 0, chatId: "c1", title: "Nightly audit", status: "idle", unread: false, localPath: "/work/kanna", provider: "claude", lastMessageAt: 10, activity: EMPTY_CHAT_ACTIVITY }],
    previewChats: [],
    olderChats: [],
    defaultCollapsed: false,
  }],
}

test("Automations reaches Cron jobs, Webhooks and a session's workflow runs", async () => {
  const visited: string[] = []
  const { container } = await mountElement(createElement(AutomationsView, { sessions: buildSessionIndex(DATA).sessions, cronJobs: [], nowMs: 20, onNavigate: (path: string) => visited.push(path) }))
  for (const label of ["Cron jobs", "Webhooks", "Nightly audit"]) await clickOn(buttonNamed(container, label))
  expect(visited).toEqual(["/cron", "/webhooks", "/workflows/c1"])
})

function cronRow(index: number, paused: boolean): CronJobsGlobalRow {
  return {
    projectId: "p1",
    projectPath: "/work/kanna",
    chatId: "c1",
    chatTitle: "Nightly audit",
    job: { jobId: `cron-${String(index)}`, instruction: "check ci", mode: "inline", scheduleText: "every 5m", schedule: { type: "interval", ms: 300_000 }, paused, armedAt: 1_000, nextFireAt: paused ? null : 301_000, lastRun: null, recentRuns: [] },
  }
}

test("the Cron jobs row says how many jobs are armed and paused, and says nothing extra when there are none", async () => {
  const sessions = buildSessionIndex(DATA).sessions
  const withJobs = await mountElement(createElement(AutomationsView, { sessions, cronJobs: [cronRow(1, false), cronRow(2, false), cronRow(3, true)], nowMs: 20, onNavigate: () => {} }))
  expect(buttonNamed(withJobs.container, "Cron jobs").textContent).toContain("2 armed · 1 paused")
  withJobs.unmount()
  const without = await mountElement(createElement(AutomationsView, { sessions, cronJobs: [], nowMs: 20, onNavigate: () => {} }))
  expect(buttonNamed(without.container, "Cron jobs").textContent).toBe("Cron jobsSchedules and loops, each owned by a session")
  without.unmount()
})

test("a session with a workflow running is listed first and says what is running, even when nine sessions are more recent", async () => {
  const recent = Array.from({ length: 9 }, (_, index) => ({ _id: `r${String(index)}`, _creationTime: 0, chatId: `r${String(index)}`, title: `Recent ${String(index)}`, status: "idle" as const, unread: false, localPath: "/work/kanna", provider: "claude" as const, lastMessageAt: 1_000 + index, activity: EMPTY_CHAT_ACTIVITY }))
  const running = { _id: "w1", _creationTime: 0, chatId: "w1", title: "Migrate the store", status: "running" as const, unread: false, localPath: "/work/kanna", provider: "claude" as const, lastMessageAt: 1, activity: { ...EMPTY_CHAT_ACTIVITY, workflow: { name: "migrate", agentCount: 3 } } }
  const data: SidebarData = { starredProjectGroups: [], projectGroups: [{ groupKey: "p1", localPath: "/work/kanna", chats: [...recent, running], previewChats: [], olderChats: [], defaultCollapsed: false }] }
  const { container } = await mountElement(createElement(AutomationsView, { sessions: buildSessionIndex(data).sessions, cronJobs: [], nowMs: 2_000, onNavigate: () => undefined }))
  const rows = [...container.querySelectorAll("#automations-workflows-list button")].map((row) => row.textContent ?? "")
  expect(rows[0]).toContain("Migrate the store")
  expect(rows[0]).toContain("Running migrate with 3 agents")
  expect(rows).toHaveLength(8)
})
