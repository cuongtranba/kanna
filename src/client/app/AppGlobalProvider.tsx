
import { createContext, useContext, useMemo, type ReactNode } from "react"
import { useNavigate, useParams } from "react-router-dom"
import { type AppGlobalState, useAppGlobalState } from "#client/app/useAppGlobalState.ts"
import { type ChatNavigatorPort, makeChatNavigator } from "#client/app/chatNavigator.ts"
import { selectChatSlice, useChatStateStore } from "#client/stores/chatStateStore.ts"
import { useOptionalKannaSocket } from "#client/app/KannaSocketProvider.tsx"
import type { KannaSocket } from "#client/app/socket.ts"
import type { StoragePort } from "#client/ports/storagePort.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import type { TimerPort } from "#client/ports/timerPort.ts"
import type { ClipboardPort } from "#client/ports/clipboardPort.ts"
import { localStorageAdapter, sessionStorageAdapter } from "#client/adapters/storage.adapter.ts"
import { domAdapter } from "#client/adapters/dom.adapter.ts"
import { timerAdapter } from "#client/adapters/timer.adapter.ts"
import { clipboardAdapter } from "#client/adapters/clipboard.adapter.ts"


const AppGlobalContext = createContext<AppGlobalState | null>(null)


export interface AppGlobalProviderPorts {
  localStore?: StoragePort
  sessStore?: StoragePort
  dom?: DomPort
  timer?: TimerPort
  clipboard?: ClipboardPort
  socket?: KannaSocket
  chatNavigator?: ChatNavigatorPort
}


export function AppGlobalProvider({
  children,
  ports = {},
}: {
  children: ReactNode
  ports?: AppGlobalProviderPorts
}) {
  const localStore = ports.localStore ?? localStorageAdapter
  const sessStore = ports.sessStore ?? sessionStorageAdapter
  const dom = ports.dom ?? domAdapter
  const timer = ports.timer ?? timerAdapter
  const clipboard = ports.clipboard ?? clipboardAdapter

  const navigate = useNavigate()
  const defaultChatNavigator = useMemo(() => makeChatNavigator(navigate), [navigate])
  const chatNavigator = ports.chatNavigator ?? defaultChatNavigator

  const fromContext = useOptionalKannaSocket()

  const { chatId } = useParams<{ chatId: string }>()
  const activeChatId = chatId ?? null

  const runtime = useChatStateStore((state) => {
    if (!activeChatId) return null
    const { chatSnapshot } = selectChatSlice(state, activeChatId)
    if (!chatSnapshot) return null
    if (chatSnapshot.runtime.chatId !== activeChatId) return null
    return chatSnapshot.runtime
  })

  const socket = ports.socket ?? fromContext
  if (!socket) {
    throw new Error(
      "AppGlobalProvider requires a KannaSocket: mount inside KannaSocketProvider or pass ports.socket",
    )
  }

  const appGlobal = useAppGlobalState(
    socket,
    localStore,
    sessStore,
    dom,
    timer,
    clipboard,
    activeChatId,
    runtime,
    chatNavigator,
  )

  return (
    <AppGlobalContext.Provider value={appGlobal}>
      {children}
    </AppGlobalContext.Provider>
  )
}


export function useAppGlobalContext(): AppGlobalState {
  const ctx = useContext(AppGlobalContext)
  if (ctx === null) {
    throw new Error(
      "useAppGlobalContext must be called inside an AppGlobalProvider",
    )
  }
  return ctx
}
