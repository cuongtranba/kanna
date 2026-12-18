import { describe, expect, test } from "vite-plus/test"
import { makeFakeStoragePort } from "./testing/makeFakePorts"
import { tabPresenceFor, type TabLocks } from "./tabPresence.adapter"
import { CHAT_INPUT_STORAGE_KEY, createChatInputStore } from "../stores/chatInputStore"
import type { UploadedAttachment } from "../../shared/types"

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

function browserWithoutLocks() {
  const origin = crypto.randomUUID()
  const posted: string[] = []
  const constructed: string[] = []
  return {
    posted,
    constructed,
    tab() {
      const opened: BroadcastChannel[] = []
      class TabChannel extends BroadcastChannel {
        constructor(name: string) {
          super(`${origin}:${name}`)
          constructed.push(name)
          opened.push(this)
        }
        override postMessage(message: string) {
          posted.push(message)
          super.postMessage(message)
        }
      }
      const port = tabPresenceFor({ locks: undefined, channel: TabChannel })
      let asked: Promise<ReadonlySet<string> | null> = Promise.resolve(null)
      return {
        Channel: TabChannel,
        presence: { join: (tab: string) => port.join(tab), live: () => (asked = port.live()) },
        answered: () => asked,
        close: () => {
          for (const channel of opened) channel.close()
        },
      }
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
  return { locks, release: (tab: string) => { for (const [name, release] of held) if (name.endsWith(tab)) release() } }
}

function tabIdsIn(raw: string): string[] {
  return [...new Set(raw.match(/tab-[a-z0-9]+/g) ?? [])].sort()
}

describe("tab presence without Web Locks", () => {
  test("a secure page with BroadcastChannel and no Web Locks finds the other open tabs and stops seeing a tab once it closes", async () => {
    const browser = browserWithoutLocks()
    const first = browser.tab()
    const second = browser.tab()
    first.presence.join("tab-first")
    second.presence.join("tab-second")
    expect([...((await first.presence.live()) ?? [])].sort()).toEqual(["tab-first", "tab-second"])
    second.close()
    expect([...((await first.presence.live()) ?? [])]).toEqual(["tab-first"])
    first.close()
  })

  test("regression: tabs that open a chat, show its draft untouched and close no longer leave their holders behind when the page has BroadcastChannel but no Web Locks, and nothing they announce or keep names the draft or its file", async () => {
    const shared = makeFakeStoragePort()
    const browser = browserWithoutLocks()
    const writer = browser.tab()
    const store = createChatInputStore(shared, "tab-writer", writer.presence)
    store.getState().setDraft("chat-x", TEXT)
    store.getState().setAttachmentDrafts("chat-x", [FILE])
    for (let index = 1; index <= 8; index += 1) {
      const visitor = browser.tab()
      const seen = createChatInputStore(shared, `tab-v${index}`, visitor.presence)
      expect(seen.getState().getDraft("chat-x")?.text).toBe(TEXT)
      await visitor.answered()
      await expect.poll(() => tabIdsIn(shared.getItem(CHAT_INPUT_STORAGE_KEY) ?? "")).toEqual([`tab-v${index}`, "tab-writer"])
      visitor.close()
    }
    const probe = browser.tab()
    createChatInputStore(shared, "tab-probe", probe.presence)
    await expect.poll(() => tabIdsIn(shared.getItem(CHAT_INPUT_STORAGE_KEY) ?? "")).toEqual(["tab-probe", "tab-writer"])
    expect(store.getState().getDraft("chat-x")?.text).toBe(TEXT)
    const sendId = store.getState().beginSend("chat-x", { text: TEXT, attachments: [FILE], projectId: "project-1" })
    store.getState().clearAttachmentDrafts("chat-x")
    store.getState().settleSend("chat-x", sendId, { kind: "sent" })
    const raw = shared.getItem(CHAT_INPUT_STORAGE_KEY) ?? ""
    expect(raw).not.toContain(TEXT)
    expect(raw).not.toContain(FILE.id)
    expect(browser.posted.length).toBeGreaterThan(0)
    expect(browser.posted.filter((message) => !/^(who|here:tab-[a-z0-9]+)$/.test(message))).toEqual([])
    writer.close()
    probe.close()
  })
})

describe("tab presence with Web Locks", () => {
  test("Web Locks are used when the browser has them, and no BroadcastChannel is opened or written", async () => {
    const browser = browserWithoutLocks()
    const { locks, release } = fakeLocks()
    const first = tabPresenceFor({ locks, channel: browser.tab().Channel })
    const second = tabPresenceFor({ locks, channel: browser.tab().Channel })
    first.join("tab-first")
    second.join("tab-second")
    expect([...((await first.live()) ?? [])].sort()).toEqual(["tab-first", "tab-second"])
    release("tab-second")
    expect([...((await first.live()) ?? [])]).toEqual(["tab-first"])
    expect(browser.constructed).toEqual([])
    expect(browser.posted).toEqual([])
  })
})

describe("tab presence with neither Web Locks nor BroadcastChannel", () => {
  test("open tabs cannot be known, so no holder is pruned and a draft another tab may still show is kept", async () => {
    const shared = makeFakeStoragePort()
    const presence = tabPresenceFor({ locks: undefined, channel: undefined })
    presence.join("tab-first")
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
