import { create } from "zustand"
import { createJSONStorage, persist } from "zustand/middleware"
import type { SerializedEditorState } from "lexical"
import type { UploadedAttachment } from "../../shared/types"
import { omitKey } from "../lib/recordOps"
import { generateUUID } from "../lib/utils"
import { localStorageAdapter } from "../adapters/storage.adapter"
import type { DomPort } from "../ports/domPort"
import type { StoragePort } from "../ports/storagePort"
import { runDetached } from "../lib/runDetached"
import { mergingOwnerStorage } from "./chatInputStorage"

export const CHAT_INPUT_STORAGE_KEY = "chat-input-drafts"
export const UNSAVED_DRAFT_NOTICE = "This browser would not save the draft, so a reload here would lose it. Copy it somewhere safe."


export interface DraftEntry {
  text: string
  lexicalState?: SerializedEditorState
}

type PersistedDraft = DraftEntry | string

export type HeldSendStatus = "pending" | "failed" | "unconfirmed"

export interface HeldSend {
  readonly sendId: string
  readonly text: string
  readonly lexicalState?: SerializedEditorState
  readonly attachments: readonly UploadedAttachment[]
  readonly revision: number
  readonly projectId?: string | null
  readonly status: HeldSendStatus
  readonly error: string | null
}

export interface SendSnapshot {
  readonly text: string
  readonly lexicalState?: SerializedEditorState
  readonly attachments: readonly UploadedAttachment[]
  readonly projectId: string | null
}

export interface OtherDraft {
  readonly slot: string
  readonly text: string
  readonly lexicalState?: SerializedEditorState
  readonly attachments: readonly UploadedAttachment[]
}

export type SendOutcome =
  | { readonly kind: "sent" }
  | { readonly kind: "failed"; readonly message: string }
  | { readonly kind: "unknown" }

const NO_SENDS: readonly HeldSend[] = []
const EMPTY_MESSAGE = { text: "", attachments: [] }

function normalizeDraft(value: PersistedDraft | undefined): DraftEntry | null {
  if (value === undefined) return null
  if (typeof value === "string") {
    return value ? { text: value } : null
  }
  return value.text || value.lexicalState ? value : null
}


interface ChatInputState {
  drafts: Record<string, PersistedDraft>
  attachmentDrafts: Record<string, UploadedAttachment[]>
  sends: Readonly<Record<string, readonly HeldSend[]>>
  revisions: Readonly<Record<string, number>>
  composerTexts: Readonly<Record<string, string>>
  restorations: Readonly<Record<string, number>>
  composerFiles: Readonly<Record<string, number>>
  otherDrafts: Readonly<Record<string, readonly OtherDraft[]>>
  draftsUnsaved: boolean

  setDraft: (chatId: string, valueOrState: SerializedEditorState | string, text?: string) => void

  clearDraft: (chatId: string) => void

  getDraft: (chatId: string) => DraftEntry | null

  setAttachmentDrafts: (chatId: string, attachments: UploadedAttachment[]) => void
  clearAttachmentDrafts: (chatId: string) => void
  getAttachmentDrafts: (chatId: string) => UploadedAttachment[]
  forgetChats: (chatIds: readonly string[]) => void

  noteComposerText: (owner: string, text: string) => void
  noteAttachmentEdit: (owner: string) => void
  noteComposerAttachments: (owner: string, count: number) => void
  beginSend: (owner: string, snapshot: SendSnapshot) => string
  settleSend: (owner: string, sendId: string, outcome: SendOutcome) => void
  restoreSend: (owner: string, sendId: string) => void
  dismissSend: (owner: string, sendId: string) => void
  confirmDelivered: (owner: string, sendId: string) => void
  openOtherDraft: (owner: string, slot: string) => void
  discardOtherDraft: (owner: string, slot: string) => void
}

type Patch = Partial<Pick<ChatInputState, "drafts" | "attachmentDrafts" | "sends" | "revisions" | "composerTexts" | "restorations" | "otherDrafts">>

type ComposerView = Pick<ChatInputState, "drafts" | "attachmentDrafts" | "composerTexts" | "composerFiles">

export function composerHoldsMessage(state: ComposerView, owner: string): boolean {
  return normalizeDraft(state.drafts[owner]) !== null
    || (state.composerTexts[owner] ?? "").trim().length > 0
    || (state.attachmentDrafts[owner]?.length ?? 0) > 0
    || (state.composerFiles[owner] ?? 0) > 0
}

function withoutSend(state: ChatInputState, owner: string, sendId: string): Readonly<Record<string, readonly HeldSend[]>> {
  const rest = (state.sends[owner] ?? NO_SENDS).filter((send) => send.sendId !== sendId)
  return rest.length === 0 ? omitKey(state.sends, owner) : { ...state.sends, [owner]: rest }
}

type Restorable = Pick<HeldSend, "text" | "lexicalState" | "attachments">

