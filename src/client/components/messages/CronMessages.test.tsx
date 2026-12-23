import { describe, expect, test } from "vite-plus/test"
import { renderToStaticMarkup } from "react-dom/server"
import { MemoryRouter } from "react-router-dom"
import type { CronJobSnapshot } from "#shared/cron/types.ts"
import { CronArmedMessage } from "#client/components/messages/CronArmedMessage.tsx"
import { CronCommandErrorMessage } from "#client/components/messages/CronCommandErrorMessage.tsx"
import { CronJobChangeMessage } from "#client/components/messages/CronJobChangeMessage.tsx"
import { CronListMessage } from "#client/components/messages/CronListMessage.tsx"
import { CronRunMessage } from "#client/components/messages/CronRunMessage.tsx"
import { CronRunSkippedMessage } from "#client/components/messages/CronRunSkippedMessage.tsx"

const base = { id: "m-1", timestamp: "2026-08-16T00:00:00Z" }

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

describe("CronArmedMessage", () => {
  test("shows instruction, id, humanized schedule, and the inline monitoring note", () => {
    const html = renderToStaticMarkup(
      <CronArmedMessage
        message={{
          ...base,
          kind: "cron_armed",
          jobId: "cron-abc",
          instruction: "check ci",
          mode: "inline",
          scheduleText: "every 5m",
          scheduleHuman: "every 5 minutes",
          nextFireAt: Date.now() + 300_000,
        }}
      />,
    )
    expect(html).toContain("Cron job armed")
    expect(html).toContain("cron-abc")
    expect(html).toContain("check ci")
    expect(html).toContain("every 5 minutes")
    expect(html).toContain("monitoring view")
  })

  test("shows model when present", () => {
    const html = renderToStaticMarkup(
      <CronArmedMessage
        message={{
          ...base,
          kind: "cron_armed",
          jobId: "cron-abc",
          instruction: "check ci",
          mode: "inline",
          scheduleText: "@daily",
          scheduleHuman: "every day at midnight",
          nextFireAt: 1_000_000,
          model: "claude-sonnet-5",
        }}
      />,
    )
    expect(html).toContain("claude-sonnet-5")
  })

  test("shows all 3 upcoming fires when upcomingFires is present", () => {
    const fire1 = 1_700_000_000_000
    const fire2 = 1_700_086_400_000
    const fire3 = 1_700_172_800_000
    const html = renderToStaticMarkup(
      <CronArmedMessage
        message={{
          ...base,
          kind: "cron_armed",
          jobId: "cron-abc",
          instruction: "check ci",
          mode: "inline",
          scheduleText: "@daily",
          scheduleHuman: "every day at midnight",
          nextFireAt: fire1,
          upcomingFires: [fire1, fire2, fire3],
        }}
      />,
    )
    expect(html).toContain(new Date(fire2).toLocaleString())
    expect(html).toContain(new Date(fire3).toLocaleString())
  })

  test("falls back to nextFireAt when upcomingFires is absent", () => {
    const fire1 = 1_700_000_000_000
    const html = renderToStaticMarkup(
      <CronArmedMessage
        message={{
          ...base,
          kind: "cron_armed",
          jobId: "cron-abc",
          instruction: "check ci",
          mode: "inline",
          scheduleText: "@daily",
          scheduleHuman: "every day at midnight",
          nextFireAt: fire1,
        }}
      />,
    )
    expect(html).toContain(new Date(fire1).toLocaleString())
  })

  test("shows cwd for spawn mode", () => {
    const html = renderToStaticMarkup(
      <CronArmedMessage
        message={{
          ...base,
          kind: "cron_armed",
          jobId: "cron-abc",
          instruction: "check ci",
          mode: "spawn",
          scheduleText: "@daily",
          scheduleHuman: "every day at midnight",
          nextFireAt: 1_000_000,
          cwd: "/Users/dev/project",
        }}
      />,
    )
    expect(html).toContain("/Users/dev/project")
  })

  test("renders Disarm button when onRemove is provided", () => {
    const html = renderToStaticMarkup(
      <CronArmedMessage
        message={{
          ...base,
          kind: "cron_armed",
          jobId: "cron-abc",
          instruction: "check ci",
          mode: "inline",
          scheduleText: "@daily",
          scheduleHuman: "every day at midnight",
          nextFireAt: null,
        }}
        onRemove={() => {}}
      />,
    )
    expect(html).toContain("Disarm")
  })

  test("renders Edit (copy) button", () => {
    const html = renderToStaticMarkup(
      <CronArmedMessage
        message={{
          ...base,
          kind: "cron_armed",
          jobId: "cron-abc",
          instruction: "check ci",
          mode: "inline",
          scheduleText: "@daily",
          scheduleHuman: "every day at midnight",
          nextFireAt: null,
        }}
      />,
    )
    expect(html).toContain("Edit")
  })
})

