import { describe, expect, test } from "vite-plus/test"
import { makeFakeStoragePort } from "../adapters/testing/makeFakePorts"
import type { StoragePort } from "../ports/storagePort"
import { createSessionScopeStore } from "./sessionScopeStore"

const OWNER = "project-alpha"

function rejectingWrites(base: StoragePort): StoragePort {
  return { ...base, setItem: () => { throw new DOMException("full", "QuotaExceededError") } }
}

describe("session start drafts across reloads", () => {
  test("a draft already sent and not edited since is not restored after a reload, so it cannot be sent twice", () => {
    const storage = makeFakeStoragePort()
    const tab = createSessionScopeStore(storage)
    tab.getState().editDraft(OWNER, "ship it")
    tab.getState().markSent(OWNER, tab.getState().drafts[OWNER].revision)
    expect(createSessionScopeStore(storage).getState().drafts[OWNER]).toBeUndefined()
  })

  test("a draft whose start failed is restored after a reload without the old error", () => {
    const storage = makeFakeStoragePort()
    const tab = createSessionScopeStore(storage)
    tab.getState().editDraft(OWNER, "ship it")
    const revision = tab.getState().drafts[OWNER].revision
    tab.getState().markSent(OWNER, revision)
    tab.getState().settleStart(OWNER, revision, { kind: "failed", message: "boom" })
    expect(createSessionScopeStore(storage).getState().drafts[OWNER]).toMatchObject({ text: "ship it", error: null })
  })

  test("text edited while an earlier revision was starting survives the late settle and a reload", () => {
    const storage = makeFakeStoragePort()
    const tab = createSessionScopeStore(storage)
    tab.getState().editDraft(OWNER, "first")
    const sent = tab.getState().drafts[OWNER].revision
    tab.getState().markSent(OWNER, sent)
    tab.getState().editDraft(OWNER, "second thought")
    tab.getState().settleStart(OWNER, sent, { kind: "started", chatId: "chat-1" })
    expect(tab.getState().drafts[OWNER]).toMatchObject({ text: "second thought", startedChatId: "chat-1" })
    expect(createSessionScopeStore(storage).getState().drafts[OWNER]).toMatchObject({ text: "second thought", startedChatId: null })
  })

  test("a storage that rejects writes keeps the draft in memory and leaves what it already stored untouched", () => {
    const base = makeFakeStoragePort()
    const earlier = createSessionScopeStore(base)
    earlier.getState().editDraft(OWNER, "kept from before")
    const stored = base.getItem("session-scopes")
    const tab = createSessionScopeStore(rejectingWrites(base))
    expect(tab.getState().drafts[OWNER]?.text).toBe("kept from before")
    tab.getState().editDraft(OWNER, "typed while storage is full")
    tab.getState().setFilter("home", "idle")
    expect(tab.getState().drafts[OWNER]?.text).toBe("typed while storage is full")
    expect(base.getItem("session-scopes")).toBe(stored)
  })

  test("an unreadable storage starts empty and still records drafts in memory", () => {
    const unreadable: StoragePort = { ...makeFakeStoragePort(), getItem: () => { throw new DOMException("denied", "SecurityError") } }
    const tab = createSessionScopeStore(unreadable)
    expect(tab.getState().drafts).toEqual({})
    tab.getState().editDraft(OWNER, "still typing")
    expect(tab.getState().drafts[OWNER]?.text).toBe("still typing")
  })
})
