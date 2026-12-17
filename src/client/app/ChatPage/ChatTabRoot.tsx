import { createContext, use, type ReactNode } from "react"
import type { DomPort } from "../../ports/domPort"
import type { TimerPort } from "../../ports/timerPort"
import { ChatTabScopedStore } from "../../stores/chatTabScopedStore"
import { useKannaState, type KannaState } from "../useKannaState"

const ChatTabStateContext = createContext<KannaState | null>(null)
const ChatTabPaneContext = createContext<string | null>(null)

export function useChatTabPaneId(): string | null {
  return use(ChatTabPaneContext)
}

export function useChatTabState(): KannaState {
  const state = use(ChatTabStateContext)
  if (!state) {
    throw new Error("useChatTabState must be used inside a ChatTabRoot")
  }
  return state
}

export interface ChatTabRootProps {
  chatId: string | null
  paneId?: string | null
  timer?: TimerPort
  dom?: DomPort
  children: ReactNode
}

export function ChatTabRoot({ chatId, paneId = null, timer, dom, children }: ChatTabRootProps) {
  const state = useKannaState(chatId, { timer, dom })

  return (
    <ChatTabStateContext.Provider value={state}>
      <ChatTabPaneContext.Provider value={paneId}>
        <ChatTabScopedStore.Provider init={undefined}>{children}</ChatTabScopedStore.Provider>
      </ChatTabPaneContext.Provider>
    </ChatTabStateContext.Provider>
  )
}
