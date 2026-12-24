import { createRef, memo, useMemo } from "react"
import type { LegendListRef } from "@legendapp/list/react"
import { MemoryRouter } from "react-router-dom"
import { create } from "zustand"
import { ChatTranscriptViewport } from "#client/app/ChatPage/ChatTranscriptViewport.tsx"
import { DEFAULT_TRANSCRIPT_ACTIONS, TranscriptActionsProvider } from "#client/app/transcriptActionsContext.tsx"
import { ThemeProvider } from "#client/hooks/useTheme.tsx"
import { ChatTabScopedStore } from "#client/stores/chatTabScopedStore.ts"
import type { HydratedTranscriptMessage } from "#shared/types.ts"
import { ShownContext, useHeldSelector } from "#e2e/research/gpu-rendering/lab/chat/shownContext.ts"

export interface ChatLabState {
  chats: Record<string, HydratedTranscriptMessage[]>
  shown: readonly string[]
  mounted: readonly string[]
  streaming: boolean
}

export const useChatLab = create<ChatLabState>()(() => ({ chats: {}, shown: [], mounted: [], streaming: false }))

const NO_MESSAGES: HydratedTranscriptMessage[] = []
const noop = () => {}
const asyncNoop = async () => {}

const LabTranscript = memo(({ chatId }: { chatId: string }) => {
  const shown = useChatLab((state) => state.shown.includes(chatId))
  const messages = useChatLab(useHeldSelector((state: ChatLabState) => state.chats[chatId] ?? NO_MESSAGES, shown))
  const streaming = useChatLab((state) => state.streaming)
  const listRef = useMemo(() => createRef<LegendListRef>(), [])
  const actions = useMemo(() => ({ ...DEFAULT_TRANSCRIPT_ACTIONS, chatId, isProcessing: streaming, runtimeStatus: streaming ? "running" : null }), [chatId, streaming])
  return (
    <ShownContext.Provider value={shown}>
      <TranscriptActionsProvider value={actions}>
        <ChatTabScopedStore.Provider init={undefined}>
          <ChatTranscriptViewport
            activeChatId={chatId}
            isShown={shown}
            listRef={listRef}
            messages={messages}
            isHistoryLoading={false}
            hasOlderHistory={false}
            loadOlderHistory={asyncNoop}
            onIsAtEndChange={noop}
            typedEmptyStateText=""
            isEmptyStateTypingComplete
            isPageFileDragActive={false}
            showEmptyState={false}
            onOpenLocalLink={asyncNoop}
          />
        </ChatTabScopedStore.Provider>
      </TranscriptActionsProvider>
    </ShownContext.Provider>
  )
})

export function ChatLab({ css }: { css: string }) {
  const mounted = useChatLab((state) => state.mounted)
  const shown = useChatLab((state) => state.shown)
  const columns = Math.ceil(Math.sqrt(shown.length))
  const rows = Math.ceil(shown.length / Math.max(1, columns))
  return (
    <MemoryRouter>
      <ThemeProvider>
        <style>{css}</style>
        <div className="fixed inset-0 bg-background">
          {mounted.map((chatId) => {
            const slot = shown.indexOf(chatId)
            const cell = Math.max(0, slot)
            return (
              <div
                key={chatId}
                data-lab-chat={chatId}
                inert={slot < 0}
                className={`absolute flex min-h-0 min-w-0 flex-col overflow-hidden ${slot < 0 ? "invisible pointer-events-none" : ""}`}
                style={{ left: `${((cell % columns) / columns) * 100}%`, top: `${(Math.floor(cell / columns) / rows) * 100}%`, width: `${100 / columns}%`, height: `${100 / rows}%` }}
              >
                <LabTranscript chatId={chatId} />
              </div>
            )
          })}
        </div>
      </ThemeProvider>
    </MemoryRouter>
  )
}
