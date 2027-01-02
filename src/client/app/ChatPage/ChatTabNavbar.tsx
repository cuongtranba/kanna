import { memo, useCallback, useMemo } from "react"
import { useShallow } from "zustand/react/shallow"
import type { EditorOpenSettings, OpenExternalAction } from "#shared/protocol.ts"
import { ChatNavbar } from "#client/components/chat-ui/ChatNavbar.tsx"
import { useChatShares } from "#client/components/share/useChatShares.ts"
import { surfaceCommandError } from "#client/lib/commandFeedback.ts"
import { getResolvedKeybindings } from "#client/lib/keybindings.ts"
import { turnDurationsFromMessages } from "#client/lib/reduction.ts"
import { useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { useProjectPanelVisibility } from "#client/stores/projectPanelVisibility.ts"
import { COMPOSE_CHAT_KEY } from "#client/app/useAppGlobalState.ts"
import { useChatTabStateStore } from "#client/app/ChatPage/ChatTabRoot.tsx"
import { gitInitializeKey, projectOpenExternalKey } from "#client/app/ChatPage/projectActionKeys.ts"

const EMPTY_MUTED_CHAT_IDS: string[] = []

export interface ChatTabNavbarProps {
  onToggleEmbeddedTerminal: () => void
  onToggleRightSidebar: () => void
}

export const ChatTabNavbar = memo(({ onToggleEmbeddedTerminal, onToggleRightSidebar }: ChatTabNavbarProps) => {
  const activeChatId = useChatTabStateStore((state) => state.activeChatId)
  const projectId = useChatTabStateStore((state) => state.activeProjectId)
  const socket = useChatTabStateStore((state) => state.socket)
  const keybindings = useChatTabStateStore((state) => state.keybindings)
  const onNewChat = useChatTabStateStore((state) => state.handleCompose)
  const openExternal = useChatTabStateStore((state) => state.handleOpenExternal)
  const localPath = useChatTabStateStore((state) => state.navbarLocalPath)
  const branchName = useChatTabStateStore((state) => state.chatDiffSnapshot?.branchName)
  const gitStatus = useChatTabStateStore((state) => state.chatDiffSnapshot?.status)
  const homeDir = useChatTabStateStore((state) => state.localProjects?.machine.homeDir)
  const timings = useChatTabStateStore((state) => state.runtime?.timings)
  const status = useChatTabStateStore((state) => state.runtime?.status)
  const turnDurationsMs = useChatTabStateStore(useShallow((state) => turnDurationsFromMessages(state.messages)))
  const { showTerminalPane, showRightSidebar } = useProjectPanelVisibility(projectId)
  const resolvedKeybindings = useMemo(() => getResolvedKeybindings(keybindings), [keybindings])
  const { shares, mintShare, revokeShare } = useChatShares(socket, activeChatId)

  const mutedChatIds = useKannaStateStore((store) => store.pushConfig?.preferences.mutedChatIds ?? EMPTY_MUTED_CHAT_IDS)
  const isSilent = activeChatId !== null && mutedChatIds.includes(activeChatId)
  const composePending = usePendingAction(COMPOSE_CHAT_KEY)
  const silentPending = usePendingAction(pendingActionKey("push.setChatMute", activeChatId ?? ""))
  const openExternalPending = usePendingAction(projectOpenExternalKey(projectId))
  const rightSidebarPending = usePendingAction(gitInitializeKey(projectId))

  const handleToggleSilent = useCallback(() => {
    if (!activeChatId) return
    runPendingAction(
      pendingActionKey("push.setChatMute", activeChatId),
      () => surfaceCommandError(() => socket.command({ type: "push.setChatMute", chatId: activeChatId, muted: !isSilent })),
    )
  }, [activeChatId, socket, isSilent])

  const handleOpenExternal = useCallback((action: OpenExternalAction, editor?: EditorOpenSettings) => {
    runPendingAction(projectOpenExternalKey(projectId), () => openExternal(action, editor))
  }, [projectId, openExternal])

  return (
    <ChatNavbar
      turnDurationsMs={turnDurationsMs}
      onNewChat={onNewChat}
      localPath={localPath}
      embeddedTerminalVisible={showTerminalPane}
      onToggleEmbeddedTerminal={projectId ? onToggleEmbeddedTerminal : undefined}
      rightSidebarVisible={showRightSidebar}
      onToggleRightSidebar={projectId ? onToggleRightSidebar : undefined}
      rightSidebarPending={rightSidebarPending}
      onOpenExternal={handleOpenExternal}
      openExternalPending={openExternalPending}
      terminalShortcut={resolvedKeybindings.bindings.toggleEmbeddedTerminal}
      rightSidebarShortcut={resolvedKeybindings.bindings.toggleRightSidebar}
      branchName={branchName}
      homeDir={homeDir}
      hasGitRepo={gitStatus !== "no_repo"}
      gitStatus={gitStatus}
      timings={timings}
      status={status}
      currentChatId={activeChatId ?? undefined}
      shareShares={shares}
      onShareMint={mintShare}
      onShareRevoke={revokeShare}
      newChatPending={composePending}
      silent={isSilent}
      silentPending={silentPending}
      onToggleSilent={handleToggleSilent}
    />
  )
})
