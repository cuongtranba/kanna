import { describe, expect, test } from "vite-plus/test"
import { makeFakeStoragePort, type FakeStoragePort } from "#client/adapters/testing/makeFakePorts.ts"
import { CHAT_INPUT_STORAGE_KEY, createChatInputStore } from "#client/stores/chatInputStore.ts"
import type { UploadedAttachment } from "#shared/types.ts"
import { NEW_CHAT_COMPOSER_ID } from "#client/stores/chatPreferencesStore.ts"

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
      if (refuse) return false
      storage.store.set(key, value)
      return true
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

  test("a draft object saved by the previous version takes the same space after every reload", () => {
    const storage = makeFakeStoragePort()
    storage.setItem(CHAT_INPUT_STORAGE_KEY, JSON.stringify({ state: { drafts: { "chat-x": { text: "legacy text" } } }, version: 0 }))
    const reload = (tab: string) => {
      let leave = () => {}
      const store = createChatInputStore(storage, tab, { join: (_tab, onLeave) => { leave = onLeave }, live: () => Promise.resolve(null) })
      const text = store.getState().getDraft("chat-x")?.text
      leave()
      return { text, size: storage.getItem(CHAT_INPUT_STORAGE_KEY)?.length }
    }
    const first = reload("tab-1")
    const later = ["tab-2", "tab-3", "tab-4", "tab-5"].map(reload)
    expect(first.text).toBe("legacy text")
    expect(later).toEqual(later.map(() => first))
  })

  test("a draft that earlier reloads copied into itself loads once and keeps a different draft from another tab", () => {
    const storage = makeFakeStoragePort()
    const copy = { text: "legacy text" }
    const nested = { ...copy, "closed:tab-a": copy }
    storage.setItem(CHAT_INPUT_STORAGE_KEY, JSON.stringify({ state: { drafts: { "chat-x": { ...copy, "closed:tab-a": copy, "closed:tab-b": nested, "closed:tab-c": { ...nested, text: "edited later", "closed:tab-b": nested } } } }, version: 0 }))
    const loaded = createChatInputStore(storage, "tab-1").getState()
    expect(loaded.getDraft("chat-x")).toEqual({ text: "edited later" })
    expect(loaded.otherDrafts["chat-x"]?.map((draft) => draft.text)).toEqual(["legacy text"])
    expect(storage.getItem(CHAT_INPUT_STORAGE_KEY)?.split("legacy text").length).toBe(2)
  })
})


const FILE_B: UploadedAttachment = { ...FILE, id: "attachment-b-png", kind: "image", displayName: "B.png", absolutePath: "/tmp/project/.kanna/uploads/B.png", relativePath: "./.kanna/uploads/B.png", contentUrl: "/api/projects/project-1/uploads/B.png/content", mimeType: "image/png" }

function sharedTabs() {
  const shared = makeFakeStoragePort()
  const port = () => {
    let failReads = false
    const view: FakeStoragePort = { ...shared, getItem: (key) => { if (failReads) throw new Error("SecurityError: storage read failed"); return shared.getItem(key) }, setItem: (key, value) => shared.setItem(key, value), removeItem: (key) => shared.removeItem(key) }
    return Object.assign(view, { failReads: (next: boolean) => { failReads = next } })
  }
  const firstPort = port()
  return { shared, firstPort, first: createChatInputStore(firstPort, "tab-1"), second: createChatInputStore(port(), "tab-2"), reopen: (tab: string) => createChatInputStore(port(), tab) }
}