function intoComposer(state: ChatInputState, owner: string, message: Restorable): Patch {
  const draft: DraftEntry = message.lexicalState ? { text: message.text, lexicalState: message.lexicalState } : { text: message.text }
  return {
    drafts: message.text ? { ...state.drafts, [owner]: draft } : omitKey(state.drafts, owner),
    attachmentDrafts: message.attachments.length === 0 ? omitKey(state.attachmentDrafts, owner) : { ...state.attachmentDrafts, [owner]: [...message.attachments] },
    revisions: { ...state.revisions, [owner]: (state.revisions[owner] ?? 0) + 1 },
    composerTexts: { ...state.composerTexts, [owner]: message.text },
    restorations: { ...state.restorations, [owner]: (state.restorations[owner] ?? 0) + 1 },
  }
}

function restored(state: ChatInputState, owner: string, send: HeldSend): Patch {
  return { ...intoComposer(state, owner, send), sends: withoutSend(state, owner, send.sendId) }
}

function withoutOther(state: ChatInputState, owner: string, slot: string): Patch {
  const rest = (state.otherDrafts[owner] ?? []).filter((draft) => draft.slot !== slot)
  return { otherDrafts: rest.length === 0 ? omitKey(state.otherDrafts, owner) : { ...state.otherDrafts, [owner]: rest } }
}

function versionLeftAfterSend(state: ChatInputState, owner: string, snapshot: SendSnapshot): Patch {
  const draft = normalizeDraft(state.drafts[owner])
  const sentFiles = new Set(snapshot.attachments.map((attachment) => attachment.id))
  const files = (state.attachmentDrafts[owner] ?? []).filter((attachment) => !sentFiles.has(attachment.id))
  return {
    drafts: draft === null || draft.text === snapshot.text ? omitKey(state.drafts, owner) : state.drafts,
    attachmentDrafts: files.length === 0 ? omitKey(state.attachmentDrafts, owner) : { ...state.attachmentDrafts, [owner]: files },
  }
}

function replaced(state: ChatInputState, owner: string, send: HeldSend): Patch {
  return { sends: { ...state.sends, [owner]: (state.sends[owner] ?? NO_SENDS).map((held) => (held.sendId === send.sendId ? send : held)) } }
}

function settled(state: ChatInputState, owner: string, sendId: string, outcome: SendOutcome): Patch {
  const send = (state.sends[owner] ?? NO_SENDS).find((held) => held.sendId === sendId)
  if (send === undefined || send.status !== "pending") return {}
  if (outcome.kind === "sent") return { sends: withoutSend(state, owner, sendId) }
  if (outcome.kind === "unknown") return replaced(state, owner, { ...send, status: "unconfirmed", error: null })
  const untouched = (state.revisions[owner] ?? 0) === send.revision && !composerHoldsMessage(state, owner) && (state.otherDrafts[owner]?.length ?? 0) === 0
  if (untouched) return restored(state, owner, send)
  return replaced(state, owner, { ...send, status: "failed", error: outcome.message })
}

export function heldSendsOf(state: Pick<ChatInputState, "sends">, owner: string): readonly HeldSend[] {
  return state.sends[owner] ?? NO_SENDS
}

export function belongsToProject(send: HeldSend, projectId: string | null): boolean {
  const sentFrom = send.projectId ?? null
  return sentFrom === null || sentFrom === projectId
}

