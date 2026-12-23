import "#client/lib/testing/setupHappyDom.ts"
import { describe, expect, test } from "vite-plus/test"
import { act } from "react"
import { renderForLoopCheck } from "#client/lib/testing/renderForLoopCheck.tsx"
import { LoopProgressSection } from "#client/app/LoopProgressSection.tsx"
import type { LoopProgressSnapshot } from "#shared/types.ts"

function snapshot(overrides: Partial<LoopProgressSnapshot> = {}): LoopProgressSnapshot {
  return {
    chatId: "c1",
    armed: true,
    rows: [
      { runId: "progress:0", label: "Add ports/adapters seal", status: "done", startedAt: 0, finishedAt: null },
      { runId: "r1", label: "Split the pane tree", status: "failed", startedAt: 10, finishedAt: 15 },
      { runId: "r2", label: "Migrate useKannaState.ts", status: "running", startedAt: 20, finishedAt: null },
      { runId: "next", label: "Wire the transcript viewport", status: "pending", startedAt: 0, finishedAt: null },
    ],
    rateLimit: null,
    completed: 1,
    total: 4,
    legacyUnfinished: 0,
    ...overrides,
  }
}

describe("LoopProgressSection", () => {
  test("renders every step, in checklist order, without a render loop", async () => {
    const result = await renderForLoopCheck(<LoopProgressSection loopProgress={snapshot()} />)
    try {
      expect(result.loopWarnings).toEqual([])
      const text = document.body.textContent ?? ""
      expect(text).toContain("Progress")
      for (const label of [
        "Add ports/adapters seal",
        "Split the pane tree",
        "Migrate useKannaState.ts",
        "Wire the transcript viewport",
      ]) {
        expect(text).toContain(label)
      }
      expect(text.indexOf("Add ports/adapters seal")).toBeLessThan(
        text.indexOf("Wire the transcript viewport"),
      )
    } finally {
      await result.cleanup()
    }
  })

  test("each status gets its own icon, so a step reads as done, failed, running or pending", async () => {
    const result = await renderForLoopCheck(<LoopProgressSection loopProgress={snapshot()} />)
    try {
      const icons = [...document.body.querySelectorAll("svg.lucide")].map((el) => el.getAttribute("class") ?? "")
      const rowIcons = icons.filter((cls) => cls.includes("h-4 w-4 flex-shrink-0"))
      expect(rowIcons).toHaveLength(4)
      expect(new Set(rowIcons).size).toBe(4)
    } finally {
      await result.cleanup()
    }
  })

  test("returns null when never armed and no rows", async () => {
    const result = await renderForLoopCheck(
      <LoopProgressSection loopProgress={snapshot({ armed: false, rows: [] })} />,
    )
    try {
      expect(result.loopWarnings).toEqual([])
      expect((document.body.textContent ?? "").includes("Progress")).toBe(false)
    } finally {
      await result.cleanup()
    }
  })

  test("without a loop the header reads Tasks and shows the completed tally", async () => {
    const result = await renderForLoopCheck(
      <LoopProgressSection
        loopProgress={snapshot({
          armed: false,
          completed: 1,
          total: 4,
          rows: [
            { runId: "task:k:1", label: "done one", status: "done", startedAt: 0, finishedAt: null },
            { runId: "task:k:2", label: "pending two", status: "pending", startedAt: 0, finishedAt: null },
          ],
        })}
      />,
    )
    try {
      const text = document.body.textContent ?? ""
      expect(text).toContain("Tasks")
      expect(text).not.toContain("Progress")
      expect(text).toContain("1/4 completed")
      expect(text).toContain("done one")
    } finally {
      await result.cleanup()
    }
  })

  test("proposed rate-limit shows a Resume action that accepts the schedule", async () => {
    const calls: Array<{ scheduleId: string }> = []
    const result = await renderForLoopCheck(
      <LoopProgressSection
        loopProgress={snapshot({
          rateLimit: { scheduleId: "sched-9", resetAt: Date.now() + 60_000, tz: "Asia/Saigon", scheduled: false },
        })}
        onResume={(scheduleId) => {
          calls.push({ scheduleId })
          return Promise.resolve()
        }}
      />,
    )
    try {
      const button = [...document.body.querySelectorAll("button")].find(
        (b) => (b.textContent ?? "").includes("Resume"),
      )
      expect(button).toBeDefined()
      await act(async () => {
        button!.dispatchEvent(new MouseEvent("click", { bubbles: true }))
      })
      expect(calls).toEqual([{ scheduleId: "sched-9" }])
    } finally {
      await result.cleanup()
    }
  })

  test("scheduled rate-limit still offers Resume now, so a user who swapped accounts need not wait", async () => {
    const calls: string[] = []
    const result = await renderForLoopCheck(
      <LoopProgressSection
        loopProgress={snapshot({
          rateLimit: { scheduleId: "sched-9", resetAt: Date.now() + 60_000, tz: "Asia/Saigon", scheduled: true },
        })}
        onResume={(scheduleId) => {
          calls.push(scheduleId)
          return Promise.resolve()
        }}
      />,
    )
    try {
      const button = [...document.body.querySelectorAll("button")].find(
        (b) => (b.textContent ?? "").includes("Resume now"),
      )
      expect(button).toBeDefined()
      await act(async () => {
        button!.dispatchEvent(new MouseEvent("click", { bubbles: true }))
      })
      expect(calls).toEqual(["sched-9"])
    } finally {
      await result.cleanup()
    }
  })

  test("unfinished tasks left in the retired list are shown with a deliberate way to recreate them natively", async () => {
    let recreated = 0
    const result = await renderForLoopCheck(
      <LoopProgressSection
        loopProgress={snapshot({ armed: false, rows: [], completed: 0, total: 0, legacyUnfinished: 2 })}
        onRecreateLegacyTasks={() => {
          recreated += 1
          return Promise.resolve()
        }}
      />,
    )
    try {
      expect(document.body.textContent ?? "").toContain("2 unfinished tasks in Kanna's retired task list")
      const button = [...document.body.querySelectorAll("button")].find(
        (b) => (b.textContent ?? "").includes("Recreate as native tasks"),
      )
      await act(async () => {
        button!.dispatchEvent(new MouseEvent("click", { bubbles: true }))
      })
      expect(recreated).toBe(1)
    } finally {
      await result.cleanup()
    }
  })

  test("retired tasks the agent skipped can be dismissed from the card", async () => {
    let dismissed = 0
    const result = await renderForLoopCheck(
      <LoopProgressSection
        loopProgress={snapshot({ armed: false, rows: [], completed: 0, total: 0, legacyUnfinished: 1 })}
        onRecreateLegacyTasks={() => Promise.resolve()}
        onDismissLegacyTasks={() => {
          dismissed += 1
          return Promise.resolve()
        }}
      />,
    )
    try {
      const button = [...document.body.querySelectorAll("button")].find((b) => (b.textContent ?? "") === "Dismiss")
      await act(async () => {
        button!.dispatchEvent(new MouseEvent("click", { bubbles: true }))
      })
      expect(dismissed).toBe(1)
    } finally {
      await result.cleanup()
    }
  })
})
