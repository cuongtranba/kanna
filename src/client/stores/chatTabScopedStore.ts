import { createScopedStore } from "#client/lib/createScopedStore.tsx"
import type { ChatAttachment, UploadedAttachment } from "#shared/types.ts"


export interface ComposerAttachment extends UploadedAttachment {
  status: "held" | "uploading" | "uploaded" | "failed"
  previewUrl?: string
  uploadProgress?: number
  cancelUpload?: () => void
  retryUpload?: () => void
}

export function toWireAttachment(attachment: UploadedAttachment): ChatAttachment {
  return {
    id: attachment.id,
    kind: attachment.kind,
    displayName: attachment.displayName,
    absolutePath: attachment.absolutePath,
    relativePath: attachment.relativePath,
    contentUrl: attachment.contentUrl,
    mimeType: attachment.mimeType,
    size: attachment.size,
  }
}

export function toDraftAttachment(attachment: ComposerAttachment): UploadedAttachment {
  return attachment.reused === undefined
    ? toWireAttachment(attachment)
    : { ...toWireAttachment(attachment), reused: attachment.reused }
}

export interface MentionSuggestionsState {
  items: { path: string; kind: "file" | "dir" }[]
  loading: boolean
  error: string | null
}


const EMPTY_ATTACHMENTS: ComposerAttachment[] = []
const EMPTY_MENTION_ITEMS: { path: string; kind: "file" | "dir" }[] = []
const EMPTY_TOOL_GROUP_EXPANDED: Record<string, boolean> = {}


export type SessionDetailView = "conversation" | "changes" | "activity"

export interface ChatTabScopedState {
  detailView: SessionDetailView
  detailFocusPending: boolean
  setDetailView: (view: SessionDetailView) => void
  showDetailView: (view: SessionDetailView) => void
  settleDetailFocus: () => void

  headerPinned: boolean
  setHeaderPinned: (pinned: boolean) => void

  toolGroupExpanded: Record<string, boolean>
  setToolGroupExpanded: (
    updater: (current: Record<string, boolean>) => Record<string, boolean>,
  ) => void
  resetToolGroupExpanded: () => void
  toggleExpanded: (id: string) => void

  showScrollToBottom: boolean
  setShowScrollToBottom: (show: boolean) => void

  attachments: ComposerAttachment[]
  setAttachments: (
    updater: ComposerAttachment[] | ((current: ComposerAttachment[]) => ComposerAttachment[]),
  ) => void

  selectedAttachmentId: string | null
  setSelectedAttachmentId: (id: string | null) => void

  uploadError: string | null
  setUploadError: (error: string | null) => void

  currentText: string
  setCurrentText: (text: string) => void

  mentionQuery: string | null
  setMentionQuery: (query: string | null) => void

  slashQuery: string | null
  setSlashQuery: (query: string | null) => void

  mentionSuggestions: MentionSuggestionsState
  setMentionSuggestions: (state: MentionSuggestionsState) => void

  sharePopoverOpen: boolean
  setSharePopoverOpen: (open: boolean) => void
  sessionActivityOpen: boolean
  setSessionActivityOpen: (open: boolean) => void
  chatSettingsOpen: boolean
  setChatSettingsOpen: (open: boolean) => void
}


export const ChatTabScopedStore = createScopedStore<void, ChatTabScopedState>(
  "ChatTabScoped",
  () => (set) => ({
    detailView: "conversation",
    detailFocusPending: false,
    setDetailView: (view) => set({ detailView: view }),
    showDetailView: (view) => set({ detailView: view, detailFocusPending: true }),
    settleDetailFocus: () => set({ detailFocusPending: false }),

    headerPinned: true,
    setHeaderPinned: (pinned) => set({ headerPinned: pinned }),

    toolGroupExpanded: EMPTY_TOOL_GROUP_EXPANDED,
    setToolGroupExpanded: (updater) =>
      set((state) => ({ toolGroupExpanded: updater(state.toolGroupExpanded) })),
    resetToolGroupExpanded: () => set({ toolGroupExpanded: EMPTY_TOOL_GROUP_EXPANDED }),
    toggleExpanded: (id) => set((state) => ({ toolGroupExpanded: { ...state.toolGroupExpanded, [id]: !(state.toolGroupExpanded[id] ?? false) } })),

    showScrollToBottom: false,
    setShowScrollToBottom: (show) => set({ showScrollToBottom: show }),

    attachments: EMPTY_ATTACHMENTS,
    setAttachments: (updater) =>
      set((state) => ({
        attachments: typeof updater === "function" ? updater(state.attachments) : updater,
      })),

    selectedAttachmentId: null,
    setSelectedAttachmentId: (id) => set({ selectedAttachmentId: id }),

    uploadError: null,
    setUploadError: (error) => set({ uploadError: error }),

    currentText: "",
    setCurrentText: (text) => set({ currentText: text }),

    mentionQuery: null,
    setMentionQuery: (query) => set({ mentionQuery: query }),

    slashQuery: null,
    setSlashQuery: (query) => set({ slashQuery: query }),

    mentionSuggestions: { items: EMPTY_MENTION_ITEMS, loading: false, error: null },
    setMentionSuggestions: (suggState) => set({ mentionSuggestions: suggState }),

    sharePopoverOpen: false,
    setSharePopoverOpen: (open) => set({ sharePopoverOpen: open }),
    sessionActivityOpen: false,
    setSessionActivityOpen: (open) => set({ sessionActivityOpen: open }),
    chatSettingsOpen: false,
    setChatSettingsOpen: (open) => set({ chatSettingsOpen: open }),
  }),
)
