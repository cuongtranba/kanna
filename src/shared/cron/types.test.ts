import { describe, expect, test } from "vite-plus/test"
import { cronJobAsRunIn, type CronJobSnapshot } from "#shared/cron/types.ts"

const JOB: CronJobSnapshot = {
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
}

describe("cronJobAsRunIn", () => {
  test("a job with no provider or environment of its own runs on its chat's", () => {
    expect(cronJobAsRunIn(JOB, { provider: "codex", environmentId: "claude-cloud" })).toMatchObject({
      provider: "codex",
      environmentId: "claude-cloud",
    })
  })

  test("a job's own provider and environment win over its chat's", () => {
    const job: CronJobSnapshot = { ...JOB, provider: "claude", environmentId: "local" }
    expect(cronJobAsRunIn(job, { provider: "codex", environmentId: "claude-cloud" })).toMatchObject({
      provider: "claude",
      environmentId: "local",
    })
  })

  test("a chat that never chose an environment leaves the job without one, so the default applies", () => {
    expect(cronJobAsRunIn(JOB, { provider: null })).not.toHaveProperty("environmentId")
  })
})
