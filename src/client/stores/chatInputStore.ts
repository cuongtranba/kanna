import { create } from "zustand"
import { persist } from "zustand/middleware"
import type { SerializedEditorState } from "lexical"
import type { UploadedAttachment } from "../../shared/types"
import { omitKey } from "../lib/recordOps"
import { generateUUID } from "../lib/utils"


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

export type SendOutcome =
  | { readonly kind: "sent" }
  | { readonly kind: "failed"; readonly message: string }
  | { readonly kind: "unknown" }

const NO_SENDS: readonly HeldSend[] = []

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
}

type Patch = Partial<Pick<ChatInputState, "drafts" | "attachmentDrafts" | "sends" | "revisions" | "composerTexts" | "restorations">>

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

function restored(state: ChatInputState, owner: string, send: HeldSend): Patch {
  const draft: DraftEntry = send.lexicalState ? { text: send.text, lexicalState: send.lexicalState } : { text: send.text }
  return {
    drafts: { ...state.drafts, [owner]: draft },
    attachmentDrafts: send.attachments.length === 0 ? omitKey(state.attachmentDrafts, owner) : { ...state.attachmentDrafts, [owner]: [...send.attachments] },
    sends: withoutSend(state, owner, send.sendId),
    revisions: { ...state.revisions, [owner]: (state.revisions[owner] ?? 0) + 1 },
    composerTexts: { ...state.composerTexts, [owner]: send.text },
    restorations: { ...state.restorations, [owner]: (state.restorations[owner] ?? 0) + 1 },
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
  if ((state.revisions[owner] ?? 0) === send.revision && !composerHoldsMessage(state, owner)) return restored(state, owner, send)
  return replaced(state, owner, { ...send, status: "failed", error: outcome.message })
}

function storedSends(sends: Readonly<Record<string, readonly HeldSend[]>>): Record<string, HeldSend[]> {
  return Object.fromEntries(
    Object.entries(sends).map(([owner, held]) => [owner, held.map((send): HeldSend => (send.status === "pending" ? { ...send, status: "unconfirmed" } : send))]),
  )
}

export function heldSendsOf(state: Pick<ChatInputState, "sends">, owner: string): readonly HeldSend[] {
  return state.sends[owner] ?? NO_SENDS
}

export function belongsToProject(send: HeldSend, projectId: string | null): boolean {
  const sentFrom = send.projectId ?? null
  return sentFrom === null || sentFrom === projectId
}

export const useChatInputStore = create<ChatInputState>()(
  persist(
    (set, get) => ({
      drafts: {},
      attachmentDrafts: {},
      sends: {},
      revisions: {},
      composerTexts: {},
      restorations: {},
      composerFiles: {},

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
          return { drafts: kept(state.drafts), attachmentDrafts: kept(state.attachmentDrafts), sends: kept(state.sends) }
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
            drafts: omitKey(state.drafts, owner),
            attachmentDrafts: omitKey(state.attachmentDrafts, owner),
            sends: { ...state.sends, [owner]: [...(state.sends[owner] ?? NO_SENDS), send] },
            revisions: { ...state.revisions, [owner]: revision },
            composerTexts: { ...state.composerTexts, [owner]: "" },
          }
        })
        return sendId
      },

      settleSend: (owner, sendId, outcome) => set((state) => settled(state, owner, sendId, outcome)),

      restoreSend: (owner, sendId) =>
        set((state) => {
          const send = (state.sends[owner] ?? NO_SENDS).find((held) => held.sendId === sendId)
          if (send === undefined || send.status === "pending" || composerHoldsMessage(state, owner)) return state
          return restored(state, owner, send)
        }),

      dismissSend: (owner, sendId) => set((state) => ({ sends: withoutSend(state, owner, sendId) })),

      confirmDelivered: (owner, sendId) =>
        set((state) => {
          const send = (state.sends[owner] ?? NO_SENDS).find((held) => held.sendId === sendId)
          if (send === undefined || send.status !== "unconfirmed") return state
          return { sends: withoutSend(state, owner, sendId) }
        }),
    }),
    {
      name: "chat-input-drafts",
      partialize: (state) => ({ drafts: state.drafts, attachmentDrafts: state.attachmentDrafts, sends: storedSends(state.sends) }),
    },
  ),
)
