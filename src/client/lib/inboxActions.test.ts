import { describe, expect, test } from "vite-plus/test"
import { makeFakeCommandPort } from "#client/adapters/testing/makeFakePorts.ts"
import type { CommandPort } from "#client/ports/commandPort.ts"
import { isPendingAction } from "#client/stores/pendingActionsStore.ts"
import { archiveActionKey, archiveInboxThreads, snoozeInboxThreads } from "#client/lib/inboxActions.ts"
import type { NoticeToastPort, NoticeToastRequest } from "#client/stores/noticeToastStore.ts"
import { waitFor } from "#client/lib/testing/waitFor.ts"

function recordingCommandPort() {
  const port = makeFakeCommandPort(() => ({ ok: true }))
  return { port, sent: port.calls }
}

function recordingToasts() {
  const shown: NoticeToastRequest[] = []
  const toast: NoticeToastPort = { show: (request) => shown.push(request) }
  return { toast, shown }
}

describe("archiveInboxThreads", () => {
  test("archives the selected threads in one command, then offers Undo that unarchives each of them", async () => {
    const { port, sent } = recordingCommandPort()
    const { toast, shown } = recordingToasts()
    let archived = 0

    archiveInboxThreads(port, ["a", "b"], () => { archived += 1 }, toast)
    await waitFor(() => shown.length === 1, 2000, "the Archived toast")

    expect(sent).toEqual([{ type: "inbox.archive", threadIds: ["a", "b"] }])
    expect(archived).toBe(1)
    expect(shown[0]).toMatchObject({ title: "Archived 2 threads", action: { label: "Undo" } })

    shown[0]?.action?.run()
    await waitFor(() => sent.length === 3, 2000, "the unarchive commands")
    expect(sent.slice(1)).toEqual([
      { type: "inbox.unarchive", threadId: "a" },
      { type: "inbox.unarchive", threadId: "b" },
    ])
  })

  test("a single thread says Archived and a failed archive offers no Undo", async () => {
    const { toast, shown } = recordingToasts()
    const { port } = recordingCommandPort()
    archiveInboxThreads(port, ["a"], () => {}, toast)
    await waitFor(() => shown.length === 1, 2000, "the Archived toast")
    expect(shown[0]?.title).toBe("Archived")

    const failing: CommandPort = { command: async () => { throw new Error("offline") } }
    const failedToasts = recordingToasts()
    archiveInboxThreads(failing, ["b"], () => {}, failedToasts.toast)
    await waitFor(() => !isPendingAction(archiveActionKey(["b"])), 2000, "the failed archive to settle")
    expect(failedToasts.shown).toEqual([])
  })
})

describe("snoozeInboxThreads", () => {
  test("snoozes the threads until the chosen time, then offers Undo that unsnoozes each of them", async () => {
    const { port, sent } = recordingCommandPort()
    const { toast, shown } = recordingToasts()
    let snoozed = 0
    const until = new Date(2026, 10, 8, 9, 0).getTime()

    snoozeInboxThreads(port, ["a", "b"], until, () => { snoozed += 1 }, toast, new Date(2026, 10, 7, 10, 0).getTime())
    await waitFor(() => shown.length === 1, 2000, "the Snoozed toast")

    expect(sent).toEqual([{ type: "inbox.snooze", threadIds: ["a", "b"], until }])
    expect(snoozed).toBe(1)
    expect(shown[0]).toMatchObject({ action: { label: "Undo" } })
    expect(shown[0]?.title).toContain("Snoozed 2 threads until tomorrow")

    shown[0]?.action?.run()
    await waitFor(() => sent.length === 3, 2000, "the unsnooze commands")
    expect(sent.slice(1)).toEqual([
      { type: "inbox.unsnooze", threadId: "a" },
      { type: "inbox.unsnooze", threadId: "b" },
    ])
  })
})
