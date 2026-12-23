import { describe, expect, test } from "vite-plus/test"
import { CHAT_SNAPSHOT_VERSION } from "#shared/session-share/types.ts"

describe("session-share types", () => {
  test("CHAT_SNAPSHOT_VERSION is 2", () => {
    expect(CHAT_SNAPSHOT_VERSION).toBe(2)
  })
})