describe("a send from one tab only removes what that tab sent", () => {
  for (const seen of ["before the send", "after the send"] as const) {
    for (const outcome of ["sent", "failed", "discarded after a reload"] as const) {
      test(`a draft and image saved by another tab of the same chat before the send, seen ${seen}, outlive the send being ${outcome}`, () => {
        const { first, second, reopen } = sharedTabs()
        first.getState().setDraft("chat-x", "A")
        second.getState().setDraft("chat-x", "B")
        second.getState().setAttachmentDrafts("chat-x", [FILE_B])
        if (seen === "before the send") void first.persist.rehydrate()
        const sendId = first.getState().beginSend("chat-x", { text: "A", attachments: [], projectId: "project-1" })
        first.getState().setDraft("chat-x", "")
        if (seen === "after the send") void first.persist.rehydrate()
        if (outcome === "sent") first.getState().settleSend("chat-x", sendId, { kind: "sent" })
        if (outcome === "failed") first.getState().settleSend("chat-x", sendId, { kind: "failed", message: "send failed" })
        if (outcome === "discarded after a reload") reopen("tab-1b").getState().dismissSend("chat-x", sendId)
        const reloaded = reopen("tab-3").getState()
        expect(reloaded.getDraft("chat-x")?.text).toBe("B")
        expect(reloaded.getAttachmentDrafts("chat-x")).toEqual([FILE_B])
        expect(reloaded.sends["chat-x"]?.map((send) => [send.text, send.status]) ?? []).toEqual(outcome === "failed" ? [["A", "failed"]] : [])
        expect(first.getState().composerTexts["chat-x"] ?? "").toBe("")
      })
    }
  }

  test("a tab never takes up the files another tab attached to the same chat, so its send cannot carry them", () => {
    const { first, second } = sharedTabs()
    first.getState().setDraft("chat-x", "A")
    second.getState().setAttachmentDrafts("chat-x", [FILE_B])
    void first.persist.rehydrate()
    expect(first.getState().getAttachmentDrafts("chat-x")).toEqual([])
    expect(first.getState().getDraft("chat-x")?.text).toBe("A")
  })

  test("two tabs editing the same chat keep both versions: a reload shows the newest and offers the other, and opening it waits until the composer is sent", () => {
    const { first, second, reopen } = sharedTabs()
    first.getState().setDraft("chat-x", "A")
    second.getState().setDraft("chat-x", "B")
    second.getState().setAttachmentDrafts("chat-x", [FILE_B])
    void first.persist.rehydrate()
    first.getState().setDraft("chat-x", "A, edited after B was saved")
    const reloaded = reopen("tab-3")
    expect(reloaded.getState().getDraft("chat-x")?.text).toBe("A, edited after B was saved")
    const offered = reloaded.getState().otherDrafts["chat-x"] ?? []
    expect(offered.map((draft) => [draft.text, draft.attachments.map((file) => file.displayName)])).toEqual([["B", ["B.png"]]])
    reloaded.getState().openOtherDraft("chat-x", offered[0]?.slot ?? "")
    expect(reloaded.getState().getDraft("chat-x")?.text).toBe("A, edited after B was saved")
    const meanwhile = reopen("tab-4").getState()
    expect([meanwhile.getDraft("chat-x")?.text, ...(meanwhile.otherDrafts["chat-x"] ?? []).map((draft) => draft.text)].sort()).toEqual(["A, edited after B was saved", "B"])
    const sendId = reloaded.getState().beginSend("chat-x", { text: "A, edited after B was saved", attachments: [], projectId: "project-1" })
    reloaded.getState().settleSend("chat-x", sendId, { kind: "sent" })
    reloaded.getState().openOtherDraft("chat-x", offered[0]?.slot ?? "")
    expect(reloaded.getState().getDraft("chat-x")?.text).toBe("B")
    expect(reloaded.getState().getAttachmentDrafts("chat-x")).toEqual([FILE_B])
    const later = reopen("tab-5").getState()
    expect(later.getDraft("chat-x")?.text).toBe("B")
    expect(later.getAttachmentDrafts("chat-x")).toEqual([FILE_B])
    expect(later.otherDrafts["chat-x"] ?? []).toEqual([])
  })

  test("a live tab whose draft a reloaded tab took over keeps it saved and is not offered it back, even when the reload saves its files a step later", () => {
    const { first, reopen } = sharedTabs()
    first.getState().setDraft("chat-x", "V")
    first.getState().setAttachmentDrafts("chat-x", [FILE_B])
    const live = reopen("tab-3")
    live.getState().setDraft("chat-x", "V, kept live")
    const reloaded = reopen("tab-4")
    reloaded.getState().setAttachmentDrafts("chat-x", [])
    void live.persist.rehydrate()
    reloaded.getState().setAttachmentDrafts("chat-x", [FILE_B])
    void live.persist.rehydrate()
    void reloaded.persist.rehydrate()
    expect(live.getState().getDraft("chat-x")?.text).toBe("V, kept live")
    expect(live.getState().getAttachmentDrafts("chat-x")).toEqual([FILE_B])
    expect(live.getState().otherDrafts["chat-x"] ?? []).toEqual([])
    expect(reloaded.getState().otherDrafts["chat-x"] ?? []).toEqual([])
    const later = reopen("tab-5").getState()
    expect(later.getDraft("chat-x")?.text).toBe("V, kept live")
    expect(later.getAttachmentDrafts("chat-x")).toEqual([FILE_B])
  })
})

describe("a storage read that fails is not an empty store", () => {
  test("a write while reads fail keeps what is stored and what other tabs save, flags the change, and merges it with files and held sends once reads work", () => {
    const { firstPort, first, second, reopen } = sharedTabs()
    first.getState().setDraft("chat-x", "X kept")
    firstPort.failReads(true)
    first.getState().setDraft("chat-y", "Y while reads fail")
    first.getState().setAttachmentDrafts("chat-y", [FILE])
    first.getState().beginSend("chat-w", { text: "W held", attachments: [], projectId: "project-1" })
    void first.persist.rehydrate()
    second.getState().setDraft("chat-z", "Z from the other tab")
    expect(first.getState().draftsUnsaved).toBe(true)
    expect(first.getState().getDraft("chat-y")?.text).toBe("Y while reads fail")
    const during = reopen("tab-3").getState()
    expect(during.getDraft("chat-x")?.text).toBe("X kept")
    expect(during.getDraft("chat-z")?.text).toBe("Z from the other tab")
    firstPort.failReads(false)
    void first.persist.rehydrate()
    expect(first.getState().draftsUnsaved).toBe(false)
    const after = reopen("tab-4").getState()
    expect(after.getDraft("chat-x")?.text).toBe("X kept")
    expect(after.getDraft("chat-y")?.text).toBe("Y while reads fail")
    expect(after.getAttachmentDrafts("chat-y")).toEqual([FILE])
    expect(after.getDraft("chat-z")?.text).toBe("Z from the other tab")
    expect(after.sends["chat-w"]?.map((send) => [send.text, send.status])).toEqual([["W held", "unconfirmed"]])
  })
})


