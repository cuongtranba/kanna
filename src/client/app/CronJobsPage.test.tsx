
import { afterEach, describe, expect, test } from "vite-plus/test"
import { act } from "react"
import { MemoryRouter } from "react-router-dom"
import type { CronJobsGlobalRow } from "#shared/cron/types.ts"
import { renderClientMarkup } from "#client/lib/testing/renderClientMarkup.tsx"
import { useCronJobsStore } from "#client/stores/cronJobsStore.ts"
import { CronJobsPage } from "#client/app/CronJobsPage.tsx"
import { CRON_EXAMPLE_COMMAND } from "#shared/cron/parse-command.ts"
import { KannaSocketProvider } from "#client/app/KannaSocketProvider.tsx"
import type { KannaSocket } from "#client/app/socket.ts"

const sentCommands: unknown[] = []

const FAKE_SOCKET = {
  start(): void {},
  dispose(): void {},
  command(command: unknown): Promise<unknown> {
    sentCommands.push(command)
    return Promise.resolve({})
  },
} as unknown as KannaSocket

function row(index: number): CronJobsGlobalRow {
  return {
    projectId: `project-${String(index)}`,
    projectPath: `/repo/project-${String(index)}`,
    chatId: `chat-${String(index)}`,
    chatTitle: `chat ${String(index)}`,
    job: {
      jobId: `cron-${String(index)}`,
      instruction: `check ci ${String(index)}`,
      mode: "inline",
      scheduleText: "every 5m",
      schedule: { type: "interval", ms: 300_000 },
      paused: false,
      armedAt: 1_000,
      nextFireAt: 301_000,
      lastRun: null,
      recentRuns: [],
    },
  }
}

async function mountPage(rows: readonly CronJobsGlobalRow[]) {
  useCronJobsStore.setState({ rows })
  return renderClientMarkup(
    <MemoryRouter>
      <KannaSocketProvider socket={FAKE_SOCKET}>
        <CronJobsPage />
      </KannaSocketProvider>
    </MemoryRouter>,
  )
}

afterEach(() => {
  useCronJobsStore.setState({ rows: [] })
  sentCommands.length = 0
})

describe("CronJobsPage scroll container (#772)", () => {
  test("root is its own scroll container — the shell outlet is overflow-hidden", async () => {
    const { container, cleanup } = await mountPage([row(1)])
    try {
      const root = container.firstElementChild
      expect(root).not.toBeNull()
      const cls = root?.className ?? ""
      expect(cls).toContain("overflow-y-auto")
      expect(cls).toContain("min-h-0")
      expect(cls).toContain("flex-1")
      expect(cls).toContain("flex-col")
    } finally {
      await cleanup()
    }
  })

  test("every armed job is rendered — a job below the fold is reachable", async () => {
    const rows = [row(1), row(2), row(3), row(4), row(5), row(6)]
    const { container, cleanup } = await mountPage(rows)
    try {
      for (const entry of rows) {
        expect(container.textContent ?? "").toContain(entry.job.instruction)
      }
      expect(container.firstElementChild?.className ?? "").toContain("overflow-y-auto")
    } finally {
      await cleanup()
    }
  })
})

describe("CronJobsPage empty state", () => {
  test("shows a complete command to type, not only the grammar", async () => {
    const { container, cleanup } = await mountPage([])
    try {
      expect(container.querySelector("[data-cron-example]")?.textContent).toBe(CRON_EXAMPLE_COMMAND)
      expect(container.textContent).not.toContain("<instruction>")
    } finally {
      await cleanup()
    }
  })
})

describe("CronJobsPage heading", () => {
  test("a paused job is counted as paused, not as armed", async () => {
    const paused = row(2)
    const { container, cleanup } = await mountPage([row(1), { ...paused, job: { ...paused.job, paused: true, nextFireAt: null } }])
    try {
      expect(container.querySelector("h1")?.parentElement?.textContent).toBe("Cron jobs1 armed · 1 paused")
    } finally {
      await cleanup()
    }
  })
})

describe("CronJobsPage row controls", () => {
  async function clickLabelled(container: HTMLElement, label: string): Promise<void> {
    const button = container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)
    if (!button) throw new Error(`no button labelled "${label}"`)
    await act(async () => {
      button.click()
    })
  }

  test("pause targets the job's own chat", async () => {
    const { container, cleanup } = await mountPage([row(1), row(2)])
    try {
      await clickLabelled(container, "Pause cron job cron-2")
      expect(sentCommands).toEqual([{ type: "cron.pause", chatId: "chat-2", jobId: "cron-2" }])
    } finally {
      await cleanup()
    }
  })

  test("removing a job takes two presses: the first only asks, the second removes it from its own chat", async () => {
    const { container, cleanup } = await mountPage([row(1), row(2)])
    try {
      await clickLabelled(container, "Remove cron job cron-2")
      expect(sentCommands).toEqual([])
      await clickLabelled(container, "Confirm: remove cron job cron-2")
      expect(sentCommands).toEqual([{ type: "cron.remove", chatId: "chat-2", jobId: "cron-2" }])
    } finally {
      await cleanup()
    }
  })

  test("moving away after the first press keeps the job and asks again next time", async () => {
    const { container, cleanup } = await mountPage([row(1)])
    try {
      await clickLabelled(container, "Remove cron job cron-1")
      const asking = container.querySelector<HTMLButtonElement>('button[aria-label="Confirm: remove cron job cron-1"]')
      if (!asking) throw new Error("the first press did not ask")
      await act(async () => {
        asking.focus()
        asking.blur()
      })
      await clickLabelled(container, "Remove cron job cron-1")
      expect(sentCommands).toEqual([])
    } finally {
      await cleanup()
    }
  })

  test("editing a job sends one cron.update carrying only what changed", async () => {
    const { container, cleanup } = await mountPage([row(1)])
    try {
      await clickLabelled(container, "Edit cron job cron-1")
      const schedule = document.querySelector<HTMLInputElement>("#cron-edit-schedule")
      if (!schedule) throw new Error("dialog did not open")
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(schedule, "@daily")
        schedule.dispatchEvent(new Event("input", { bubbles: true }))
      })
      const save = [...document.querySelectorAll("button")].find((node) => node.textContent === "Save")
      if (!save) throw new Error("no Save button")
      await act(async () => {
        save.click()
      })
      expect(sentCommands).toHaveLength(1)
      expect(sentCommands[0]).toMatchObject({
        type: "cron.update",
        chatId: "chat-1",
        jobId: "cron-1",
        patch: { scheduleText: "@daily" },
      })
    } finally {
      await cleanup()
    }
  })
})
