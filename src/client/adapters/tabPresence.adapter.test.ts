import { describe, expect, test } from "vite-plus/test"
import { makeFakeStoragePort } from "#client/adapters/testing/makeFakePorts.ts"
import { tabPresenceFor, type PageLifecycle, type TabLocks } from "#client/adapters/tabPresence.adapter.ts"
import { CHAT_INPUT_STORAGE_KEY, createChatInputStore } from "#client/stores/chatInputStore.ts"
import type { UploadedAttachment } from "#shared/types.ts"

const TEXT = "A: secret plan for the rail order"
const FILE: UploadedAttachment = {
  id: "attachment-secret-a",
  kind: "file",
  displayName: "a-notes.txt",
  absolutePath: "/tmp/project/.kanna/uploads/a-notes.txt",
  relativePath: "./.kanna/uploads/a-notes.txt",
  contentUrl: "/api/projects/project-1/uploads/a-notes.txt/content",
  mimeType: "text/plain",
  size: 12,
}

function fakePage() {
  const listeners: ((event: { readonly persisted: boolean }) => void)[] = []
  const page: PageLifecycle = {
    addEventListener: (_type, listener) => {
      listeners.push(listener)
    },
  }
  return {
    presence: tabPresenceFor({ locks: undefined, page }),
    unload: () => {
      for (const listener of listeners) listener({ persisted: false })
    },
    keepInBackForwardCache: () => {
      for (const listener of listeners) listener({ persisted: true })
    },
  }
}

function fakeLocks() {
  const held = new Map<string, () => void>()
  const locks: TabLocks = {
    request: (name, callback) => {
      held.set(name, () => held.delete(name))
      return callback()
    },
    query: () => Promise.resolve({ held: [...held.keys()].map((name) => ({ name })), pending: [] }),
  }
  return { locks, crash: (tab: string) => { for (const [name, release] of held) if (name.endsWith(tab)) release() } }
}

function tabIdsIn(raw: string): string[] {
  return [...new Set(raw.match(/tab-[a-z0-9]+/g) ?? [])].sort()
}

function copiesIn(raw: string, needle: string): number {
  return raw.split(needle).length - 1
}

describe("tab presence without Web Locks", () => {
  for (const pause of ["stops responding", "is kept in the back/forward cache"] as const) {
    test(`regression: a tab that ${pause} is never taken for closed, so after a newer tab inherits its unsent draft A and types C over it, A comes back exactly once, sends once, and the other chat's B and the newer C are kept`, async () => {
      const shared = makeFakeStoragePort()
      const stuckPage = fakePage()
      const stuck = createChatInputStore(shared, "tab-stuck", stuckPage.presence)
      stuck.getState().setDraft("chat-b", "B: the other chat")
      stuck.getState().setDraft("chat-a", TEXT)
      if (pause === "is kept in the back/forward cache") stuckPage.keepInBackForwardCache()
      const newerPage = fakePage()
      const newer = createChatInputStore(shared, "tab-newer", newerPage.presence)
      expect(newer.getState().getDraft("chat-a")?.text).toBe(TEXT)
      expect(await newerPage.presence.live()).toBeNull()
      newer.getState().setDraft("chat-a", "C: typed over A")
      await stuck.persist.rehydrate()
      expect(stuck.getState().getDraft("chat-a")?.text).toBe(TEXT)
      expect(stuck.getState().otherDrafts["chat-a"]?.map((draft) => draft.text)).toEqual(["C: typed over A"])
      expect(stuck.getState().getDraft("chat-b")?.text).toBe("B: the other chat")
      expect(copiesIn(shared.getItem(CHAT_INPUT_STORAGE_KEY) ?? "", TEXT)).toBe(1)
      const sendId = stuck.getState().beginSend("chat-a", { text: TEXT, attachments: [], projectId: "project-1" })
      stuck.getState().settleSend("chat-a", sendId, { kind: "sent" })
      await newer.persist.rehydrate()
      expect(copiesIn(shared.getItem(CHAT_INPUT_STORAGE_KEY) ?? "", TEXT)).toBe(0)
      expect(newer.getState().otherDrafts["chat-a"] ?? []).toEqual([])
      expect(newer.getState().getDraft("chat-a")?.text).toBe("C: typed over A")
      expect(newer.getState().getDraft("chat-b")?.text).toBe("B: the other chat")
    })
  }

  test("regression: tabs that open a chat, show its draft untouched and unload leave nothing of theirs behind, so the stored drafts stay the same size, and nothing kept names the draft or its file once it is sent", async () => {
    const shared = makeFakeStoragePort()
    const store = createChatInputStore(shared, "tab-writer", fakePage().presence)
    store.getState().setDraft("chat-x", TEXT)
    store.getState().setAttachmentDrafts("chat-x", [FILE])
    let size = 0
    for (let index = 1; index <= 8; index += 1) {
      const visitor = fakePage()
      const seen = createChatInputStore(shared, `tab-v${index}`, visitor.presence)
      expect(seen.getState().getDraft("chat-x")?.text).toBe(TEXT)
      const raw = shared.getItem(CHAT_INPUT_STORAGE_KEY) ?? ""
      expect(tabIdsIn(raw)).toEqual([`tab-v${index}`, "tab-writer"])
      if (index === 1) size = raw.length
      expect(raw.length).toBe(size)
      visitor.unload()
    }
    createChatInputStore(shared, "tab-probe", fakePage().presence)
    expect(tabIdsIn(shared.getItem(CHAT_INPUT_STORAGE_KEY) ?? "")).toEqual(["tab-probe", "tab-writer"])
    expect(store.getState().getDraft("chat-x")?.text).toBe(TEXT)
    const sendId = store.getState().beginSend("chat-x", { text: TEXT, attachments: [FILE], projectId: "project-1" })
    store.getState().clearAttachmentDrafts("chat-x")
    store.getState().settleSend("chat-x", sendId, { kind: "sent" })
    const raw = shared.getItem(CHAT_INPUT_STORAGE_KEY) ?? ""
    expect(raw).not.toContain(TEXT)
    expect(raw).not.toContain(FILE.id)
  })
})

describe("tab presence with Web Locks", () => {
  test("a tab whose lock is gone without an unload, as after a crash, is no longer open, while a tab still holding its lock is", async () => {
    const { locks, crash } = fakeLocks()
    const first = tabPresenceFor({ locks, page: undefined })
    const second = tabPresenceFor({ locks, page: undefined })
    first.join("tab-first", () => {})
    second.join("tab-second", () => {})
    expect([...((await first.live()) ?? [])].sort()).toEqual(["tab-first", "tab-second"])
    crash("tab-second")
    expect([...((await first.live()) ?? [])]).toEqual(["tab-first"])
  })
})

describe("tab presence with neither Web Locks nor a page lifecycle", () => {
  test("open tabs cannot be known, so no holder is pruned and a draft another tab may still show is kept", async () => {
    const shared = makeFakeStoragePort()
    const presence = tabPresenceFor({ locks: undefined, page: undefined })
    expect(await presence.live()).toBeNull()
    const store = createChatInputStore(shared, "tab-writer", presence)
    store.getState().setDraft("chat-x", TEXT)
    createChatInputStore(shared, "tab-v1", presence)
    createChatInputStore(shared, "tab-v2", presence)
    await presence.live()
    expect(tabIdsIn(shared.getItem(CHAT_INPUT_STORAGE_KEY) ?? "")).toEqual(["tab-v1", "tab-v2", "tab-writer"])
    expect(createChatInputStore(shared, "tab-later", presence).getState().getDraft("chat-x")?.text).toBe(TEXT)
  })
})