describe("a draft another tab sent or discarded stays gone in the tab that saved it", () => {
  for (const outcome of ["sent", "rejected late"] as const) {
    test(`a message and file a later tab took over and sent are not written back by the first tab when it reads storage again, and the send being ${outcome} leaves one copy at most`, () => {
      const { first, reopen } = sharedTabs()
      first.getState().setDraft("chat-x", "A")
      first.getState().setAttachmentDrafts("chat-x", [FILE_B])
      const second = reopen("tab-2")
      expect(second.getState().getDraft("chat-x")?.text).toBe("A")
      const sendId = second.getState().beginSend("chat-x", { text: "A", attachments: [FILE_B], projectId: "project-1" })
      second.getState().clearAttachmentDrafts("chat-x")
      void first.persist.rehydrate()
      if (outcome === "sent") second.getState().settleSend("chat-x", sendId, { kind: "sent" })
      else second.getState().settleSend("chat-x", sendId, { kind: "failed", message: "send failed" })
      void first.persist.rehydrate()
      expect(first.getState().getDraft("chat-x")).toBeNull()
      expect(first.getState().getAttachmentDrafts("chat-x")).toEqual([])
      const reloadedFirst = reopen("tab-1").getState()
      expect(reloadedFirst.getDraft("chat-x")?.text ?? null).toBe(outcome === "sent" ? null : "A")
      expect(reloadedFirst.otherDrafts["chat-x"] ?? []).toEqual([])
      const later = reopen("tab-3").getState()
      const copies = [later.getDraft("chat-x")?.text, ...(later.otherDrafts["chat-x"] ?? []).map((draft) => draft.text)].filter((text) => text !== undefined)
      expect(copies).toEqual(outcome === "sent" ? [] : ["A"])
      expect(later.sends["chat-x"] ?? []).toEqual([])
    })
  }

  test("a message and file a later tab took over are not written back when the sending tab clears the files before it clears the text, the way the composer submits", () => {
    const { first, reopen } = sharedTabs()
    first.getState().setDraft("chat-x", "A")
    first.getState().setAttachmentDrafts("chat-x", [FILE_B])
    const second = reopen("tab-2")
    second.getState().clearAttachmentDrafts("chat-x")
    void first.persist.rehydrate()
    const sendId = second.getState().beginSend("chat-x", { text: "A", attachments: [FILE_B], projectId: "project-1" })
    void first.persist.rehydrate()
    second.getState().settleSend("chat-x", sendId, { kind: "sent" })
    void first.persist.rehydrate()
    expect(first.getState().getDraft("chat-x")).toBeNull()
    expect(first.getState().getAttachmentDrafts("chat-x")).toEqual([])
    const later = reopen("tab-3").getState()
    expect(later.getDraft("chat-x")).toBeNull()
    expect(later.getAttachmentDrafts("chat-x")).toEqual([])
    expect(later.otherDrafts["chat-x"] ?? []).toEqual([])
  })

  test("a draft another tab discarded from its offer is not written back by the tab that saved it, and that tab's own message typed afterwards is kept", () => {
    const { first, second, reopen } = sharedTabs()
    first.getState().setDraft("chat-x", "A")
    first.getState().setAttachmentDrafts("chat-x", [FILE_B])
    second.getState().setDraft("chat-x", "B")
    void second.persist.rehydrate()
    const offered = second.getState().otherDrafts["chat-x"] ?? []
    expect(offered.map((draft) => draft.text)).toEqual(["A"])
    second.getState().discardOtherDraft("chat-x", offered[0]?.slot ?? "")
    void first.persist.rehydrate()
    expect(first.getState().getDraft("chat-x")).toBeNull()
    const later = reopen("tab-3").getState()
    expect([later.getDraft("chat-x")?.text, ...(later.otherDrafts["chat-x"] ?? []).map((draft) => draft.text)]).toEqual(["B"])
    first.getState().setDraft("chat-x", "C typed after the discard")
    const after = reopen("tab-4").getState()
    expect([after.getDraft("chat-x")?.text, ...(after.otherDrafts["chat-x"] ?? []).map((draft) => draft.text)].sort()).toEqual(["B", "C typed after the discard"])
  })

  test("a message the first tab typed over its draft before it read the other tab's send is kept as its own version, without the sent one", () => {
    const { first, reopen } = sharedTabs()
    first.getState().setDraft("chat-x", "A")
    first.getState().setAttachmentDrafts("chat-x", [FILE_B])
    const second = reopen("tab-2")
    const sendId = second.getState().beginSend("chat-x", { text: "A", attachments: [FILE_B], projectId: "project-1" })
    second.getState().clearAttachmentDrafts("chat-x")
    second.getState().settleSend("chat-x", sendId, { kind: "sent" })
    first.getState().setDraft("chat-x", "B")
    first.getState().setAttachmentDrafts("chat-x", [FILE])
    void first.persist.rehydrate()
    expect(first.getState().getDraft("chat-x")?.text).toBe("B")
    expect(first.getState().getAttachmentDrafts("chat-x")).toEqual([FILE])
    const later = reopen("tab-3").getState()
    expect(later.getDraft("chat-x")?.text).toBe("B")
    expect(later.getAttachmentDrafts("chat-x")).toEqual([FILE])
    expect(later.otherDrafts["chat-x"] ?? []).toEqual([])
  })

  test("a tab that took over a draft which a third tab then sent does not write it back either", () => {
    const { first, reopen } = sharedTabs()
    first.getState().setDraft("chat-x", "A")
    const second = reopen("tab-2")
    const third = reopen("tab-3")
    const sendId = third.getState().beginSend("chat-x", { text: "A", attachments: [], projectId: "project-1" })
    third.getState().settleSend("chat-x", sendId, { kind: "sent" })
    void second.persist.rehydrate()
    void first.persist.rehydrate()
    expect(second.getState().getDraft("chat-x")).toBeNull()
    expect(first.getState().getDraft("chat-x")).toBeNull()
    const later = reopen("tab-4").getState()
    expect(later.getDraft("chat-x")).toBeNull()
    expect(later.otherDrafts["chat-x"] ?? []).toEqual([])
  })

  test("a tab that took up another tab's draft on opening does not write it back after that tab sent it", () => {
    const { first, reopen } = sharedTabs()
    first.getState().setDraft("chat-x", "A")
    first.getState().setAttachmentDrafts("chat-x", [FILE_B])
    const second = reopen("tab-2")
    expect(second.getState().getDraft("chat-x")?.text).toBe("A")
    const sendId = first.getState().beginSend("chat-x", { text: "A", attachments: [FILE_B], projectId: "project-1" })
    void second.persist.rehydrate()
    first.getState().settleSend("chat-x", sendId, { kind: "sent" })
    void second.persist.rehydrate()
    expect(second.getState().getDraft("chat-x")).toBeNull()
    expect(second.getState().getAttachmentDrafts("chat-x")).toEqual([])
    const later = reopen("tab-3").getState()
    expect(later.getDraft("chat-x")).toBeNull()
    expect(later.otherDrafts["chat-x"] ?? []).toEqual([])
  })

  test("a sent draft of one chat leaves the first tab's draft of another chat in the same project alone", () => {
    const { first, reopen } = sharedTabs()
    first.getState().setDraft("chat-x", "A")
    first.getState().setDraft("chat-y", "A")
    const second = reopen("tab-2")
    const sendId = second.getState().beginSend("chat-x", { text: "A", attachments: [], projectId: "project-1" })
    second.getState().settleSend("chat-x", sendId, { kind: "sent" })
    void first.persist.rehydrate()
    expect(first.getState().getDraft("chat-x")).toBeNull()
    expect(first.getState().getDraft("chat-y")?.text).toBe("A")
    expect(reopen("tab-3").getState().getDraft("chat-y")?.text).toBe("A")
  })
})

