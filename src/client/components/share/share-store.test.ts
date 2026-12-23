import { describe, expect, test, beforeEach } from "vite-plus/test"
import { useShareStore } from "#client/components/share/share-store.ts"

describe("share-store", () => {
  beforeEach(() => {
    useShareStore.setState({ sharesByChat: {} })
  })

  test("a chat whose links were never loaded reads as unknown, and one loaded with no links reads as empty", () => {
    expect(useShareStore.getState().listForChat("c1")).toBeNull()
    useShareStore.getState().setShares("c1", [])
    expect(useShareStore.getState().listForChat("c1")).toEqual([])
  })

  test("setShares replaces the list for a chat", () => {
    const older = { tokenId: "t1", chatId: "c1", url: "u1", expiresAt: 1, createdAt: 0, revoked: false }
    const newer = { tokenId: "t2", chatId: "c1", url: "u2", expiresAt: 1, createdAt: 0, revoked: false }
    useShareStore.getState().setShares("c1", [older])
    useShareStore.getState().setShares("c1", [newer])
    expect(useShareStore.getState().listForChat("c1")).toEqual([newer])
  })

  test("addShare appends", () => {
    useShareStore.getState().setShares("c1", [])
    useShareStore.getState().addShare("c1", { tokenId: "t1", chatId: "c1", url: "u", expiresAt: 1, createdAt: 0, revoked: false })
    useShareStore.getState().addShare("c1", { tokenId: "t2", chatId: "c1", url: "u", expiresAt: 1, createdAt: 0, revoked: false })
    expect(useShareStore.getState().listForChat("c1")?.map((s) => s.tokenId)).toEqual(["t1", "t2"])
  })

  test("removeShare drops by tokenId", () => {
    useShareStore.getState().setShares("c1", [
      { tokenId: "t1", chatId: "c1", url: "u", expiresAt: 1, createdAt: 0, revoked: false },
      { tokenId: "t2", chatId: "c1", url: "u", expiresAt: 1, createdAt: 0, revoked: false },
    ])
    useShareStore.getState().removeShare("c1", "t1")
    expect(useShareStore.getState().listForChat("c1")?.map((s) => s.tokenId)).toEqual(["t2"])
  })
})
