import { describe, expect, test } from "vite-plus/test"
import { makeFakeStoragePort } from "../adapters/testing/makeFakePorts"
import type { StoragePort } from "../ports/storagePort"
import { createSessionScopeStore } from "./sessionScopeStore"

const OWNER = "project-alpha"
const NEWEST_CHAT_AT = 1_700_000_000_000

function rejectingWrites(base: StoragePort): StoragePort {
  return { ...base, setItem: () => { throw new DOMException("full", "QuotaExceededError") } }
}

describe("session start drafts across reloads", () => {
  test("a draft sent but not yet confirmed comes back after a reload as unconfirmed, so it is neither lost nor offered as unsent", () => {
    const storage = makeFakeStoragePort()
    const tab = createSessionScopeStore(storage)
    tab.getState().editDraft(OWNER, "ship it")
    const revision = tab.getState().drafts[OWNER].revision
    tab.getState().markSent(OWNER, revision, NEWEST_CHAT_AT)
    expect(createSessionScopeStore(storage).getState().drafts[OWNER]).toMatchObject({ text: "ship it", pending: null, unconfirmed: { revision, newestChatAt: NEWEST_CHAT_AT } })
  })

  test("a start Kanna confirmed is not restored after a reload, so it cannot be sent twice", () => {
    const storage = makeFakeStoragePort()
    const tab = createSessionScopeStore(storage)
    tab.getState().editDraft(OWNER, "ship it")
    const revision = tab.getState().drafts[OWNER].revision
    tab.getState().markSent(OWNER, revision, NEWEST_CHAT_AT)
    tab.getState().settleStart(OWNER, revision, { kind: "opened" })
    expect(createSessionScopeStore(storage).getState().drafts[OWNER]).toBeUndefined()
  })

  test("a late answer for an older revision leaves the newer pending start unconfirmed after a reload", () => {
    const storage = makeFakeStoragePort()
    const tab = createSessionScopeStore(storage)
    tab.getState().editDraft(OWNER, "first")
    const first = tab.getState().drafts[OWNER].revision
    tab.getState().markSent(OWNER, first, NEWEST_CHAT_AT)
    tab.getState().editDraft(OWNER, "second")
    const second = tab.getState().drafts[OWNER].revision
    tab.getState().markSent(OWNER, second, NEWEST_CHAT_AT + 1)
    tab.getState().settleStart(OWNER, first, { kind: "failed", message: "boom" })
    expect(createSessionScopeStore(storage).getState().drafts[OWNER]).toMatchObject({ text: "second", unconfirmed: { revision: second, newestChatAt: NEWEST_CHAT_AT + 1 } })
  })

  test("a draft whose start failed is restored after a reload without the old error", () => {
    const storage = makeFakeStoragePort()
    const tab = createSessionScopeStore(storage)
    tab.getState().editDraft(OWNER, "ship it")
    const revision = tab.getState().drafts[OWNER].revision
    tab.getState().markSent(OWNER, revision, NEWEST_CHAT_AT)
    tab.getState().settleStart(OWNER, revision, { kind: "failed", message: "boom" })
    expect(createSessionScopeStore(storage).getState().drafts[OWNER]).toMatchObject({ text: "ship it", error: null, unconfirmed: null })
  })

  test("text edited while an earlier revision was starting survives the late settle and a reload", () => {
    const storage = makeFakeStoragePort()
    const tab = createSessionScopeStore(storage)
    tab.getState().editDraft(OWNER, "first")
    const sent = tab.getState().drafts[OWNER].revision
    tab.getState().markSent(OWNER, sent, NEWEST_CHAT_AT)
    tab.getState().editDraft(OWNER, "second thought")
    tab.getState().settleStart(OWNER, sent, { kind: "started", chatId: "chat-1" })
    expect(tab.getState().drafts[OWNER]).toMatchObject({ text: "second thought", startedChatId: "chat-1" })
    expect(createSessionScopeStore(storage).getState().drafts[OWNER]).toMatchObject({ text: "second thought", startedChatId: null, unconfirmed: null })
  })

  test("a storage that rejects writes keeps the draft in memory, leaves what it already stored untouched and reports the draft unsaved", () => {
    const base = makeFakeStoragePort()
    const earlier = createSessionScopeStore(base)
    earlier.getState().editDraft(OWNER, "kept from before")
    const stored = base.getItem("session-scopes")
    const tab = createSessionScopeStore(rejectingWrites(base))
    expect(tab.getState().drafts[OWNER]?.text).toBe("kept from before")
    tab.getState().editDraft(OWNER, "typed while storage is full")
    tab.getState().setFilter("home", "idle")
    expect(tab.getState().drafts[OWNER]?.text).toBe("typed while storage is full")
    expect(tab.getState().draftsUnsaved).toBe(true)
    expect(base.getItem("session-scopes")).toBe(stored)
  })

  test("the unsaved report clears once the storage accepts writes again", () => {
    const base = makeFakeStoragePort()
    let full = true
    const tab = createSessionScopeStore({ ...base, setItem: (key, value) => { if (full) throw new DOMException("full", "QuotaExceededError"); base.setItem(key, value) } })
    tab.getState().editDraft(OWNER, "typed while full")
    expect(tab.getState().draftsUnsaved).toBe(true)
    full = false
    tab.getState().editDraft(OWNER, "typed after space freed")
    expect(tab.getState().draftsUnsaved).toBe(false)
    expect(createSessionScopeStore(base).getState().drafts[OWNER]?.text).toBe("typed after space freed")
  })

  test("an unreadable storage starts empty and still records drafts in memory", () => {
    const unreadable: StoragePort = { ...makeFakeStoragePort(), getItem: () => { throw new DOMException("denied", "SecurityError") } }
    const tab = createSessionScopeStore(unreadable)
    expect(tab.getState().drafts).toEqual({})
    tab.getState().editDraft(OWNER, "still typing")
    expect(tab.getState().drafts[OWNER]?.text).toBe("still typing")
  })
})