describe("CronCommandErrorMessage", () => {
  test("shows the error and the ready-to-send suggestion", () => {
    const html = renderToStaticMarkup(
      <CronCommandErrorMessage
        message={{
          ...base,
          kind: "cron_command_error",
          message: 'unknown mode "spwan"',
          suggestion: "/cron check ci spawn @daily",
        }}
      />,
    )
    expect(html).toContain("Invalid /cron command")
    expect(html).toContain("spwan")
    expect(html).toContain("/cron check ci spawn @daily")
    expect(html).toContain("Copy fix")
  })

  test("no suggestion renders no copy affordance", () => {
    const html = renderToStaticMarkup(
      <CronCommandErrorMessage
        message={{ ...base, kind: "cron_command_error", message: "missing instruction" }}
      />,
    )
    expect(html).not.toContain("Copy fix")
  })

  test("shows the line that failed", () => {
    const html = renderToStaticMarkup(
      <CronCommandErrorMessage
        message={{
          ...base,
          kind: "cron_command_error",
          message: "cron schedule has 3 fields, expected 5",
          input: "/cron check CI inline 9am every day",
        }}
      />,
    )
    expect(html).toContain("/cron check CI inline 9am every day")
  })

  test("renders without an input, for errors with no single offending line", () => {
    const html = renderToStaticMarkup(
      <CronCommandErrorMessage
        message={{ ...base, kind: "cron_command_error", message: "missing instruction" }}
      />,
    )
    expect(html).toContain("missing instruction")
  })
})

describe("CronRunMessage", () => {
  test("joins live status by runId and links the spawned chat", () => {
    const jobs = [
      job({
        mode: "spawn",
        recentRuns: [{ runId: "run-1", firedAt: 2_000, status: "completed", spawnedChatId: "chat-9" }],
        lastRun: { runId: "run-1", firedAt: 2_000, status: "completed", spawnedChatId: "chat-9" },
      }),
    ]
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <CronRunMessage
          message={{
            ...base,
            kind: "cron_run",
            jobId: "cron-abc",
            runId: "run-1",
            instruction: "nightly report",
            spawnedChatId: "chat-9",
            firedAt: 2_000,
          }}
          cronJobs={jobs}
        />
      </MemoryRouter>,
    )
    expect(html).toContain("Completed")
    expect(html).toContain("/chat/chat-9")
    expect(html).toContain("nightly report")
  })
})

describe("CronRunSkippedMessage", () => {
  test("describes each skip reason", () => {
    const busy = renderToStaticMarkup(
      <CronRunSkippedMessage message={{ ...base, kind: "cron_run_skipped", jobId: "cron-abc", reason: "chat_busy" }} />,
    )
    expect(busy).toContain("chat was busy")

    const offline = renderToStaticMarkup(
      <CronRunSkippedMessage
        message={{ ...base, kind: "cron_run_skipped", jobId: "cron-abc", reason: "server_offline", missedCount: 4 }}
      />,
    )
    expect(offline).toContain("4×")
    expect(offline).toContain("missed while the server was offline")
  })

  test("one card stands for a whole coalesced burst", () => {
    const burst = renderToStaticMarkup(
      <CronRunSkippedMessage
        message={{ ...base, kind: "cron_run_skipped", jobId: "cron-abc", reason: "chat_busy", missedCount: 9 }}
      />,
    )
    expect(burst).toContain("Cron runs skipped 9×")
    expect(burst).toContain("chat was busy")
  })
})

describe("CronListMessage", () => {
  test("renders the live job list and the help block when asked", () => {
    const html = renderToStaticMarkup(
      <CronListMessage message={{ ...base, kind: "cron_list", help: true }} cronJobs={[job()]} />,
    )
    expect(html).toContain("cron-abc")
    expect(html).toContain("every 5 minutes")
    expect(html).toContain("/cron list")
  })

  test("empty list says so", () => {
    const html = renderToStaticMarkup(<CronListMessage message={{ ...base, kind: "cron_list" }} cronJobs={[]} />)
    expect(html).toContain("No cron jobs armed")
  })
})

describe("CronJobChangeMessage", () => {
  test("renders the change verb", () => {
    const html = renderToStaticMarkup(
      <CronJobChangeMessage message={{ ...base, kind: "cron_job_change", jobId: "cron-abc", change: "paused" }} />,
    )
    expect(html).toContain("cron-abc")
    expect(html).toContain("paused")
  })
})