export function createChatInputStore(storage: StoragePort = localStorageAdapter, tab: string = generateUUID()) {
  let reportSaved: (saved: boolean) => void = () => {}
  let goneOwners: readonly string[] = []
  let clearGoneComposers: () => void = () => {}
  const persisted = mergingOwnerStorage(storage, CHAT_INPUT_STORAGE_KEY, tab, (saved) => reportSaved(saved), (owners) => {
    goneOwners = [...goneOwners, ...owners]
  })
  return create<ChatInputState>()(
  persist(
    (set, get, api) => {
    reportSaved = (saved) => {
      if (get().draftsUnsaved === !saved) return
      set({ draftsUnsaved: !saved })
    }
    clearGoneComposers = () => {
      const owners = goneOwners
      goneOwners = []
      if (owners.length > 0) set((state) => owners.reduce<ChatInputState>((next, owner) => ({ ...next, ...intoComposer(next, owner, EMPTY_MESSAGE) }), state))
    }
    const readStorage = () => runDetached("chat input storage read", Promise.resolve(api.persist.rehydrate()))
    return {
      drafts: {},
      attachmentDrafts: {},
      sends: {},
      revisions: {},
      composerTexts: {},
      restorations: {},
      composerFiles: {},
      otherDrafts: {},
      draftsUnsaved: false,

      setDraft: (chatId, valueOrState, text) =>
        set((state) => {
          let entry: PersistedDraft

          if (typeof valueOrState === "string") {
            if (!valueOrState) {
              return { drafts: omitKey(state.drafts, chatId) }
            }
            entry = { text: valueOrState }
          } else {
            const plainText = text ?? ""
            if (!plainText) {
              return { drafts: omitKey(state.drafts, chatId) }
            }
            entry = { text: plainText, lexicalState: valueOrState }
          }

          return { drafts: { ...state.drafts, [chatId]: entry } }
        }),

      clearDraft: (chatId) =>
        set((state) => {
          return { drafts: omitKey(state.drafts, chatId) }
        }),

      getDraft: (chatId) => normalizeDraft(get().drafts[chatId]),

      setAttachmentDrafts: (chatId, attachments) =>
        set((state) => {
          if (attachments.length === 0) {
            return { attachmentDrafts: omitKey(state.attachmentDrafts, chatId) }
          }
          return {
            attachmentDrafts: {
              ...state.attachmentDrafts,
              [chatId]: attachments,
            },
          }
        }),

      clearAttachmentDrafts: (chatId) =>
        set((state) => {
          return { attachmentDrafts: omitKey(state.attachmentDrafts, chatId) }
        }),

      getAttachmentDrafts: (chatId) => get().attachmentDrafts[chatId] ?? [],

      forgetChats: (chatIds) =>
        set((state) => {
          const kept = <T,>(record: Readonly<Record<string, T>>) => Object.fromEntries(Object.entries(record).filter(([chatId]) => !chatIds.includes(chatId)))
          persisted.forget(chatIds)
          return { drafts: kept(state.drafts), attachmentDrafts: kept(state.attachmentDrafts), sends: kept(state.sends), otherDrafts: kept(state.otherDrafts) }
        }),

      noteComposerText: (owner, text) =>
        set((state) => {
          if ((state.composerTexts[owner] ?? "") === text) return state
          return {
            composerTexts: { ...state.composerTexts, [owner]: text },
            revisions: { ...state.revisions, [owner]: (state.revisions[owner] ?? 0) + 1 },
          }
        }),

      noteAttachmentEdit: (owner) =>
        set((state) => ({ revisions: { ...state.revisions, [owner]: (state.revisions[owner] ?? 0) + 1 } })),

      noteComposerAttachments: (owner, count) =>
        set((state) => {
          if ((state.composerFiles[owner] ?? 0) === count) return state
          return { composerFiles: count === 0 ? omitKey(state.composerFiles, owner) : { ...state.composerFiles, [owner]: count } }
        }),

      beginSend: (owner, snapshot) => {
        const sendId = generateUUID()
        set((state) => {
          const revision = (state.revisions[owner] ?? 0) + 1
          const send: HeldSend = { ...snapshot, sendId, revision, status: "pending", error: null }
          return {
            ...versionLeftAfterSend(state, owner, snapshot),
            sends: { ...state.sends, [owner]: [...(state.sends[owner] ?? NO_SENDS), send] },
            revisions: { ...state.revisions, [owner]: revision },
            composerTexts: { ...state.composerTexts, [owner]: "" },
          }
        })
        return sendId
      },

      settleSend: (owner, sendId, outcome) => {
        readStorage()
        set((state) => settled(state, owner, sendId, outcome))
      },

      restoreSend: (owner, sendId) => {
        readStorage()
        set((state) => {
          const send = (state.sends[owner] ?? NO_SENDS).find((held) => held.sendId === sendId)
          if (send === undefined || send.status === "pending" || composerHoldsMessage(state, owner)) return state
          return restored(state, owner, send)
        })
      },

      dismissSend: (owner, sendId) => set((state) => ({ sends: withoutSend(state, owner, sendId) })),

      confirmDelivered: (owner, sendId) =>
        set((state) => {
          const send = (state.sends[owner] ?? NO_SENDS).find((held) => held.sendId === sendId)
          if (send === undefined || send.status !== "unconfirmed") return state
          return { sends: withoutSend(state, owner, sendId) }
        }),

      openOtherDraft: (owner, slot) => {
        const state = get()
        const other = (state.otherDrafts[owner] ?? []).find((draft) => draft.slot === slot)
        if (other === undefined || composerHoldsMessage(state, owner) || !persisted.claim(owner, slot)) return
        set((current) => ({ ...intoComposer(current, owner, other), ...withoutOther(current, owner, slot) }))
      },

      discardOtherDraft: (owner, slot) => {
        if (persisted.discard(owner, slot)) set((state) => withoutOther(state, owner, slot))
        readStorage()
      },
    }
    },
    {
      name: CHAT_INPUT_STORAGE_KEY,
      storage: createJSONStorage(() => persisted),
      partialize: (state) => ({ drafts: state.drafts, attachmentDrafts: state.attachmentDrafts, sends: state.sends }),
      onRehydrateStorage: () => () => clearGoneComposers(),
    },
  ),
  )
}

export const useChatInputStore = createChatInputStore()

export function followChatInputStorage(dom: DomPort, store: Pick<typeof useChatInputStore, "persist"> = useChatInputStore): () => void {
  return dom.addWindowListener("storage", (event) => {
    if (event.key !== null && event.key !== CHAT_INPUT_STORAGE_KEY) return
    runDetached("chat input storage follow", Promise.resolve(store.persist.rehydrate()))
  })
}
