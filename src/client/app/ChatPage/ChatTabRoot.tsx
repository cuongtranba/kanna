import { createContext, use, useMemo, type ReactNode } from "react"
import type { DomPort } from "#client/ports/domPort.ts"
import type { TimerPort } from "#client/ports/timerPort.ts"
import { createSelectableValue } from "#client/lib/createSelectableValue.tsx"
import { ChatTabScopedStore } from "#client/stores/chatTabScopedStore.ts"
import { useKannaState, type KannaState } from "#client/app/useKannaState.ts"

const ChatTabState = createSelectableValue<KannaState>("ChatTabState")
const ChatTabPaneContext = createContext<string | null>(null)
const ChatTabActivateContext = createContext<(() => void) | null>(null)

export function useChatTabPaneId(): string | null {
  return use(ChatTabPaneContext)
}

export function useActivateChatTabPane(): (() => void) | null {
  return use(ChatTabActivateContext)
}

export function useChatTabStateStore<TSelected>(selector: (state: KannaState) => TSelected): TSelected {
  return ChatTabState.useSelected(selector)
}

export interface ChatTabRootProps {
  chatId: string | null
  isShown: boolean
  paneId?: string | null
  onActivatePane?: (paneId: string) => void
  timer?: TimerPort
  dom?: DomPort
  children: ReactNode
}

export function ChatTabRoot({ chatId, isShown, paneId = null, onActivatePane, timer, dom, children }: ChatTabRootProps) {
  const state = useKannaState(chatId, { timer, dom, isShown })
  const activate = useMemo(() => (paneId === null || !onActivatePane ? null : () => onActivatePane(paneId)), [onActivatePane, paneId])

  return (
    <ChatTabState.Provider value={state}>
      <ChatTabPaneContext.Provider value={paneId}>
        <ChatTabActivateContext.Provider value={activate}>
          <ChatTabScopedStore.Provider init={undefined}>{children}</ChatTabScopedStore.Provider>
        </ChatTabActivateContext.Provider>
      </ChatTabPaneContext.Provider>
    </ChatTabState.Provider>
  )
}
