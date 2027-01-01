import { useCallback, useEffect, useMemo, useRef, type ComponentProps } from "react"
import { useChatPageStore } from "#client/stores/chatPageStore.ts"
import type {
  BranchActionFailure,
  BranchActionSuccess,
  ChatBranchListEntry,
  ChatBranchListResult,
  ChatDiffSnapshot,
  ChatMergePreviewResult,
  DiffCommitMode,
  GitHubPublishInfo,
  GitHubRepoAvailabilityResult,
  GitRepoVisibility,
  GitSyncAction,
} from "#shared/types.ts"
import { useAppDialog } from "#client/components/ui/app-dialog.tsx"
import type { KannaState } from "#client/app/useKannaState.ts"
import { RightSidebar, type DiffFileActions } from "#client/components/chat-ui/RightSidebar.tsx"
import { getIgnoreFolderEntryFromDiffPath, resolveDiffFilePath, serializeBranchSelection } from "#client/app/ChatPage/gitSidebarPaths.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import type { TimerPort } from "#client/ports/timerPort.ts"
import { domAdapter } from "#client/adapters/dom.adapter.ts"
import { runDetached } from "#client/lib/runDetached.ts"
import { errorMessage } from "#shared/errors.ts"
import { timerAdapter } from "#client/adapters/timer.adapter.ts"
import { checkoutPlace, describeCheckout } from "#client/lib/checkoutOwner.ts"
import { useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { useRightSidebarUiStore } from "#client/stores/rightSidebarUiStore.ts"
import { useOwnerScope } from "#client/app/ChatPage/useOwnerScope.ts"
import { allProjectGroups } from "#shared/sidebar-data.ts"

type GitActionFailure = BranchActionFailure & { localCommitCreated?: boolean }
type GitActionResult = BranchActionSuccess | GitActionFailure

function describeGitFailure(failure: GitActionFailure): string {
  const detail = failure.detail ? `\n\n${failure.detail}` : ""
  return failure.localCommitCreated
    ? `${failure.message}\n\nA local commit was created, but the push did not complete.${detail}`
    : `${failure.message}${detail}`
}

const DIFF_REFRESH_INTERVAL_MS = 5_000
const EMPTY_DIFF_SNAPSHOT: ChatDiffSnapshot = { status: "unknown", files: [] }

export interface RightSidebarPropsPorts {
  dom?: DomPort
  timer?: TimerPort
}

export interface RightSidebarSessionState extends Pick<KannaState, "activeChatId" | "navbarLocalPath" | "socket" | "chatDiffSnapshot" | "isProcessing" | "editorLabel" | "handleOpenLocalLink" | "handleCopyPath" | "handleOpenExternalPath"> {
  runtime: { localPath: string } | null
}

interface UseRightSidebarPropsArgs {
  state: RightSidebarSessionState
  projectId: string | null
  showRightSidebar: boolean
  ports?: RightSidebarPropsPorts
}

export function useRightSidebarProps({
  state,
  projectId,
  showRightSidebar,
  ports,
}: UseRightSidebarPropsArgs) {
  const dom = ports?.dom ?? domAdapter
  const timer = ports?.timer ?? timerAdapter
  const dialog = useAppDialog()
  const diffRenderMode = useChatPageStore((s) => s.diffRenderMode)
  const wrapDiffLines = useChatPageStore((s) => s.wrapDiffLines)
  const setDiffRenderMode = useChatPageStore((s) => s.setDiffRenderMode)
  const setWrapDiffLines = useChatPageStore((s) => s.setWrapDiffLines)
  const terminalDiffRefreshTimeoutRef = useRef<number | null>(null)
  const wasProcessingRef = useRef(false)
  const lastProjectGitRefreshProjectIdRef = useRef<string | null>(null)
  const activeChatIdRef = useRef<string | null>(state.activeChatId)
  const projectPathRef = useRef<string | null>(state.runtime?.localPath ?? state.navbarLocalPath ?? null)
  const { handleOpenLocalLink, handleCopyPath, handleOpenExternalPath } = state
  const checkoutPath = state.runtime?.localPath ?? null
  const sidebarData = useKannaStateStore((s) => s.sidebarData)
  const checkout = useMemo(
    () => projectId === null || checkoutPath === null ? null : describeCheckout(projectId, checkoutPath, allProjectGroups(sidebarData)),
    [checkoutPath, projectId, sidebarData],
  )
  const checkoutRef = useRef(checkout)
  const leaveCheckout = useRightSidebarUiStore((store) => store.leaveCheckout)
  const currentOwnerScope = useOwnerScope(showRightSidebar ? `${state.activeChatId ?? ""}\n${checkout?.ownerKey ?? ""}` : null, leaveCheckout)

  useEffect(() => {
    activeChatIdRef.current = state.activeChatId
  }, [state.activeChatId])

  useEffect(() => {
    checkoutRef.current = checkout
  }, [checkout])

  useEffect(() => {
    projectPathRef.current = state.runtime?.localPath ?? state.navbarLocalPath ?? null
  }, [state.navbarLocalPath, state.runtime?.localPath])

  const refreshProjectGitSnapshot = useCallback(() => {
    const chatId = activeChatIdRef.current
    if (!chatId) {
      return
    }
    runDetached("project git refresh", state.socket.command({ type: "chat.refreshDiffs", chatId }))
  }, [state.socket])

  const refreshDiffs = useCallback(() => {
    const chatId = activeChatIdRef.current
    if (!chatId || !showRightSidebar) {
      return
    }
    runDetached("diff refresh", state.socket.command({ type: "chat.refreshDiffs", chatId }))
  }, [showRightSidebar, state.socket])

  const scheduleTerminalDiffRefresh = useCallback(() => {
    if (!activeChatIdRef.current || !showRightSidebar) {
      return
    }
    if (terminalDiffRefreshTimeoutRef.current !== null) {
      timer.clearTimeout(terminalDiffRefreshTimeoutRef.current)
    }
    terminalDiffRefreshTimeoutRef.current = timer.setTimeout(() => {
      terminalDiffRefreshTimeoutRef.current = null
      refreshDiffs()
    }, 1_000)
  }, [refreshDiffs, showRightSidebar, timer])

  const alertGitFailure = useCallback(async <T,>(failureTitle: string, run: () => Promise<T>): Promise<T | null> => {
    try {
      return await run()
    } catch (error) {
      await dialog.alert({ title: failureTitle, description: errorMessage(error), closeLabel: "OK" })
      return null
    }
  }, [dialog])

  const runGitAction = useCallback(<R extends GitActionResult>(
    failureTitle: string,
    refresh: () => void,
    send: () => Promise<R>,
  ): Promise<R | null> => {
    const origin = checkoutRef.current
    const titleFor = (title: string) => origin === null || checkoutRef.current?.ownerKey === origin.ownerKey
      ? title
      : `${title} in ${origin.repoLabel} (${checkoutPlace(origin)})`
    const settle = async (): Promise<R | null> => {
      try {
        const result = await send()
        if (result.snapshotChanged) refresh()
        if (!result.ok && !result.cancelled) {
          await dialog.alert({ title: titleFor(result.title), description: describeGitFailure(result), closeLabel: "OK" })
        }
        return result
      } catch (error) {
        await dialog.alert({ title: titleFor(failureTitle), description: errorMessage(error), closeLabel: "OK" })
        return null
      }
    }
    return settle()
  }, [dialog])

  const handleOpenDiffFile = useCallback((filePath: string) => {
    const projectPath = projectPathRef.current
    const resolvedPath = resolveDiffFilePath(projectPath, filePath)
    return handleOpenLocalLink({ path: resolvedPath }, "open_editor")
  }, [handleOpenLocalLink])

  const handleCopyDiffFilePath = useCallback((filePath: string) => {
    const projectPath = projectPathRef.current
    return handleCopyPath(resolveDiffFilePath(projectPath, filePath))
  }, [handleCopyPath])

  const handleCopyDiffRelativePath = useCallback((filePath: string) => {
    return handleCopyPath(filePath)
  }, [handleCopyPath])

  const handleLoadDiffPatch = useCallback(async (filePath: string) => {
    if (!projectId) {
      throw new Error("Project not found")
    }
    const chatId = activeChatIdRef.current
    const result = await state.socket.command({
      type: "project.readDiffPatch",
      projectId,
      path: filePath,
      ...(chatId ? { chatId } : {}),
    })
    return result.patch
  }, [activeChatIdRef, projectId, state.socket])

  const handleDiscardDiffFile = useCallback(async (filePath: string) => {
    const chatId = activeChatIdRef.current
    const target = checkoutRef.current
    if (!chatId || target === null) return

    const where = `${target.repoLabel} (${checkoutPlace(target)})`
    const scope = currentOwnerScope()
    const confirmed = await dialog.confirm({
      title: "Discard changes",
      description: `Discard changes for "${filePath}" in ${where}? This cannot be undone.`,
      confirmLabel: "Discard",
      confirmVariant: "destructive",
      signal: scope,
    })
    if (!confirmed || scope.aborted) return

    await alertGitFailure("Discard failed", () => state.socket.command({
      type: "chat.discardDiffFile",
      chatId,
      path: filePath,
    }))
  }, [alertGitFailure, currentOwnerScope, dialog, state.socket])

  const handleIgnoreDiffFile = useCallback(async (filePath: string) => {
    const chatId = activeChatIdRef.current
    if (!chatId) return

    const scope = currentOwnerScope()
    const confirmed = await dialog.confirm({
      title: "Ignore file",
      description: `Add "${filePath}" to .gitignore?`,
      confirmLabel: "Ignore",
      confirmVariant: "destructive",
      signal: scope,
    })
    if (!confirmed || scope.aborted) return

    await alertGitFailure("Ignore failed", () => state.socket.command({
      type: "chat.ignoreDiffFile",
      chatId,
      path: filePath,
    }))
  }, [alertGitFailure, currentOwnerScope, dialog, state.socket])

  const handleIgnoreDiffFolder = useCallback(async (filePath: string) => {
    const chatId = activeChatIdRef.current
    if (!chatId) return

    const initialValue = getIgnoreFolderEntryFromDiffPath(filePath)
    if (!initialValue) return

    const scope = currentOwnerScope()
    const ignorePath = await dialog.prompt({
      title: "Ignore folder",
      description: "Edit the folder pattern to add to .gitignore.",
      initialValue,
      confirmLabel: "Ignore",
      signal: scope,
    })
    if (!ignorePath || scope.aborted) return

    await alertGitFailure("Ignore failed", () => state.socket.command({
      type: "chat.ignoreDiffFile",
      chatId,
      path: ignorePath,
    }))
  }, [alertGitFailure, currentOwnerScope, dialog, state.socket])

  const handleOpenDiffInFinder = useCallback((filePath: string) => {
    return handleOpenExternalPath("open_finder", filePath)
  }, [handleOpenExternalPath])

  const handleCommitDiffs = useCallback(async (args: { paths: string[]; summary: string; description: string; mode: DiffCommitMode }) => {
    const chatId = activeChatIdRef.current
    if (!chatId) {
      return null
    }
    return await runGitAction("Commit failed", refreshDiffs, () => state.socket.command({
      type: "chat.commitDiffs",
      chatId,
      paths: args.paths,
      summary: args.summary,
      description: args.description,
      mode: args.mode,
    }))
  }, [refreshDiffs, runGitAction, state.socket])

  const handleSyncBranch = useCallback(async (action: GitSyncAction) => {
    const chatId = activeChatIdRef.current
    if (!chatId) {
      return null
    }

    return await runGitAction("Git sync failed", refreshDiffs, () => state.socket.command({
      type: "chat.syncBranch",
      chatId,
      action,
    }))
  }, [refreshDiffs, runGitAction, state.socket])

  const handleGenerateCommitMessage = useCallback(async (args: { paths: string[] }) => {
    const chatId = activeChatIdRef.current
    if (!chatId) {
      return { subject: "", body: "" }
    }

    const result = await state.socket.command({
      type: "chat.generateCommitMessage",
      chatId,
      paths: args.paths,
    })

    return {
      subject: result.subject,
      body: result.body,
    }
  }, [state.socket])

  const handleInitializeGit = useCallback(async () => {
    const chatId = activeChatIdRef.current
    if (!chatId) {
      return null
    }

    return await runGitAction("Initialize git failed", refreshProjectGitSnapshot, () => state.socket.command({
      type: "chat.initGit",
      chatId,
    }))
  }, [refreshProjectGitSnapshot, runGitAction, state.socket])

  const handleGetGitHubPublishInfo = useCallback(async () => {
    const chatId = activeChatIdRef.current
    if (!chatId) {
      return {
        ghInstalled: false,
        authenticated: false,
        owners: [],
        suggestedRepoName: "my-repo",
      } satisfies GitHubPublishInfo
    }

    return await state.socket.command({
      type: "chat.getGitHubPublishInfo",
      chatId,
    })
  }, [state.socket])

  const handleCheckGitHubRepoAvailability = useCallback(async (args: { owner: string; name: string }) => {
    const chatId = activeChatIdRef.current
    if (!chatId) {
      return {
        available: false,
        message: "No active session.",
      } satisfies GitHubRepoAvailabilityResult
    }

    return await state.socket.command({
      type: "chat.checkGitHubRepoAvailability",
      chatId,
      owner: args.owner,
      name: args.name,
    })
  }, [state.socket])

  const handleSetupGitHub = useCallback(async (args: {
    owner: string
    name: string
    visibility: GitRepoVisibility
    description: string
  }) => {
    const chatId = activeChatIdRef.current
    if (!chatId) {
      return null
    }

    return await runGitAction("Publish failed", refreshProjectGitSnapshot, () => state.socket.command({
      type: "chat.publishToGitHub",
      chatId,
      owner: args.owner,
      name: args.name,
      visibility: args.visibility,
      description: args.description.trim() || undefined,
    }))
  }, [refreshProjectGitSnapshot, runGitAction, state.socket])

  const handleListBranches = useCallback(async () => {
    const chatId = activeChatIdRef.current
    if (!chatId) {
      return {
        recent: [],
        local: [],
        remote: [],
        pullRequests: [],
        pullRequestsStatus: "unavailable",
      } satisfies ChatBranchListResult
    }

    return await state.socket.command({
      type: "chat.listBranches",
      chatId,
    })
  }, [state.socket])

  const handleCheckoutBranch = useCallback(async (branch: ChatBranchListEntry) => {
    const chatId = activeChatIdRef.current
    if (!chatId) {
      return
    }

    let bringChanges = false
    if ((state.chatDiffSnapshot?.files.length ?? 0) > 0) {
      const scope = currentOwnerScope()
      const confirmed = await dialog.confirm({
        title: "Bring changes?",
        description: `You have uncommitted changes. Bring them to ${branch.name}?`,
        confirmLabel: "Bring changes",
        cancelLabel: "Stay here",
        signal: scope,
      })
      if (!confirmed || scope.aborted) {
        return
      }
      bringChanges = true
    }

    await runGitAction("Checkout failed", refreshDiffs, () => state.socket.command({
      type: "chat.checkoutBranch",
      chatId,
      branch: serializeBranchSelection(branch),
      bringChanges,
    }))
  }, [currentOwnerScope, dialog, refreshDiffs, runGitAction, state.chatDiffSnapshot?.files.length, state.socket])

  const handlePreviewMergeBranch = useCallback(async (branch: ChatBranchListEntry) => {
    const chatId = activeChatIdRef.current
    if (!chatId) {
      return {
        currentBranchName: undefined,
        targetBranchName: branch.name,
        targetDisplayName: branch.displayName,
        status: "error",
        commitCount: 0,
        hasConflicts: false,
        message: "Merge preview unavailable.",
      } satisfies ChatMergePreviewResult
    }

    return await state.socket.command({
      type: "chat.previewMergeBranch",
      chatId,
      branch: serializeBranchSelection(branch),
    })
  }, [state.socket])

  const handleMergeBranch = useCallback(async (branch: ChatBranchListEntry) => {
    const chatId = activeChatIdRef.current
    if (!chatId) {
      return null
    }

    return await runGitAction("Merge failed", refreshDiffs, () => state.socket.command({
      type: "chat.mergeBranch",
      chatId,
      branch: serializeBranchSelection(branch),
    }))
  }, [refreshDiffs, runGitAction, state.socket])

  const handleCreateBranch = useCallback(async () => {
    const chatId = activeChatIdRef.current
    if (!chatId) {
      return
    }

    const name = await dialog.prompt({
      title: "New branch",
      description: "Enter a branch name.",
      placeholder: "feature/my-branch",
      confirmLabel: "Create",
    })
    if (!name) {
      return
    }

    const branchList = await handleListBranches()
    const currentBranchName = branchList.currentBranchName
    const defaultBranchName = branchList.defaultBranchName

    let baseBranchName = defaultBranchName
    if (defaultBranchName && currentBranchName && defaultBranchName !== currentBranchName) {
      const createFromCurrent = await dialog.confirm({
        title: "Branch base",
        description: `Create "${name}" from ${currentBranchName} instead of ${defaultBranchName}?`,
        confirmLabel: `From ${currentBranchName}`,
        cancelLabel: `From ${defaultBranchName}`,
      })
      baseBranchName = createFromCurrent ? currentBranchName : defaultBranchName
    }

    await runGitAction("Create branch failed", refreshDiffs, () => state.socket.command({
      type: "chat.createBranch",
      chatId,
      name,
      baseBranchName,
    }))
  }, [dialog, handleListBranches, refreshDiffs, runGitAction, state.socket])

  useEffect(() => {
    if (!projectId || !showRightSidebar) {
      return
    }

    const intervalId = timer.setInterval(() => {
      refreshDiffs()
    }, DIFF_REFRESH_INTERVAL_MS)

    return () => timer.clearInterval(intervalId)
  }, [projectId, refreshDiffs, showRightSidebar, timer])

  useEffect(() => {
    if (!projectId || !showRightSidebar) {
      return
    }

    refreshDiffs()
  }, [projectId, refreshDiffs, showRightSidebar])

  useEffect(() => {
    if (!projectId || !state.activeChatId) {
      return
    }
    if (lastProjectGitRefreshProjectIdRef.current === projectId) {
      return
    }
    lastProjectGitRefreshProjectIdRef.current = projectId
    refreshProjectGitSnapshot()
  }, [projectId, refreshProjectGitSnapshot, state.activeChatId])

  useEffect(() => {
    if (!projectId || !showRightSidebar) {
      return
    }

    function handleDiffRefresh() {
      if (dom.getVisibilityState() !== "visible") return
      refreshDiffs()
    }

    const cleanupFocus = dom.addWindowListener("focus", handleDiffRefresh)
    const cleanupVisibility = dom.addDocumentListener("visibilitychange", handleDiffRefresh)

    return () => {
      cleanupFocus()
      cleanupVisibility()
    }
  }, [dom, projectId, refreshDiffs, showRightSidebar])

  useEffect(() => {
    if (showRightSidebar && wasProcessingRef.current && !state.isProcessing) {
      refreshDiffs()
    }
    wasProcessingRef.current = state.isProcessing
  }, [refreshDiffs, showRightSidebar, state.isProcessing])

  useEffect(() => {
    return () => {
      if (terminalDiffRefreshTimeoutRef.current !== null) {
        timer.clearTimeout(terminalDiffRefreshTimeoutRef.current)
      }
    }
  }, [timer])

  useEffect(() => {
    if (showRightSidebar) {
      return
    }
    if (terminalDiffRefreshTimeoutRef.current !== null) {
      timer.clearTimeout(terminalDiffRefreshTimeoutRef.current)
      terminalDiffRefreshTimeoutRef.current = null
    }
  }, [projectId, showRightSidebar, timer])

  const fileActions = useMemo<DiffFileActions>(() => ({
    onOpenFile: handleOpenDiffFile,
    onOpenInFinder: handleOpenDiffInFinder,
    onDiscardFile: handleDiscardDiffFile,
    onIgnoreFile: handleIgnoreDiffFile,
    onIgnoreFolder: handleIgnoreDiffFolder,
    onCopyFilePath: handleCopyDiffFilePath,
    onCopyRelativePath: handleCopyDiffRelativePath,
  }), [
    handleCopyDiffFilePath,
    handleCopyDiffRelativePath,
    handleDiscardDiffFile,
    handleIgnoreDiffFile,
    handleIgnoreDiffFolder,
    handleOpenDiffFile,
    handleOpenDiffInFinder,
  ])

  const props = useMemo<ComponentProps<typeof RightSidebar> | null>(() => {
    if (!projectId || !state.activeChatId) return null
    return {
      projectId,
      checkout,
      diffs: state.chatDiffSnapshot ?? EMPTY_DIFF_SNAPSHOT,
      editorLabel: state.editorLabel,
      diffRenderMode,
      wrapLines: wrapDiffLines,
      fileActions,
      onLoadPatch: handleLoadDiffPatch,
      onListBranches: handleListBranches,
      onPreviewMergeBranch: handlePreviewMergeBranch,
      onMergeBranch: handleMergeBranch,
      onCheckoutBranch: handleCheckoutBranch,
      onCreateBranch: handleCreateBranch,
      onGenerateCommitMessage: handleGenerateCommitMessage,
      onInitializeGit: handleInitializeGit,
      onGetGitHubPublishInfo: handleGetGitHubPublishInfo,
      onCheckGitHubRepoAvailability: handleCheckGitHubRepoAvailability,
      onSetupGitHub: handleSetupGitHub,
      onCommit: handleCommitDiffs,
      onSyncWithRemote: handleSyncBranch,
      onDiffRenderModeChange: setDiffRenderMode,
      onWrapLinesChange: setWrapDiffLines,
    }
  }, [
    diffRenderMode,
    fileActions,
    handleCheckGitHubRepoAvailability,
    handleCheckoutBranch,
    handleCommitDiffs,
    handleCreateBranch,
    handleGenerateCommitMessage,
    handleGetGitHubPublishInfo,
    handleInitializeGit,
    handleListBranches,
    handleLoadDiffPatch,
    handleMergeBranch,
    handlePreviewMergeBranch,
    handleSetupGitHub,
    handleSyncBranch,
    checkout,
    projectId,
    setDiffRenderMode,
    setWrapDiffLines,
    state.activeChatId,
    state.chatDiffSnapshot,
    state.editorLabel,
    wrapDiffLines,
  ])

  return { props, scheduleTerminalDiffRefresh, initializeGit: handleInitializeGit }
}
