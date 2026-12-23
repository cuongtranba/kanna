import { describe, expect, test } from "vite-plus/test"
import { useFollowedSessionsStore, selectIsFollowing } from "#client/stores/followedSessionsStore.ts"

describe("followedSessionsStore", () => {
  test("setFollowed stores ids; selectIsFollowing reflects membership", () => {
    useFollowedSessionsStore.getState().setFollowed(["chat-1", "chat-2"])
    expect(selectIsFollowing("chat-1")(useFollowedSessionsStore.getState())).toBe(true)
    expect(selectIsFollowing("chat-3")(useFollowedSessionsStore.getState())).toBe(false)
  })
  test("selectIsFollowing returns false for null/undefined chatId", () => {
    useFollowedSessionsStore.getState().setFollowed(["chat-1"])
    expect(selectIsFollowing(null)(useFollowedSessionsStore.getState())).toBe(false)
    expect(selectIsFollowing(undefined)(useFollowedSessionsStore.getState())).toBe(false)
  })
})
