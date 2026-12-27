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
    ...overrides,
  }
}

describe("LoopProgressSection", () => {
  test("a long list stays one line naming the running step until the reader opens it", async () => {
    const result = await renderForLoopCheck(<LoopProgressSection chatWorking={false} loopProgress={snapshot({ chatId: "collapsed" })} />)
    try {
      expect(result.loopWarnings).toEqual([])
      const text = document.body.textContent ?? ""
      expect(text).toContain("Migrate useKannaState.ts")
      expect(text).toContain("1/4 completed")
      expect(text).toContain("1 failed")
      expect(text).not.toContain("Add ports/adapters seal")
      expect(text).not.toContain("Wire the transcript viewport")
    } finally {
      await result.cleanup()
    }
  })

  test("opening the list shows every step in checklist order with its status, and closing hides them", async () => {
    const result = await renderForLoopCheck(<LoopProgressSection chatWorking={false} loopProgress={snapshot({ chatId: "opened" })} />)
    const toggle = async () => act(async () => {
      document.body.querySelector<HTMLButtonElement>("button[aria-expanded]")!.click()
    })
    try {
      await toggle()
      expect([...document.body.querySelectorAll("li")].map((row) => row.textContent)).toEqual([
        "Done: Add ports/adapters seal",
        "Failed: Split the pane tree",
        "In progress: Migrate useKannaState.ts",
        "Pending: Wire the transcript viewport",
      ])
      await toggle()
      expect(document.body.querySelectorAll("li")).toHaveLength(0)
    } finally {
      await result.cleanup()
    }
  })

  test("returns null when never armed and no rows", async () => {
    const result = await renderForLoopCheck(
      <LoopProgressSection chatWorking={false} loopProgress={snapshot({ armed: false, rows: [] })} />,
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
      <LoopProgressSection chatWorking={false}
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
      expect(text).toContain("pending two")
    } finally {
      await result.cleanup()
    }
  })

  test("the running step's ring turns only while the chat is working, so a task left in progress after the turn ends stays still", async () => {
    const taskList = snapshot({ chatId: "ring", armed: false })
    const idle = await renderForLoopCheck(<LoopProgressSection chatWorking={false} loopProgress={taskList} />)
    try {
      expect(document.body.innerHTML).not.toContain("animate-kanna-working")
    } finally {
      await idle.cleanup()
    }
    const working = await renderForLoopCheck(<LoopProgressSection chatWorking loopProgress={taskList} />)
    try {
      expect(document.body.innerHTML).toContain("animate-kanna-working")
    } finally {
      await working.cleanup()
    }
  })

  test("proposed rate-limit shows a Resume action that accepts the schedule", async () => {
    const calls: Array<{ scheduleId: string }> = []
    const result = await renderForLoopCheck(
      <LoopProgressSection chatWorking={false}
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
      <LoopProgressSection chatWorking={false}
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
})
