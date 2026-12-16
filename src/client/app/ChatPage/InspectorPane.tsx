import { useEffect, useMemo, useRef, type ComponentProps } from "react"
import { subagentRunEntriesLoader } from "../../components/messages/subagent-run-entries-context"
import { ChangesWithoutSession } from "../../components/chat-ui/CheckoutIdentityViews"
import { RightSidebar } from "../../components/chat-ui/RightSidebar"
import { ActivityPanel, ArtifactsPanel, ContextPanel, Inspector, TerminalPanel, type InspectorOwner, type InspectorSection } from "../../components/inspector/Inspector"
import { checkoutPlace } from "../../lib/checkoutOwner"
import { useInspectorStore } from "../../stores/inspectorStore"
import { usePaneLayoutStore } from "../../stores/paneLayoutStore"
import { useTranscriptJumpStore, type TranscriptViewer } from "../../stores/transcriptJumpStore"
import { buildTabId, findPaneContainingTab } from "../../lib/paneTree"
import type { KannaState } from "../useKannaState"

const EMPTY_RUNS = {}

interface InspectorPaneProps {
  state: KannaState
  rightSidebarProps: ComponentProps<typeof RightSidebar> | null
  terminals: ReadonlyArray<{ id: string; title: string }>
  onShowTerminal: (terminalId: string) => void
  onNewTerminal: () => void
  onClose: () => void
}

function NoSessionPanel() {
  return <p className="p-3 text-sm text-muted-foreground">Open a session to inspect it.</p>
}

export function InspectorPane({ state, rightSidebarProps, terminals, onShowTerminal, onNewTerminal, onClose }: InspectorPaneProps) {
  const section = useInspectorStore((store) => store.section)
  const setSection = useInspectorStore((store) => store.setSection)
  const layout = usePaneLayoutStore((store) => store.layout)
  const focusTab = usePaneLayoutStore((store) => store.focusTab)
  const pendingJump = useTranscriptJumpStore((store) => store.pending)
  const chatId = state.activeChatId
  const checkout = rightSidebarProps?.checkout ?? null
  const socket = state.socket
  const originPaneId = useMemo(() => chatId === null ? null : findPaneContainingTab(layout.root, buildTabId({ kind: "chat", chatId }))?.pane.id ?? null, [chatId, layout])
  const viewer = useMemo<TranscriptViewer | null>(() => chatId === null ? null : { chatId, paneId: originPaneId }, [chatId, originPaneId])

  const shownJumpNonce = useRef<string | null>(null)
  useEffect(() => {
    if (pendingJump === null || pendingJump.viewer.paneId === null || shownJumpNonce.current === pendingJump.nonce) return
    const tabId = buildTabId({ kind: "chat", chatId: pendingJump.viewer.chatId })
    if (findPaneContainingTab(layout.root, tabId)?.pane.id !== pendingJump.viewer.paneId) return
    shownJumpNonce.current = pendingJump.nonce
    focusTab(tabId)
  }, [focusTab, layout, pendingJump])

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

  return <Inspector owner={owner} section={section} onSectionChange={setSection} onClose={onClose} panels={panels} />
}