describe("each draft version is consumed only by its own send or discard", () => {
  const FILE_G: UploadedAttachment = { ...FILE, id: "attachment-g", displayName: "g.txt", absolutePath: "/tmp/project/.kanna/uploads/g.txt", relativePath: "./.kanna/uploads/g.txt", contentUrl: "/api/projects/project-1/uploads/g.txt/content" }
  const textsIn = (state: ReturnType<ReturnType<typeof createChatInputStore>["getState"]>, owner: string) => [state.getDraft(owner)?.text, ...(state.otherDrafts[owner] ?? []).map((draft) => draft.text)].filter((text) => text !== undefined)

  const independent: ReadonlyArray<readonly [string, readonly UploadedAttachment[], readonly UploadedAttachment[]]> = [
    ["the first with a file and the second without", [FILE_B], []],
    ["both identical without files", [], []],
    ["the second holding a subset of the first's files", [FILE_B, FILE_G], [FILE_B]],
  ]
  for (const [shape, sentFiles, keptFiles] of independent) {
    test(`two tabs open before either typed keep the second tab's own "OK" when the first sends its "OK", ${shape}`, () => {
      const { first, second, reopen } = sharedTabs()
      first.getState().setDraft("chat-x", "OK")
      if (sentFiles.length > 0) first.getState().setAttachmentDrafts("chat-x", [...sentFiles])
      second.getState().setDraft("chat-x", "OK")
      if (keptFiles.length > 0) second.getState().setAttachmentDrafts("chat-x", [...keptFiles])
      const sendId = first.getState().beginSend("chat-x", { text: "OK", attachments: [...sentFiles], projectId: "project-1" })
      first.getState().clearAttachmentDrafts("chat-x")
      first.getState().settleSend("chat-x", sendId, { kind: "sent" })
      void second.persist.rehydrate()
      expect(second.getState().getDraft("chat-x")?.text).toBe("OK")
      expect(second.getState().getAttachmentDrafts("chat-x")).toEqual(keptFiles)
      const later = reopen("tab-3").getState()
      expect(textsIn(later, "chat-x")).toEqual(["OK"])
      expect(later.getAttachmentDrafts("chat-x")).toEqual(keptFiles)
    })
  }

  test("a draft a newer tab inherited and sent stays gone in the stale tab even after 32 more sends in other chats", () => {
    const { first, reopen } = sharedTabs()
    first.getState().setDraft("chat-x", "A")
    first.getState().setAttachmentDrafts("chat-x", [FILE_B])
    const second = reopen("tab-2")
    expect(second.getState().getDraft("chat-x")?.text).toBe("A")
    const sendId = second.getState().beginSend("chat-x", { text: "A", attachments: [FILE_B], projectId: "project-1" })
    second.getState().clearAttachmentDrafts("chat-x")
    second.getState().settleSend("chat-x", sendId, { kind: "sent" })
    for (let index = 0; index < 32; index += 1) {
      const owner = `chat-o${index}`
      second.getState().setDraft(owner, `other ${index}`)
      const other = second.getState().beginSend(owner, { text: `other ${index}`, attachments: [], projectId: "project-1" })
      second.getState().settleSend(owner, other, { kind: "sent" })
    }
    void first.persist.rehydrate()
    expect(first.getState().getDraft("chat-x")).toBeNull()
    expect(first.getState().getAttachmentDrafts("chat-x")).toEqual([])
    expect(textsIn(reopen("tab-3").getState(), "chat-x")).toEqual([])
  })

  test("storage keeps neither the text nor the file ids of a draft once it was sent or discarded", () => {
    const { shared, first, second, reopen } = sharedTabs()
    first.getState().setDraft("chat-x", "secret sent words")
    first.getState().setAttachmentDrafts("chat-x", [FILE_B])
    second.getState().setDraft("chat-x", "B")
    void second.persist.rehydrate()
    const offered = second.getState().otherDrafts["chat-x"] ?? []
    second.getState().discardOtherDraft("chat-x", offered[0]?.slot ?? "")
    const third = reopen("tab-3")
    third.getState().setDraft("chat-y", "secret discarded words")
    const sendId = third.getState().beginSend("chat-y", { text: "secret discarded words", attachments: [], projectId: "project-1" })
    third.getState().settleSend("chat-y", sendId, { kind: "sent" })
    void first.persist.rehydrate()
    const raw = shared.getItem(CHAT_INPUT_STORAGE_KEY) ?? ""
    expect(raw).not.toContain("secret")
    expect(raw).not.toContain(FILE_B.id)
    expect(first.getState().getDraft("chat-x")).toBeNull()
  })

  test("drafts saved before versions existed still load, keep their files, and drop the old plaintext record of gone drafts on the next write", () => {
    const shared = makeFakeStoragePort()
    shared.setItem(CHAT_INPUT_STORAGE_KEY, JSON.stringify({ version: 0, state: { drafts: { "chat-x": { "tab-old": { text: "kept from before" } } }, attachmentDrafts: { "chat-x": { "tab-old": [FILE] } }, goneDrafts: [{ owner: "chat-z", text: "old sent text", files: [] }] } }))
    const tab = createChatInputStore(shared, "tab-new")
    expect(tab.getState().getDraft("chat-x")?.text).toBe("kept from before")
    expect(tab.getState().getAttachmentDrafts("chat-x")).toEqual([FILE])
    tab.getState().setDraft("chat-y", "new")
    expect(shared.getItem(CHAT_INPUT_STORAGE_KEY) ?? "").not.toContain("old sent text")
    const sendId = tab.getState().beginSend("chat-x", { text: "kept from before", attachments: [FILE], projectId: "project-1" })
    tab.getState().settleSend("chat-x", sendId, { kind: "sent" })
    expect(createChatInputStore(shared, "tab-later").getState().getDraft("chat-x")).toBeNull()
  })

  test("a draft B the stale tab typed over the inherited A, before or after a reload, survives the newer tab sending A", () => {
    const { first, reopen } = sharedTabs()
    first.getState().setDraft("chat-x", "A")
    const second = reopen("tab-2")
    first.getState().setDraft("chat-x", "B before the send")
    const sendId = second.getState().beginSend("chat-x", { text: "A", attachments: [], projectId: "project-1" })
    second.getState().settleSend("chat-x", sendId, { kind: "sent" })
    void first.persist.rehydrate()
    expect(first.getState().getDraft("chat-x")?.text).toBe("B before the send")
    const reloaded = reopen("tab-1b")
    expect(textsIn(reloaded.getState(), "chat-x")).toEqual(["B before the send"])
    reloaded.getState().setDraft("chat-x", "B after the reload")
    reloaded.getState().setAttachmentDrafts("chat-x", [FILE])
    expect(textsIn(reopen("tab-4").getState(), "chat-x")).toEqual(["B after the reload"])
  })

  test("a file that finishes uploading into B after A was sent from another tab stays with B", () => {
    const { first, reopen } = sharedTabs()
    first.getState().setDraft("chat-x", "A")
    const second = reopen("tab-2")
    const sendId = second.getState().beginSend("chat-x", { text: "A", attachments: [], projectId: "project-1" })
    first.getState().setDraft("chat-x", "B")
    second.getState().settleSend("chat-x", sendId, { kind: "sent" })
    first.getState().setAttachmentDrafts("chat-x", [FILE])
    void first.persist.rehydrate()
    expect(first.getState().getDraft("chat-x")?.text).toBe("B")
    expect(first.getState().getAttachmentDrafts("chat-x")).toEqual([FILE])
    const later = reopen("tab-3").getState()
    expect(textsIn(later, "chat-x")).toEqual(["B"])
    expect(later.getAttachmentDrafts("chat-x")).toEqual([FILE])
  })

  test("a late rejection of A sent from the newer tab offers A back only there and never re-sends it, while the stale tab stays empty", () => {
    const { first, reopen } = sharedTabs()
    first.getState().setDraft("chat-x", "A")
    const second = reopen("tab-2")
    const sendId = second.getState().beginSend("chat-x", { text: "A", attachments: [], projectId: "project-1" })
    void first.persist.rehydrate()
    second.getState().settleSend("chat-x", sendId, { kind: "failed", message: "rejected" })
    void first.persist.rehydrate()
    expect(first.getState().getDraft("chat-x")).toBeNull()
    expect(second.getState().getDraft("chat-x")?.text).toBe("A")
    expect(second.getState().sends["chat-x"] ?? []).toEqual([])
    expect(textsIn(reopen("tab-3").getState(), "chat-x")).toEqual(["A"])
  })

  test("a message a later failure put back, inherited again after both tabs reload, is stored once and shown in both tabs", () => {
    const { shared, first, reopen } = sharedTabs()
    first.getState().setDraft("chat-x", "A: rejected later")
    first.getState().setAttachmentDrafts("chat-x", [FILE_B])
    const second = reopen("tab-2")
    const sendId = second.getState().beginSend("chat-x", { text: "A: rejected later", attachments: [FILE_B], projectId: "project-1" })
    second.getState().clearAttachmentDrafts("chat-x")
    second.getState().settleSend("chat-x", sendId, { kind: "failed", message: "send failed" })
    expect(second.getState().getDraft("chat-x")?.text).toBe("A: rejected later")
    const firstAgain = reopen("tab-1b")
    const secondAgain = reopen("tab-2b")
    void firstAgain.persist.rehydrate()
    const stored = JSON.parse(shared.getItem(CHAT_INPUT_STORAGE_KEY) ?? "{}")
    const copies = Object.values(stored.state?.drafts?.["chat-x"] ?? {}).filter((draft) => JSON.stringify(draft).includes("A: rejected later"))
    expect(copies).toHaveLength(1)
    for (const tab of [firstAgain, secondAgain]) {
      expect(tab.getState().getDraft("chat-x")?.text).toBe("A: rejected later")
      expect(tab.getState().getAttachmentDrafts("chat-x")).toEqual([FILE_B])
      expect(tab.getState().otherDrafts["chat-x"] ?? []).toEqual([])
    }
  })
})


