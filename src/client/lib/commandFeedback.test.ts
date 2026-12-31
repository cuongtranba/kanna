import { describe, expect, test } from "vite-plus/test"
import { COMMAND_FAILURE_TITLE, reportCommandFailure, surfaceCommandError, surfaceErrorIn, withCommandFeedback } from "#client/lib/commandFeedback.ts"
import type { NoticePort, NoticeRequest } from "#client/lib/notice.tsx"

function recordingNotices() {
  const shown: NoticeRequest[] = []
  const notices: NoticePort = { show: (request) => shown.push(request) }
  return { notices, shown }
}

describe("command feedback", () => {
  test("both primitives pass the value through on success and raise no notice", async () => {
    const { notices, shown } = recordingNotices()
    expect(await withCommandFeedback(async () => 1, notices)).toBe(1)
    expect(await surfaceCommandError(async () => 2, notices)).toBe(2)
    expect(shown).toEqual([])
  })

  test("withCommandFeedback raises an error notice and rethrows, surfaceCommandError raises one and resolves undefined", async () => {
    const { notices, shown } = recordingNotices()
    await expect(withCommandFeedback(async () => { throw new Error("boom") }, notices)).rejects.toThrow("boom")
    expect(await surfaceCommandError(async () => { throw new Error("bang") }, notices)).toBeUndefined()
    expect(shown).toEqual([
      { tone: "error", title: COMMAND_FAILURE_TITLE, description: "boom" },
      { tone: "error", title: COMMAND_FAILURE_TITLE, description: "bang" },
    ])
  })

  test("reportCommandFailure raises the failure as an error notice", () => {
    const { notices, shown } = recordingNotices()
    reportCommandFailure(new Error("socket closed"), notices)
    expect(shown).toEqual([{ tone: "error", title: COMMAND_FAILURE_TITLE, description: "socket closed" }])
  })

  test("surfaceErrorIn clears the local error first and reports a failure into it", async () => {
    const seen: (string | null)[] = []
    await surfaceErrorIn((message) => seen.push(message), async () => { throw new Error("nope") })
    expect(seen).toEqual([null, "nope"])
  })
})
