import { beforeEach, describe, expect, test } from "vite-plus/test"
import { useChatInputStore } from "#client/stores/chatInputStore.ts"
import type { SerializedEditorState } from "lexical"


function makeLexicalState(text: string): SerializedEditorState {
  return {
    root: {
      children: [
        {
          children: [
            {
              detail: 0,
              format: 0,
              mode: "normal",
              style: "",
              text,
              type: "text",
              version: 1,
            },
          ],
          direction: "ltr",
          format: "",
          indent: 0,
          type: "paragraph",
          version: 1,
        },
      ],
      direction: "ltr",
      format: "",
      indent: 0,
      type: "root",
      version: 1,
    },
  } as unknown as SerializedEditorState
}

describe("chatInputStore", () => {
  beforeEach(() => {
    useChatInputStore.setState({
      drafts: {},
      attachmentDrafts: {},
    })
  })


  test("stores attachment drafts per chat", () => {
    useChatInputStore.getState().setAttachmentDrafts("chat-1", [
      {
        id: "attachment-1",
        kind: "image",
        displayName: "mock.png",
        absolutePath: "/tmp/project/.kanna/uploads/mock.png",
        relativePath: "./.kanna/uploads/mock.png",
        contentUrl: "/api/projects/project-1/uploads/mock.png/content",
        mimeType: "image/png",
        size: 512,
      },
    ])

    expect(useChatInputStore.getState().getAttachmentDrafts("chat-1")).toHaveLength(1)
    expect(useChatInputStore.getState().getAttachmentDrafts("chat-2")).toEqual([])
  })

  test("clears attachment drafts for a chat", () => {
    useChatInputStore.getState().setAttachmentDrafts("chat-1", [
      {
        id: "attachment-1",
        kind: "file",
        displayName: "spec.pdf",
        absolutePath: "/tmp/project/.kanna/uploads/spec.pdf",
        relativePath: "./.kanna/uploads/spec.pdf",
        contentUrl: "/api/projects/project-1/uploads/spec.pdf/content",
        mimeType: "application/pdf",
        size: 1234,
      },
    ])

    useChatInputStore.getState().clearAttachmentDrafts("chat-1")
    expect(useChatInputStore.getState().getAttachmentDrafts("chat-1")).toEqual([])
  })


  test("getDraft returns null when no draft exists", () => {
    expect(useChatInputStore.getState().getDraft("chat-no-draft")).toBeNull()
  })

  test("setDraft with a plain string stores a DraftEntry with text", () => {
    useChatInputStore.getState().setDraft("chat-1", "hello world")
    const draft = useChatInputStore.getState().getDraft("chat-1")
    expect(draft).not.toBeNull()
    expect(draft?.text).toBe("hello world")
    expect(draft?.lexicalState).toBeUndefined()
  })

  test("setDraft with an empty string removes the draft", () => {
    useChatInputStore.getState().setDraft("chat-1", "some text")
    useChatInputStore.getState().setDraft("chat-1", "")
    expect(useChatInputStore.getState().getDraft("chat-1")).toBeNull()
  })

  test("setDraft with SerializedEditorState stores lexicalState + text", () => {
    const state = makeLexicalState("Hello Lexical")
    useChatInputStore.getState().setDraft("chat-1", state, "Hello Lexical")

    const draft = useChatInputStore.getState().getDraft("chat-1")
    expect(draft).not.toBeNull()
    expect(draft?.text).toBe("Hello Lexical")
    expect(draft?.lexicalState).toBe(state)
  })

  test("clearDraft removes the stored draft", () => {
    useChatInputStore.getState().setDraft("chat-1", "some text")
    useChatInputStore.getState().clearDraft("chat-1")
    expect(useChatInputStore.getState().getDraft("chat-1")).toBeNull()
  })

  test("getDraft on a different chatId returns null (drafts are isolated)", () => {
    useChatInputStore.getState().setDraft("chat-1", "draft for chat 1")
    expect(useChatInputStore.getState().getDraft("chat-2")).toBeNull()
  })


  test("legacy string draft (from localStorage) is normalized to { text } by getDraft", () => {
    useChatInputStore.setState({
      drafts: { "legacy-chat": "legacy plain text" as unknown as import("#client/stores/chatInputStore.ts").DraftEntry },
    })

    const draft = useChatInputStore.getState().getDraft("legacy-chat")
    expect(draft).not.toBeNull()
    expect(draft?.text).toBe("legacy plain text")
    expect(draft?.lexicalState).toBeUndefined()
  })

  test("legacy empty string draft normalizes to null", () => {
    useChatInputStore.setState({
      drafts: { "legacy-chat": "" as unknown as import("#client/stores/chatInputStore.ts").DraftEntry },
    })

    expect(useChatInputStore.getState().getDraft("legacy-chat")).toBeNull()
  })
})


describe("held sends", () => {
  const owner = "chat-held"
  const file = (name: string) => ({ id: name, kind: "file" as const, displayName: name, absolutePath: `/p/${name}`, relativePath: `./${name}`, contentUrl: `/c/${name}`, mimeType: "text/plain", size: 1 })

  beforeEach(() => {
    useChatInputStore.setState({ drafts: {}, attachmentDrafts: {}, sends: {}, revisions: {}, composerTexts: {}, restorations: {}, composerFiles: {} })
  })

  function unconfirmedA(): string {
    const store = useChatInputStore.getState()
    const sendId = store.beginSend(owner, { text: "A", attachments: [file("a.png")], projectId: null })
    store.settleSend(owner, sendId, { kind: "unknown" })
    return sendId
  }

  test("Restore never overwrites a message typed in the composer meanwhile, even when called without the disabled button", () => {
    const sendId = unconfirmedA()
    const store = useChatInputStore.getState()
    store.noteComposerText(owner, "B")
    store.setDraft(owner, makeLexicalState("B"), "B")
    store.restoreSend(owner, sendId)
    const after = useChatInputStore.getState()
    expect(after.getDraft(owner)?.text).toBe("B")
    expect(after.sends[owner]?.map((send) => send.sendId)).toEqual([sendId])
  })

  test("Restore never replaces files attached or still uploading in the composer", () => {
    const sendId = unconfirmedA()
    const store = useChatInputStore.getState()
    store.noteComposerAttachments(owner, 1)
    store.restoreSend(owner, sendId)
    const after = useChatInputStore.getState()
    expect(after.getAttachmentDrafts(owner)).toEqual([])
    expect(after.sends[owner]?.map((send) => send.sendId)).toEqual([sendId])
  })

  test("Restore into an empty composer brings back the message with only its own files", () => {
    const sendId = unconfirmedA()
    useChatInputStore.getState().restoreSend(owner, sendId)
    const after = useChatInputStore.getState()
    expect(after.getDraft(owner)?.text).toBe("A")
    expect(after.getAttachmentDrafts(owner).map((attachment) => attachment.displayName)).toEqual(["a.png"])
    expect(after.sends[owner]).toBeUndefined()
  })

  test("a failure that lands after a message was typed keeps that message and holds the failed one apart", () => {
    const store = useChatInputStore.getState()
    const sendId = store.beginSend(owner, { text: "A", attachments: [], projectId: null })
    store.setDraft(owner, "B")
    store.settleSend(owner, sendId, { kind: "failed", message: "refused" })
    const after = useChatInputStore.getState()
    expect(after.getDraft(owner)?.text).toBe("B")
    expect(after.sends[owner]?.[0]?.status).toBe("failed")
  })
})
