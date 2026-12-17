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
  function sendDraft(tab: ReturnType<typeof createSessionScopeStore>, owner: string, sendId: string, newestChatAt: number | null = NEWEST_CHAT_AT) {
    return tab.getState().markSent(owner, { sendId, revision: tab.getState().drafts[owner].revision, newestChatAt })
  }

  test("a draft sent but not yet confirmed comes back after a reload as unconfirmed with its own text, so it is neither lost nor offered as unsent", () => {
    const storage = makeFakeStoragePort()
    const tab = createSessionScopeStore(storage)
    tab.getState().editDraft(OWNER, "ship it")
    expect(sendDraft(tab, OWNER, "send-1")).toBe(true)
    expect(createSessionScopeStore(storage).getState().drafts[OWNER]).toMatchObject({ text: "ship it", pending: null, unconfirmed: { sendId: "send-1", text: "ship it", newestChatAt: NEWEST_CHAT_AT } })
  })

  test("a start Kanna confirmed is not restored after a reload, so it cannot be sent twice", () => {
    const storage = makeFakeStoragePort()
    const tab = createSessionScopeStore(storage)
    tab.getState().editDraft(OWNER, "ship it")
    sendDraft(tab, OWNER, "send-1")
    tab.getState().settleStart(OWNER, "send-1", { kind: "opened" })
    expect(createSessionScopeStore(storage).getState().drafts[OWNER]).toBeUndefined()
  })

  test("a second send while the first is unanswered is refused, so one draft never starts two sessions", () => {
    const tab = createSessionScopeStore(makeFakeStoragePort())
    tab.getState().editDraft(OWNER, "first")
    sendDraft(tab, OWNER, "send-1")
    tab.getState().editDraft(OWNER, "second")
    expect(sendDraft(tab, OWNER, "send-2")).toBe(false)
    expect(tab.getState().drafts[OWNER].pending).toMatchObject({ sendId: "send-1", text: "first" })
  })

  test("an answer for another send is ignored and leaves the unanswered send pending", () => {
    const tab = createSessionScopeStore(makeFakeStoragePort())
    tab.getState().editDraft(OWNER, "first")
    sendDraft(tab, OWNER, "send-1")
    tab.getState().settleStart(OWNER, "send-0", { kind: "opened" })
    expect(tab.getState().drafts[OWNER]).toMatchObject({ text: "first", pending: { sendId: "send-1" } })
  })

  test("a draft whose start failed is restored after a reload without the old error", () => {
    const storage = makeFakeStoragePort()
    const tab = createSessionScopeStore(storage)
    tab.getState().editDraft(OWNER, "ship it")
    sendDraft(tab, OWNER, "send-1")
    tab.getState().settleStart(OWNER, "send-1", { kind: "failed", message: "boom" })
    expect(createSessionScopeStore(storage).getState().drafts[OWNER]).toMatchObject({ text: "ship it", error: null, unconfirmed: null })
  })

  test("a lost connection is not a failure: the send stays unconfirmed with its text and no error", () => {
    const tab = createSessionScopeStore(makeFakeStoragePort())
    tab.getState().editDraft(OWNER, "ship it")
    sendDraft(tab, OWNER, "send-1")
    tab.getState().settleStart(OWNER, "send-1", { kind: "unknown" })
    expect(tab.getState().drafts[OWNER]).toMatchObject({ text: "ship it", error: null, pending: null, unconfirmed: { sendId: "send-1", text: "ship it" } })
  })

  test("text edited while an earlier send was starting survives the late settle and a reload", () => {
    const storage = makeFakeStoragePort()
    const tab = createSessionScopeStore(storage)
    tab.getState().editDraft(OWNER, "first")
    sendDraft(tab, OWNER, "send-1")
    tab.getState().editDraft(OWNER, "second thought")
    tab.getState().settleStart(OWNER, "send-1", { kind: "started", chatId: "chat-1" })
    expect(tab.getState().drafts[OWNER]).toMatchObject({ text: "second thought", startedChatId: "chat-1" })
    expect(createSessionScopeStore(storage).getState().drafts[OWNER]).toMatchObject({ text: "second thought", startedChatId: null, unconfirmed: null })
  })

  test("regression: discarding the unconfirmed copy after a reload keeps text B typed after the send", () => {
    const storage = makeFakeStoragePort()
    const tab = createSessionScopeStore(storage)
    tab.getState().editDraft(OWNER, "A")
    sendDraft(tab, OWNER, "send-1")
    tab.getState().editDraft(OWNER, "B")
    const reloaded = createSessionScopeStore(storage)
    reloaded.getState().resolveUnconfirmed(OWNER, "send-1", "discard")
    expect(reloaded.getState().drafts[OWNER]).toMatchObject({ text: "B", unconfirmed: null })
  })

  test("regression: text B typed after the reload survives both keep and discard of the unconfirmed copy", () => {
    for (const choice of ["keep", "discard"] as const) {
      const storage = makeFakeStoragePort()
      const tab = createSessionScopeStore(storage)
      tab.getState().editDraft(OWNER, "A")
      sendDraft(tab, OWNER, "send-1")
      const reloaded = createSessionScopeStore(storage)
      reloaded.getState().editDraft(OWNER, "B")
      reloaded.getState().resolveUnconfirmed(OWNER, "send-1", choice)
      expect(reloaded.getState().drafts[OWNER]).toMatchObject({ text: "B", unconfirmed: null })
    }
  })

  test("regression: clearing the field after a send still restores the sent text, and keep puts it back", () => {
    const storage = makeFakeStoragePort()
    const tab = createSessionScopeStore(storage)
    tab.getState().editDraft(OWNER, "A")
    sendDraft(tab, OWNER, "send-1")
    tab.getState().editDraft(OWNER, "")
    const reloaded = createSessionScopeStore(storage)
    expect(reloaded.getState().drafts[OWNER]).toMatchObject({ text: "", unconfirmed: { sendId: "send-1", text: "A" } })
    reloaded.getState().resolveUnconfirmed(OWNER, "send-1", "keep")
    expect(reloaded.getState().drafts[OWNER]).toMatchObject({ text: "A", unconfirmed: null })
  })

  test("discarding an untouched unconfirmed copy empties the field", () => {
    const storage = makeFakeStoragePort()
    const tab = createSessionScopeStore(storage)
    tab.getState().editDraft(OWNER, "A")
    sendDraft(tab, OWNER, "send-1")
    const reloaded = createSessionScopeStore(storage)
    reloaded.getState().resolveUnconfirmed(OWNER, "send-1", "discard")
    expect(reloaded.getState().drafts[OWNER]).toMatchObject({ text: "", unconfirmed: null })
  })

  test("an action for an older send or another owner changes nothing", () => {
    const storage = makeFakeStoragePort()
    const tab = createSessionScopeStore(storage)
    tab.getState().editDraft(OWNER, "A")
    sendDraft(tab, OWNER, "send-1")
    const reloaded = createSessionScopeStore(storage)
    const before = reloaded.getState().drafts[OWNER]
    reloaded.getState().resolveUnconfirmed(OWNER, "send-0", "discard")
    reloaded.getState().resolveUnconfirmed("project-beta", "send-1", "discard")
    expect(reloaded.getState().drafts[OWNER]).toEqual(before)
    expect(reloaded.getState().drafts["project-beta"]?.text ?? "").toBe("")
  })

  test("an unconfirmed send survives a second reload until the user resolves it, and blocks a new send", () => {
    const storage = makeFakeStoragePort()
    const tab = createSessionScopeStore(storage)
    tab.getState().editDraft(OWNER, "A")
    sendDraft(tab, OWNER, "send-1")
    createSessionScopeStore(storage)
    const second = createSessionScopeStore(storage)
    expect(second.getState().drafts[OWNER]).toMatchObject({ text: "A", unconfirmed: { sendId: "send-1", text: "A" } })
    expect(sendDraft(second, OWNER, "send-2")).toBe(false)
  })

  test("choosing a project for a loose draft keeps that project's unconfirmed send", () => {
    const storage = makeFakeStoragePort()
    const tab = createSessionScopeStore(storage)
    tab.getState().editDraft(OWNER, "A")
    sendDraft(tab, OWNER, "send-1")
    tab.getState().editDraft(OWNER, "")
    const reloaded = createSessionScopeStore(storage)
    reloaded.getState().editDraft("", "loose words")
    reloaded.getState().chooseProject("home", OWNER)
    expect(reloaded.getState().drafts[OWNER]).toMatchObject({ text: "loose words", unconfirmed: { sendId: "send-1", text: "A" } })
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
