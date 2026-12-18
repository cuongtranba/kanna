import { describe, expect, test } from "vite-plus/test"
import { makeFakeStoragePort, type FakeStoragePort } from "../adapters/testing/makeFakePorts"
import { createChatInputStore } from "./chatInputStore"
import type { UploadedAttachment } from "../../shared/types"
import { NEW_CHAT_COMPOSER_ID } from "./chatPreferencesStore"

const FILE: UploadedAttachment = {
  id: "attachment-b",
  kind: "file",
  displayName: "b-notes.txt",
  absolutePath: "/tmp/project/.kanna/uploads/b-notes.txt",
  relativePath: "./.kanna/uploads/b-notes.txt",
  contentUrl: "/api/projects/project-1/uploads/b-notes.txt/content",
  mimeType: "text/plain",
  size: 12,
}

function tabs(storage: FakeStoragePort = makeFakeStoragePort()) {
  return { storage, first: createChatInputStore(storage, "tab-1"), second: createChatInputStore(storage, "tab-2"), reopen: (tab: string) => createChatInputStore(storage, tab) }
}

function failingStorage(): FakeStoragePort & { refuse(next: boolean): void } {
  const storage = makeFakeStoragePort()
  let refuse = false
  return Object.assign(storage, {
    setItem(key: string, value: string) {
      if (refuse) throw new Error("QuotaExceededError")
      storage.store.set(key, value)
    },
    refuse(next: boolean) {
      refuse = next
    },
  })
}

describe("chat input drafts shared by tabs opened before any change", () => {
  test("a draft in another chat survives a later write from a tab that never saw it", () => {
    const { first, second, reopen } = tabs()
    first.getState().setDraft("chat-x", "B: first tab")
    second.getState().setDraft("chat-y", "other")
    first.getState().setDraft("chat-x", "B: first tab, edited")
    const reloaded = reopen("tab-3").getState()
    expect(reloaded.getDraft("chat-x")?.text).toBe("B: first tab, edited")
    expect(reloaded.getDraft("chat-y")?.text).toBe("other")
  })

  test("a late failure in the sending tab does not put its message over a draft and file typed in another tab of the same chat", () => {
    const { first, second, reopen } = tabs()
    const sendId = first.getState().beginSend("chat-x", { text: "A: held", attachments: [], projectId: "project-1" })
    second.getState().setDraft("chat-x", "B: typed meanwhile")
    second.getState().setAttachmentDrafts("chat-x", [FILE])
    first.getState().settleSend("chat-x", sendId, { kind: "failed", message: "send failed" })
    expect(first.getState().composerTexts["chat-x"] ?? "").toBe("")
    const reloaded = reopen("tab-3").getState()
    expect(reloaded.getDraft("chat-x")?.text).toBe("B: typed meanwhile")
    expect(reloaded.getAttachmentDrafts("chat-x")).toEqual([FILE])
    expect(reloaded.sends["chat-x"]?.map((send) => [send.text, send.status])).toEqual([["A: held", "failed"]])
  })

  test("a send discarded in one tab is not brought back by the tab that sent it when its late failure arrives", () => {
    const { first, second, reopen } = tabs()
    const sendId = first.getState().beginSend("chat-x", { text: "A: held", attachments: [], projectId: "project-1" })
    const other = reopen("tab-2b")
    expect(other.getState().sends["chat-x"]?.map((send) => send.status)).toEqual(["unconfirmed"])
    other.getState().dismissSend("chat-x", sendId)
    second.getState().setDraft("chat-x", "B: typed after")
    first.getState().settleSend("chat-x", sendId, { kind: "failed", message: "send failed" })
    const reloaded = reopen("tab-3").getState()
    expect(reloaded.sends["chat-x"]).toBeUndefined()
    expect(reloaded.getDraft("chat-x")?.text).toBe("B: typed after")
  })

  test("a send still in flight is offered to another tab as unconfirmed, while the sending tab can still settle it", () => {
    const { first, reopen } = tabs()
    const sendId = first.getState().beginSend("chat-x", { text: "A: held", attachments: [], projectId: "project-1" })
    expect(reopen("tab-2").getState().sends["chat-x"]?.map((send) => send.status)).toEqual(["unconfirmed"])
    first.getState().settleSend("chat-x", sendId, { kind: "sent" })
    expect(reopen("tab-3").getState().sends["chat-x"]).toBeUndefined()
  })

  test("when the browser refuses to save, the draft stays in the tab, is flagged unsaved, and is saved by the next write that succeeds", () => {
    const storage = failingStorage()
    const { first, reopen } = tabs(storage)
    first.getState().setDraft("chat-y", "kept elsewhere")
    storage.refuse(true)
    first.getState().setDraft("chat-x", "B: not saved yet")
    expect(first.getState().draftsUnsaved).toBe(true)
    expect(first.getState().getDraft("chat-x")?.text).toBe("B: not saved yet")
    expect(reopen("tab-2").getState().getDraft("chat-y")?.text).toBe("kept elsewhere")
    storage.refuse(false)
    first.getState().setAttachmentDrafts("chat-x", [FILE])
    expect(first.getState().draftsUnsaved).toBe(false)
    const reloaded = reopen("tab-3").getState()
    expect(reloaded.getDraft("chat-x")?.text).toBe("B: not saved yet")
    expect(reloaded.getAttachmentDrafts("chat-x")).toEqual([FILE])
    expect(reloaded.getDraft("chat-y")?.text).toBe("kept elsewhere")
  })

  test("the composer without a chat keeps each tab's files and held sends when another tab writes", () => {
    const { first, second, reopen } = tabs()
    first.getState().setAttachmentDrafts(NEW_CHAT_COMPOSER_ID, [FILE])
    const sendId = second.getState().beginSend(NEW_CHAT_COMPOSER_ID, { text: "A: new chat", attachments: [], projectId: "project-1" })
    first.getState().noteAttachmentEdit(NEW_CHAT_COMPOSER_ID)
    second.getState().settleSend(NEW_CHAT_COMPOSER_ID, sendId, { kind: "failed", message: "send failed" })
    const reloaded = reopen("tab-3").getState()
    expect(reloaded.getAttachmentDrafts(NEW_CHAT_COMPOSER_ID)).toEqual([FILE])
    expect(reloaded.sends[NEW_CHAT_COMPOSER_ID]?.map((send) => [send.text, send.status])).toEqual([["A: new chat", "failed"]])
  })

  test("drafts saved by the previous version in one blob load unchanged", () => {
    const storage = makeFakeStoragePort()
    storage.setItem("chat-input-drafts", JSON.stringify({ state: { drafts: { "chat-x": "legacy text" }, attachmentDrafts: { "chat-x": [FILE] }, sends: { "chat-x": [{ sendId: "s-1", text: "A", attachments: [], revision: 1, status: "unconfirmed", error: null }] } }, version: 0 }))
    const loaded = createChatInputStore(storage, "tab-1").getState()
    expect(loaded.getDraft("chat-x")?.text).toBe("legacy text")
    expect(loaded.getAttachmentDrafts("chat-x")).toEqual([FILE])
    expect(loaded.sends["chat-x"]?.map((send) => send.sendId)).toEqual(["s-1"])
  })
})
