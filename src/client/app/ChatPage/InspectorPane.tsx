import { useMemo, type ComponentProps } from "react"
import { subagentRunEntriesLoader } from "#client/components/messages/subagent-run-entries-context.tsx"
import { ChangesWithoutSession } from "#client/components/chat-ui/CheckoutIdentityViews.tsx"
import { RightSidebar } from "#client/components/chat-ui/RightSidebar.tsx"
import { ActivityPanel, ArtifactsPanel, ContextPanel, Inspector, TerminalPanel, type InspectorOwner, type InspectorSection } from "#client/components/inspector/Inspector.tsx"
import { INSPECTOR_EMPTY } from "#client/components/inspector/inspectorStyle.ts"
import { checkoutPlace } from "#client/lib/checkoutOwner.ts"
import { cn } from "#client/lib/utils.ts"
import { useInspectorStore } from "#client/stores/inspectorStore.ts"
import { usePaneLayoutStore } from "#client/stores/paneLayoutStore.ts"
import type { TranscriptViewer } from "#client/stores/transcriptJumpStore.ts"
import { buildTabId, findPaneContainingTab } from "#client/lib/paneTree/index.ts"
import type { KannaState } from "#client/app/useKannaState.ts"

const EMPTY_RUNS = {}

interface InspectorPaneProps {
  shown: boolean
  state: KannaState
  rightSidebarProps: ComponentProps<typeof RightSidebar> | null
  terminals: ReadonlyArray<{ id: string; title: string }>
  onShowTerminal: (terminalId: string) => void
  onNewTerminal: () => void
  onClose: () => void
}

function NoSessionPanel() {
  return <p className={cn("pt-[14px]", INSPECTOR_EMPTY, "px-[23px]")}>Open a session to inspect it.</p>
}

export function InspectorPane({ shown, state, rightSidebarProps, terminals, onShowTerminal, onNewTerminal, onClose }: InspectorPaneProps) {
  const section = useInspectorStore((store) => store.section)
  const setSection = useInspectorStore((store) => store.setSection)
  const focusRequest = useInspectorStore((store) => store.focusRequest)
  const consumeFocus = useInspectorStore((store) => store.consumeFocus)
  const layout = usePaneLayoutStore((store) => store.layout)
  const chatId = state.activeChatId
  const checkout = rightSidebarProps?.checkout ?? null
  const socket = state.socket
  const originPaneId = useMemo(() => chatId === null ? null : findPaneContainingTab(layout.root, buildTabId({ kind: "chat", chatId }))?.pane.id ?? null, [chatId, layout])
  const viewer = useMemo<TranscriptViewer | null>(() => chatId === null ? null : { chatId, paneId: originPaneId }, [chatId, originPaneId])

  const loadRunEntries = useMemo(() => subagentRunEntriesLoader(socket), [socket])

  const owner = useMemo<InspectorOwner | null>(() => chatId === null ? null : {
    title: state.runtime?.title ?? "Session",
    checkoutLabel: checkout === null ? null : `${checkout.repoLabel} · ${checkoutPlace(checkout)}`,
  }, [chatId, checkout, state.runtime?.title])

  const snapshot = state.chatSnapshot
  const runtime = state.runtime
  const panels = useMemo<Record<InspectorSection, React.ReactNode>>(() => {
    if (chatId === null || runtime === null) {
      return {
        changes: rightSidebarProps ? <RightSidebar {...rightSidebarProps} /> : <ChangesWithoutSession />,
        terminal: <NoSessionPanel />,
        activity: <NoSessionPanel />,
        artifacts: <NoSessionPanel />,
        context: <NoSessionPanel />,
      }
    }
    return {
      changes: rightSidebarProps ? <RightSidebar {...rightSidebarProps} /> : <ChangesWithoutSession />,
      terminal: <TerminalPanel terminals={terminals} onShow={onShowTerminal} onNew={onNewTerminal} />,
      activity: (
        <ActivityPanel
          chatId={chatId}
          queuedMessages={state.queuedMessages}
          backgroundTasks={runtime.backgroundTasks}
          subagentRuns={snapshot?.subagentRuns ?? EMPTY_RUNS}
          loadRunEntries={loadRunEntries}
        />
      ),
      artifacts: viewer === null ? <NoSessionPanel /> : <ArtifactsPanel viewer={viewer} localPath={runtime.localPath} messages={state.messages} />,
      context: <ContextPanel runtime={runtime} entries={snapshot?.messages ?? []} resolvedBindings={snapshot?.resolvedBindings ?? []} />,
    }
  }, [chatId, loadRunEntries, onNewTerminal, onShowTerminal, rightSidebarProps, runtime, snapshot, state.messages, state.queuedMessages, terminals, viewer])

  return <Inspector shown={shown} owner={owner} section={section} onSectionChange={setSection} onClose={onClose} panels={panels} focusRequest={focusRequest} onFocusRequestHandled={consumeFocus} />
}
