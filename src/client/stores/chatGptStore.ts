import { create } from "zustand"
import { EMPTY_CHATGPT_OVERVIEW, type ChatGptLoginStartResult, type ChatGptOverview } from "../../shared/chatgpt/types.schema"

interface ChatGptState {
  overview: ChatGptOverview
  session: ChatGptLoginStartResult | null
  pasteShown: boolean
  callbackInput: string
  notice: string | null
  setOverview: (overview: ChatGptOverview) => void
  beginSession: (session: ChatGptLoginStartResult) => void
  showPaste: () => void
  setCallbackInput: (value: string) => void
  setNotice: (notice: string | null) => void
}

export const useChatGptStore = create<ChatGptState>()((set) => ({
  overview: EMPTY_CHATGPT_OVERVIEW,
  session: null,
  pasteShown: false,
  callbackInput: "",
  notice: null,
  setOverview: (overview) => set({ overview }),
  beginSession: (session) =>
    set((state) => ({
      session,
      overview: { ...state.overview, loginPending: true, lastLogin: null },
      pasteShown: false,
      callbackInput: "",
      notice: null,
    })),
  showPaste: () => set({ pasteShown: true }),
  setCallbackInput: (callbackInput) => set({ callbackInput }),
  setNotice: (notice) => set({ notice }),
}))

export const selectChatGptOverview = (state: ChatGptState): ChatGptOverview => state.overview
