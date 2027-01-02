import { describe, expect, test } from "vite-plus/test"
import { act } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import type { CronJobSnapshot, CronRunSnapshot } from "#shared/cron/types.ts"
import { CronJobsSection } from "#client/app/CronJobsSection.tsx"
import { renderClientMarkup } from "#client/lib/testing/renderClientMarkup.tsx"
import { useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import { defaultAppSettingsSnapshot } from "#server/app-settings.ts"
import { CLOUD_ENVIRONMENT_ID, defaultRunEnvironment } from "#shared/run-environments/settings.ts"

function job(overrides: Partial<CronJobSnapshot> = {}): CronJobSnapshot {
  return {
    jobId: "cron-abc",
    instruction: "check ci",
    mode: "inline",
    scheduleText: "every 5m",
    schedule: { type: "interval", ms: 300_000 },
    paused: false,
    armedAt: 1_000,
    nextFireAt: 301_000,
    lastRun: null,
    recentRuns: [],
    ...overrides,
  }
}

function withRun(run: CronRunSnapshot, overrides: Partial<CronJobSnapshot> = {}): CronJobSnapshot {
  return job({ lastRun: run, recentRuns: [run], ...overrides })
}

function render(jobs: readonly CronJobSnapshot[]): string {
  return renderToStaticMarkup(<CronJobsSection jobs={jobs} chatId="chat-1" />)
}

describe("CronJobsSection — schedule vs. run status display model", () => {
  test("active job with lastRun running shows Running badge", () => {
    const html = render([withRun({ runId: "r1", firedAt: 2_000, status: "running" })])
    expect(html).toContain("Running")
    expect(html).not.toContain("Paused")
  })

  test("paused job shows Paused as primary indicator before any run status", () => {
    const html = render([withRun({ runId: "r1", firedAt: 2_000, status: "running" }, { paused: true })])
    expect(html).toContain("Paused")
    const pausedIdx = html.indexOf("Paused")
    const runningIdx = html.indexOf("Running")
    expect(pausedIdx).toBeGreaterThanOrEqual(0)
    expect(runningIdx).toBeGreaterThan(pausedIdx)
  })

  test("paused job does not say 'running for'", () => {
    expect(render([job({ paused: true })])).not.toContain("running for")
  })

  test("active job with no lastRun does not say 'running for'", () => {
    expect(render([job({ paused: false, lastRun: null })])).not.toContain("running for")
  })

  test("active job with lastRun skipped does not say 'running for'", () => {
    const html = render([withRun({ runId: "r1", firedAt: 2_000, status: "skipped" })])
    expect(html).not.toContain("running for")
  })

  test("active job with lastRun completed does not say 'running for'", () => {
    const html = render([withRun({ runId: "r1", firedAt: 2_000, status: "completed" })])
    expect(html).not.toContain("running for")
  })

  test("active job with lastRun running shows 'running for' derived from firedAt not armedAt", () => {
    const now = Date.now()
    const html = render([
      withRun({ runId: "r1", firedAt: now - 65_000, status: "running" }, { paused: false, armedAt: now - 7_200_000 }),
    ])
    expect(html).toMatch(/running for 1:0\d/)
  })

  test("paused job with running lastRun labels the run status separately", () => {
    const html = render([withRun({ runId: "r1", firedAt: 2_000, status: "running" }, { paused: true })])
    expect(html).toContain("Last run:")
    expect(html).toContain("Running")
  })

  test("resumed (active) job with completed lastRun shows Completed badge, no Paused", () => {
    const html = render([withRun({ runId: "r1", firedAt: 2_000, status: "completed" })])
    expect(html).toContain("Completed")
    expect(html).not.toContain("Paused")
  })
})

describe("CronJobsSection — edit affordance", () => {
  test("every row offers an edit control", () => {
    expect(render([job()])).toContain('aria-label="Edit cron job cron-abc"')
  })

  test("the edit dialog opens while a run is in flight", async () => {
    const running = withRun({ runId: "r1", firedAt: 2_000, status: "running" })
    const { container, cleanup } = await renderClientMarkup(<CronJobsSection jobs={[running]} chatId="chat-1" />)
    try {
      expect(document.querySelector("[role='dialog']")).toBeNull()
      await act(async () => {
        container.querySelector<HTMLButtonElement>("[aria-label='Edit cron job cron-abc']")?.click()
      })
      expect(document.querySelector("[role='dialog']")).not.toBeNull()
    } finally {
      await cleanup()
    }
  })
})

describe("CronJobsSection — where a job runs", () => {
  test("a job names its model the way the composer does, not by its raw id", () => {
    const html = render([job({ provider: "claude", model: "claude-opus-4-7" })])
    expect(html).toContain("Opus 4.7")
    expect(html).not.toContain("claude-opus-4-7")
  })

  test("a job names its run environment once there is more than one to run in", async () => {
    useAppSettingsStore.getState().setFromServer({
      ...defaultAppSettingsSnapshot(),
      runEnvironments: [defaultRunEnvironment("local"), defaultRunEnvironment("cloud")],
    })
    const jobs = [job({ jobId: "cron-cloud", environmentId: CLOUD_ENVIRONMENT_ID }), job({ jobId: "cron-default" })]
    const { container, cleanup } = await renderClientMarkup(<CronJobsSection jobs={jobs} chatId="chat-1" />)
    try {
      expect(container.textContent).toMatch(/cron-cloud.*Claude cloud.*cron-default.*This machine/)
    } finally {
      await cleanup()
      useAppSettingsStore.setState(useAppSettingsStore.getInitialState())
    }
  })

  test("a single environment is not worth naming", () => {
    expect(render([job()])).not.toContain("This machine")
  })
})