describe("a version sent along a chain of tabs that inherited it stays gone in every tab of the chain", () => {
  const FILE_A: UploadedAttachment = { ...FILE, id: "attachment-a-chain", displayName: "a-chain.txt", absolutePath: "/tmp/project/.kanna/uploads/a-chain.txt", relativePath: "./.kanna/uploads/a-chain.txt", contentUrl: "/api/projects/project-1/uploads/a-chain.txt/content" }
  const TEXT_A = "A: inherited twice"
  const TEXT_B = "B: typed in the middle tab"
  type Tab = ReturnType<typeof createChatInputStore>
  const textsIn = (tab: Tab, owner: string) => {
    const state = tab.getState()
    return [state.getDraft(owner)?.text, ...(state.otherDrafts[owner] ?? []).map((draft) => draft.text)].filter((text) => text !== undefined).sort()
  }
  const sendTextsIn = (tab: Tab, owner: string) => (tab.getState().sends[owner] ?? []).map((send) => send.text)

  function chain() {
    const { shared, first, reopen } = sharedTabs()
    first.getState().setDraft("chat-x", TEXT_A)
    first.getState().setAttachmentDrafts("chat-x", [FILE_A])
    first.getState().setDraft("chat-y", TEXT_A)
    const second = reopen("tab-2")
    const third = reopen("tab-3")
    expect(second.getState().getDraft("chat-x")?.text).toBe(TEXT_A)
    expect(third.getState().getDraft("chat-x")?.text).toBe(TEXT_A)
    expect(third.getState().getAttachmentDrafts("chat-x")).toEqual([FILE_A])
    return { shared, first, second, third, reopen }
  }

  function typeB(tab: Tab) {
    tab.getState().setDraft("chat-x", TEXT_B)
    tab.getState().setAttachmentDrafts("chat-x", [FILE])
  }

  const outcomes = {
    "acknowledged": { kind: "sent" },
    "left unconfirmed and then discarded": { kind: "unknown" },
    "rejected late": { kind: "failed", message: "rejected" },
  } as const

  for (const when of ["before the third tab sent A", "after the ACK, before it read the send"] as const) {
    for (const [outcome, settle] of Object.entries(outcomes)) {
      test(`regression: the middle tab typing B+b ${when} does not let the first tab write A+a back once the send was ${outcome}`, () => {
        const { shared, first, second, third, reopen } = chain()
        if (when === "before the third tab sent A") typeB(second)
        const sendId = third.getState().beginSend("chat-x", { text: TEXT_A, attachments: [FILE_A], projectId: "project-1" })
        third.getState().clearAttachmentDrafts("chat-x")
        third.getState().settleSend("chat-x", sendId, settle)
        if (settle.kind === "unknown") third.getState().dismissSend("chat-x", sendId)
        if (when === "after the ACK, before it read the send") typeB(second)
        void first.persist.rehydrate()
        void second.persist.rehydrate()
        expect(first.getState().getDraft("chat-x")).toBeNull()
        expect(first.getState().getAttachmentDrafts("chat-x")).toEqual([])
        expect(second.getState().getDraft("chat-x")?.text).toBe(TEXT_B)
        expect(second.getState().getAttachmentDrafts("chat-x")).toEqual([FILE])
        void first.persist.rehydrate()
        expect(first.getState().getDraft("chat-x")).toBeNull()
        const heldByThird = [...textsIn(third, "chat-x"), ...sendTextsIn(third, "chat-x")].filter((text) => text === TEXT_A)
        expect(heldByThird).toHaveLength(settle.kind === "failed" ? 1 : 0)
        for (const tab of [first, second]) {
          expect(sendTextsIn(tab, "chat-x")).toEqual(sendTextsIn(third, "chat-x"))
          expect((tab.getState().sends["chat-x"] ?? []).filter((send) => send.status === "pending")).toEqual([])
        }
        const raw = shared.getItem(CHAT_INPUT_STORAGE_KEY) ?? ""
        if (settle.kind !== "failed") expect(raw).not.toContain(FILE_A.id)
        const firstReloaded = reopen("tab-1")
        expect(firstReloaded.getState().getDraft("chat-x")?.text).not.toBe(TEXT_A)
        const later = reopen("tab-4")
        expect(textsIn(later, "chat-x").filter((text) => text === TEXT_B)).toHaveLength(1)
        expect(textsIn(later, "chat-x").filter((text) => text === TEXT_A)).toHaveLength(settle.kind === "failed" && heldByThird.length === 1 && third.getState().getDraft("chat-x")?.text === TEXT_A ? 1 : 0)
        expect(textsIn(later, "chat-y")).toEqual([TEXT_A])
      })
    }
  }

  test("two independent identical drafts in the chain stay apart: sending the inherited one keeps the one typed again", () => {
    const { first, second, third, reopen } = chain()
    second.getState().setDraft("chat-x", "")
    second.getState().clearAttachmentDrafts("chat-x")
    second.getState().setDraft("chat-x", TEXT_A)
    second.getState().setAttachmentDrafts("chat-x", [FILE_A])
    const sendId = third.getState().beginSend("chat-x", { text: TEXT_A, attachments: [FILE_A], projectId: "project-1" })
    third.getState().clearAttachmentDrafts("chat-x")
    third.getState().settleSend("chat-x", sendId, { kind: "sent" })
    void first.persist.rehydrate()
    void second.persist.rehydrate()
    expect(first.getState().getDraft("chat-x")).toBeNull()
    expect(second.getState().getDraft("chat-x")?.text).toBe(TEXT_A)
    expect(second.getState().getAttachmentDrafts("chat-x")).toEqual([FILE_A])
    expect(textsIn(reopen("tab-4"), "chat-x")).toEqual([TEXT_A])
  })
})

