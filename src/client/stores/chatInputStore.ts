import { create } from "zustand"
import { createJSONStorage, persist } from "zustand/middleware"
import type { SerializedEditorState } from "lexical"
import type { UploadedAttachment } from "#shared/types.ts"
import { omitKey } from "#client/lib/recordOps.ts"
import { generateUUID } from "#client/lib/utils.ts"
import { localStorageAdapter } from "#client/adapters/storage.adapter.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import type { StoragePort } from "#client/ports/storagePort.ts"
import { inertTabPresence, type TabPresencePort } from "#client/ports/tabPresencePort.ts"
import { browserTabPresence } from "#client/adapters/tabPresence.adapter.ts"
import { runDetached } from "#client/lib/runDetached.ts"
import { mergingOwnerStorage } from "#client/stores/chatInputStorage.ts"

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
  readonly draftVersion?: string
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
  readonly version: string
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
  draftVersions: Readonly<Record<string, string>>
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

type Patch = Partial<Pick<ChatInputState, "drafts" | "attachmentDrafts" | "draftVersions" | "sends" | "revisions" | "composerTexts" | "restorations" | "otherDrafts">>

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

function versionsFor(state: Pick<ChatInputState, "draftVersions">, owner: string, holds: boolean, version: string | undefined): Readonly<Record<string, string>> {
  if (!holds) return omitKey(state.draftVersions, owner)
  return { ...state.draftVersions, [owner]: version ?? state.draftVersions[owner] ?? generateUUID() }
}

function intoComposer(state: ChatInputState, owner: string, message: Restorable, version: string = generateUUID()): Patch {
  const draft: DraftEntry = message.lexicalState ? { text: message.text, lexicalState: message.lexicalState } : { text: message.text }
  return {
    drafts: message.text ? { ...state.drafts, [owner]: draft } : omitKey(state.drafts, owner),
    attachmentDrafts: message.attachments.length === 0 ? omitKey(state.attachmentDrafts, owner) : { ...state.attachmentDrafts, [owner]: [...message.attachments] },
    draftVersions: versionsFor(state, owner, message.text.length > 0 || message.attachments.length > 0, version),
    revisions: { ...state.revisions, [owner]: (state.revisions[owner] ?? 0) + 1 },
    composerTexts: { ...state.composerTexts, [owner]: message.text },
    restorations: { ...state.restorations, [owner]: (state.restorations[owner] ?? 0) + 1 },
  }
}

function withoutDraftText(state: ChatInputState, owner: string): Patch {
  return { drafts: omitKey(state.drafts, owner), draftVersions: versionsFor(state, owner, (state.attachmentDrafts[owner]?.length ?? 0) > 0, undefined) }
}

function withoutDraftFiles(state: ChatInputState, owner: string): Patch {
  return { attachmentDrafts: omitKey(state.attachmentDrafts, owner), draftVersions: versionsFor(state, owner, normalizeDraft(state.drafts[owner]) !== null, undefined) }
}

function sameFileIds(before: readonly UploadedAttachment[], after: readonly UploadedAttachment[]): boolean {
  return before.length === after.length && before.every((attachment, index) => attachment.id === after[index]?.id)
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
  const textLeft = draft !== null && draft.text !== snapshot.text
  return {
    drafts: textLeft ? state.drafts : omitKey(state.drafts, owner),
    attachmentDrafts: files.length === 0 ? omitKey(state.attachmentDrafts, owner) : { ...state.attachmentDrafts, [owner]: files },
    draftVersions: versionsFor(state, owner, textLeft || files.length > 0, undefined),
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

export function createChatInputStore(storage: StoragePort = localStorageAdapter, tab: string = generateUUID(), presence: TabPresencePort = inertTabPresence) {
  let reportSaved: (saved: boolean) => void = () => {}
  let goneOwners: readonly string[] = []
  let clearGoneComposers: () => void = () => {}
  const persisted = mergingOwnerStorage(storage, CHAT_INPUT_STORAGE_KEY, tab, (saved) => reportSaved(saved), (owners) => {
    goneOwners = [...goneOwners, ...owners]
  })
  presence.join(tab, () => persisted.leave())
  runDetached("chat input closed tab prune", presence.live().then((liveTabs) => {
    if (liveTabs !== null) persisted.prune(liveTabs)
  }))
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
      draftVersions: {},
      sends: {},
      revisions: {},
      composerTexts: {},
      restorations: {},
      composerFiles: {},
      otherDrafts: {},
      draftsUnsaved: false,

      setDraft: (chatId, valueOrState, text) =>
        set((state) => {
          const plainText = typeof valueOrState === "string" ? valueOrState : text ?? ""
          if (!plainText) return withoutDraftText(state, chatId)
          const entry: PersistedDraft = typeof valueOrState === "string" ? { text: plainText } : { text: plainText, lexicalState: valueOrState }
          const edited = normalizeDraft(state.drafts[chatId])?.text !== plainText
          return { drafts: { ...state.drafts, [chatId]: entry }, draftVersions: versionsFor(state, chatId, true, edited ? generateUUID() : undefined) }
        }),

      clearDraft: (chatId) => set((state) => withoutDraftText(state, chatId)),

      getDraft: (chatId) => normalizeDraft(get().drafts[chatId]),

      setAttachmentDrafts: (chatId, attachments) =>
        set((state) => {
          if (attachments.length === 0) return withoutDraftFiles(state, chatId)
          const edited = !sameFileIds(state.attachmentDrafts[chatId] ?? [], attachments)
          return {
            attachmentDrafts: { ...state.attachmentDrafts, [chatId]: attachments },
            draftVersions: versionsFor(state, chatId, true, edited ? generateUUID() : undefined),
          }
        }),

      clearAttachmentDrafts: (chatId) => set((state) => withoutDraftFiles(state, chatId)),

      getAttachmentDrafts: (chatId) => get().attachmentDrafts[chatId] ?? [],

      forgetChats: (chatIds) =>
        set((state) => {
          const kept = <T,>(record: Readonly<Record<string, T>>) => Object.fromEntries(Object.entries(record).filter(([chatId]) => !chatIds.includes(chatId)))
          persisted.forget(chatIds)
          return { drafts: kept(state.drafts), attachmentDrafts: kept(state.attachmentDrafts), draftVersions: kept(state.draftVersions), sends: kept(state.sends), otherDrafts: kept(state.otherDrafts) }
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
          const draftVersion = state.draftVersions[owner]
          const send: HeldSend = { ...snapshot, sendId, revision, status: "pending", error: null, ...(draftVersion === undefined ? {} : { draftVersion }) }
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
        set((current) => ({ ...intoComposer(current, owner, other, other.version), ...withoutOther(current, owner, slot) }))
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
      partialize: (state) => ({ drafts: state.drafts, attachmentDrafts: state.attachmentDrafts, draftVersions: state.draftVersions, sends: state.sends }),
      onRehydrateStorage: () => () => clearGoneComposers(),
    },
  ),
  )
}

export const useChatInputStore = createChatInputStore(localStorageAdapter, generateUUID(), browserTabPresence)

export function followChatInputStorage(dom: DomPort, store: Pick<typeof useChatInputStore, "persist"> = useChatInputStore): () => void {
  return dom.addWindowListener("storage", (event) => {
    if (event.key !== null && event.key !== CHAT_INPUT_STORAGE_KEY) return
    runDetached("chat input storage follow", Promise.resolve(store.persist.rehydrate()))
  })
}