describe("tabs that inherited a draft and then closed leave nothing behind in storage", () => {
  type Tab = ReturnType<typeof createChatInputStore>
  const pad = (index: number) => String(index).padStart(3, "0")
  const fileFor = (index: number): UploadedAttachment => ({ ...FILE, id: `attachment-chain-${pad(index)}`, displayName: `chain-${pad(index)}.txt`, absolutePath: `/tmp/project/.kanna/uploads/chain-${pad(index)}.txt`, relativePath: `./.kanna/uploads/chain-${pad(index)}.txt`, contentUrl: `/api/projects/project-1/uploads/chain-${pad(index)}.txt/content` })
  const textFor = (index: number) => `A-${pad(index)}: handed on`
  const B_TEXT = "B: an independent draft of another chat in the same project"

  function presence(reportOpen: (open: ReadonlySet<string>) => ReadonlySet<string> = (open) => open) {
    const open = new Set<string>()
    let last: Promise<ReadonlySet<string> | null> = Promise.resolve(null)
    return {
      join: (tab: string) => { open.add(tab) },
      live: () => { last = Promise.resolve(reportOpen(new Set(open))); return last },
      close: (tab: string) => { open.delete(tab) },
      settled: async () => { await last; await Promise.resolve(); await Promise.resolve() },
    }
  }

  const outcomes = ["acknowledged", "rejected late and dismissed", "left unconfirmed and discarded", "typed over instead of sent"] as const
  type Outcome = (typeof outcomes)[number]

  function handOn(tab: Tab, index: number, outcome: Outcome) {
    const state = () => tab.getState()
    expect(state().getDraft("chat-x")?.text).toBe(textFor(index - 1))
    expect(state().getAttachmentDrafts("chat-x")).toEqual([fileFor(index - 1)])
    if (outcome !== "typed over instead of sent") {
      const sendId = state().beginSend("chat-x", { text: textFor(index - 1), attachments: [fileFor(index - 1)], projectId: "project-1" })
      state().clearAttachmentDrafts("chat-x")
      if (outcome === "acknowledged") state().settleSend("chat-x", sendId, { kind: "sent" })
      if (outcome === "left unconfirmed and discarded") {
        state().settleSend("chat-x", sendId, { kind: "unknown" })
        state().dismissSend("chat-x", sendId)
      }
      if (outcome === "rejected late and dismissed") {
        state().setDraft("chat-x", textFor(index))
        state().setAttachmentDrafts("chat-x", [fileFor(index)])
        state().settleSend("chat-x", sendId, { kind: "failed", message: "rejected" })
        state().dismissSend("chat-x", sendId)
        return
      }
    }
    state().setDraft("chat-x", textFor(index))
    state().setAttachmentDrafts("chat-x", [fileFor(index)])
  }

  function tabIdsIn(raw: string): ReadonlySet<string> {
    return new Set(raw.match(/tab-[a-z0-9]+/g) ?? [])
  }

  for (const outcome of outcomes) {
    test(`regression: forty short-lived tabs that inherit, hand on a draft ${outcome}, and close keep storage the same size, while a stale tab left open since the start and an independent draft are unaffected`, async () => {
      const shared = makeFakeStoragePort()
      const tabs = presence()
      const open = (tab: string): Tab => createChatInputStore(shared, tab, tabs)
      const stale = open("tab-stale")
      stale.getState().setDraft("chat-x", textFor(0))
      stale.getState().setAttachmentDrafts("chat-x", [fileFor(0)])
      const keeper = open("tab-keeper")
      keeper.getState().setDraft("chat-y", B_TEXT)
      keeper.getState().setAttachmentDrafts("chat-y", [FILE])
      let previous = "tab-stale"
      const sizes = new Map<number, number>()
      for (let index = 1; index <= 40; index += 1) {
        const current = `tab-t${pad(index)}`
        const tab = open(current)
        await tabs.settled()
        handOn(tab, index, outcome)
        if (previous !== "tab-stale") tabs.close(previous)
        previous = current
        if (index === 10 || index === 40) {
          open(`tab-probe${pad(index)}`)
          tabs.close(`tab-probe${pad(index)}`)
          await tabs.settled()
          sizes.set(index, (shared.getItem(CHAT_INPUT_STORAGE_KEY) ?? "").length)
        }
      }
      const raw = shared.getItem(CHAT_INPUT_STORAGE_KEY) ?? ""
      expect(sizes.get(40)).toBe(sizes.get(10))
      expect([...tabIdsIn(raw)].filter((id) => !["tab-stale", "tab-keeper", previous, "tab-probe040"].includes(id))).toEqual([])
      for (let index = 0; index < 40; index += 1) {
        expect(raw).not.toContain(textFor(index))
        expect(raw).not.toContain(fileFor(index).id)
      }
      void keeper.persist.rehydrate()
      expect(keeper.getState().getDraft("chat-y")?.text).toBe(B_TEXT)
      expect(keeper.getState().getAttachmentDrafts("chat-y")).toEqual([FILE])
      const later = open("tab-later")
      expect(later.getState().getDraft("chat-x")?.text).toBe(textFor(40))
      expect(later.getState().getAttachmentDrafts("chat-x")).toEqual([fileFor(40)])
      expect(later.getState().getDraft("chat-y")?.text).toBe(B_TEXT)
      expect(later.getState().otherDrafts["chat-x"] ?? []).toEqual([])
      void stale.persist.rehydrate()
      void stale.persist.rehydrate()
      const final = shared.getItem(CHAT_INPUT_STORAGE_KEY) ?? ""
      if (outcome === "typed over instead of sent") {
        expect(stale.getState().getDraft("chat-x")?.text).toBe(textFor(0))
        expect(final.split(textFor(0)).length - 1).toBe(1)
      } else {
        expect(stale.getState().getDraft("chat-x")).toBeNull()
        expect(stale.getState().getAttachmentDrafts("chat-x")).toEqual([])
        expect(final).not.toContain(textFor(0))
        expect(final).not.toContain(fileFor(0).id)
      }
      for (let index = 1; index < 40; index += 1) expect(final).not.toContain(textFor(index))
    })
  }

  test("a stale tab the browser wrongly reports as closed still does not bring back the draft a newer tab inherited and sent, and keeps its own draft of another chat", async () => {
    const shared = makeFakeStoragePort()
    const tabs = presence((open) => new Set([...open].filter((tab) => tab === "tab-2")))
    const first = createChatInputStore(shared, "tab-1", tabs)
    first.getState().setDraft("chat-x", textFor(0))
    first.getState().setAttachmentDrafts("chat-x", [fileFor(0)])
    first.getState().setDraft("chat-y", B_TEXT)
    const second = createChatInputStore(shared, "tab-2", tabs)
    await tabs.settled()
    const sendId = second.getState().beginSend("chat-x", { text: textFor(0), attachments: [fileFor(0)], projectId: "project-1" })
    second.getState().clearAttachmentDrafts("chat-x")
    second.getState().settleSend("chat-x", sendId, { kind: "sent" })
    createChatInputStore(shared, "tab-3", tabs)
    await tabs.settled()
    void first.persist.rehydrate()
    expect(first.getState().getDraft("chat-x")).toBeNull()
    expect(first.getState().getAttachmentDrafts("chat-x")).toEqual([])
    const raw = shared.getItem(CHAT_INPUT_STORAGE_KEY) ?? ""
    expect(raw).not.toContain(textFor(0))
    expect(raw).not.toContain(fileFor(0).id)
    expect(createChatInputStore(shared, "tab-4", tabs).getState().getDraft("chat-y")?.text).toBe(B_TEXT)
  })
})
