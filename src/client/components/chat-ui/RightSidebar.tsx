import { LegendList, type LegendListRef } from "@legendapp/list/react"
import { AlertTriangle, ArrowUp, Ban, Building2, Check, ChevronDown, ChevronUp, Code, Columns2, Copy, Download, Ellipsis, FileText, FolderOpen, GitBranch, GitBranchPlus, GitMerge, GitPullRequest, Globe, LoaderCircle, Lock, Minus, PencilLine, PenLine, RefreshCw, Rows3, Trash2, Upload, UserRound, WrapText } from "lucide-react"
import { lazy, memo, Suspense, useCallback, useEffect, useMemo, useRef, type ChangeEvent as ReactChangeEvent, type ReactNode, type RefObject } from "react"
import type {
  BranchActionFailure,
  BranchActionSuccess,
  ChatAttachment,
  ChatBranchHistoryEntry,
  ChatBranchListEntry,
  ChatBranchListResult,
  ChatDiffSnapshot,
  DiffCommitMode,
  DiffCommitResult,
  ChatMergeBranchResult,
  ChatMergePreviewResult,
  ChatSyncResult,
  GitHubPublishInfo,
  GitHubRepoAvailabilityResult,
  GitRepoVisibility,
  GitSyncAction,
} from "#shared/types.ts"
import { GIT_REPO_VISIBILITIES } from "#shared/types.ts"
import { errorMessage, onRejected } from "#shared/errors.ts"
import { oneOf } from "#shared/vocab.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import type { TimerPort } from "#client/ports/timerPort.ts"
import { domAdapter } from "#client/adapters/dom.adapter.ts"
import { timerAdapter } from "#client/adapters/timer.adapter.ts"
import { useStickyState } from "#client/hooks/useStickyState.ts"
import { openContextMenuFromButton } from "#client/lib/openContextMenuFromButton.ts"
import { runDetached } from "#client/lib/runDetached.ts"
import { ownedPathKey, type CheckoutIdentity } from "#client/lib/checkoutOwner.ts"
import { CheckoutLabel, CheckoutLoading } from "#client/components/chat-ui/CheckoutIdentityViews.tsx"
import { cn } from "#client/lib/utils.ts"
import { useDiffCommitStore } from "#client/stores/diffCommitStore.ts"
import { reportCommandFailure } from "#client/lib/commandFeedback.ts"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { useRightSidebarStore } from "#client/stores/rightSidebarStore.ts"
import { useRightSidebarUiStore } from "#client/stores/rightSidebarUiStore.ts"
import { DiffFileCardStore } from "#client/components/chat-ui/DiffFileCard.store.ts"
import { AttachmentFileCard, AttachmentImageCard } from "#client/components/messages/AttachmentCard.tsx"
import { FilePreviewSheet } from "#client/components/messages/file-preview/FilePreviewSheet.tsx"
import { toPreviewSourceFromAttachment } from "#client/components/messages/file-preview/types.ts"
import { classifyAttachmentPreview } from "#client/components/messages/attachmentPreview.ts"
import { Button } from "#client/components/ui/button.tsx"
import { Spinner } from "#client/components/ui/spinner.tsx"
import { BranchListSection, BranchSearchInput } from "#client/components/chat-ui/BranchList.tsx"
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from "#client/components/ui/context-menu.tsx"
import { GithubMark } from "#client/components/ui/github-mark.tsx"
import { Input } from "#client/components/ui/input.tsx"
import { Popover, PopoverContent, PopoverTrigger } from "#client/components/ui/popover.tsx"
import { SegmentedControl } from "#client/components/ui/segmented-control.tsx"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "#client/components/ui/select.tsx"
import { Textarea } from "#client/components/ui/textarea.tsx"
import { Tooltip, TooltipContent, TooltipTrigger } from "#client/components/ui/tooltip.tsx"
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "#client/components/ui/dialog.tsx"
import { RepositoryStatusLabel } from "#client/components/chat-ui/RepositoryStatusLabel.tsx"
import { DIFF_ADD_TEXT, DIFF_DEL_TEXT, DIFF_PATCH_TOKENS, INSPECTOR_CHIP, INSPECTOR_META, INSPECTOR_PRESSABLE_ROW } from "#client/components/inspector/inspectorStyle.ts"
import {
  canIgnoreDiffFile,
  canIgnoreDiffFolder,
  deriveBranchListSnapshot,
  deriveRepositorySnapshot,
  formatFetchTooltip,
  formatRelativeTime,
  getDiffPreviewAttachment,
  filterMergeBranchGroups,
  getMergeBranchGroups,
  shouldLoadDiffPatchNow,
} from "#client/components/chat-ui/repositoryWorkspace.ts"

export { canIgnoreDiffFile, canIgnoreDiffFolder, shouldLoadDiffPatchNow }

type BranchActionResult = BranchActionSuccess | BranchActionFailure
type DiffRenderMode = "unified" | "split"
type DiffFile = ChatDiffSnapshot["files"][number]
type SidebarViewMode = "changes" | "history"
type EntryView = "branches" | "pull_requests"
const SIDEBAR_VIEW_MODES = new Set<string>(["changes", "history"] satisfies SidebarViewMode[])
const isRepoVisibility = oneOf(GIT_REPO_VISIBILITIES)
const ENTRY_VIEW_VALUES = new Set<string>(["branches", "pull_requests"] satisfies EntryView[])
function isSidebarViewMode(v: string): v is SidebarViewMode { return SIDEBAR_VIEW_MODES.has(v) }
function isEntryView(v: string): v is EntryView { return ENTRY_VIEW_VALUES.has(v) }
const EMPTY_CHECKED_PATHS: Record<string, boolean> = {}
const PatchDiff = lazy(() => import("@pierre/diffs/react").then((module) => ({ default: module.PatchDiff })))


export interface RightSidebarPorts {
  dom?: DomPort
  timer?: TimerPort
}

export interface DiffFileActions {
  onOpenFile: (path: string) => Promise<void>
  onOpenInFinder: (path: string) => Promise<void>
  onDiscardFile: (path: string) => Promise<void>
  onIgnoreFile: (path: string) => Promise<void>
  onIgnoreFolder: (path: string) => Promise<void>
  onCopyFilePath: (path: string) => Promise<void>
  onCopyRelativePath: (path: string) => Promise<void>
}

interface RightSidebarProps {
  projectId: string | null
  checkout: CheckoutIdentity | null
  diffs: ChatDiffSnapshot
  editorLabel: string
  diffRenderMode: DiffRenderMode
  wrapLines: boolean
  fileActions: DiffFileActions
  onLoadPatch: (path: string) => Promise<string>
  onListBranches: () => Promise<ChatBranchListResult>
  onPreviewMergeBranch: (branch: ChatBranchListEntry) => Promise<ChatMergePreviewResult>
  onMergeBranch: (branch: ChatBranchListEntry) => Promise<ChatMergeBranchResult | null>
  onCheckoutBranch: (branch: ChatBranchListEntry) => Promise<void>
  onCreateBranch: () => Promise<void>
  onGenerateCommitMessage: (args: { paths: string[] }) => Promise<{ subject: string; body: string }>
  onInitializeGit: () => Promise<BranchActionResult | null>
  onGetGitHubPublishInfo: () => Promise<GitHubPublishInfo>
  onCheckGitHubRepoAvailability: (args: { owner: string; name: string }) => Promise<GitHubRepoAvailabilityResult>
  onSetupGitHub: (args: { owner: string; name: string; visibility: GitRepoVisibility; description: string }) => Promise<BranchActionResult | null>
  onCommit: (args: { paths: string[]; summary: string; description: string; mode: DiffCommitMode }) => Promise<DiffCommitResult | null>
  onSyncWithRemote: (action: GitSyncAction) => Promise<ChatSyncResult | null>
  onDiffRenderModeChange: (mode: DiffRenderMode) => void
  onWrapLinesChange: (wrap: boolean) => void
  ports?: RightSidebarPorts
}


function IconButton(props: {
  label: string
  active?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Tooltip delayDuration={0}>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={props.label}
          onClick={props.onClick}
          className={cn(
            "flex h-11 w-11 md:h-8 md:w-8 shrink-0 cursor-pointer items-center justify-center rounded-[9px] text-muted-foreground transition-colors duration-150 hover:bg-hover hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand motion-reduce:transition-none",
            props.active && "bg-selected text-foreground"
          )}
        >
          {props.children}
        </button>
      </TooltipTrigger>
      <TooltipContent>{props.label}</TooltipContent>
    </Tooltip>
  )
}

function StageCheckbox({
  checked,
  mixed = false,
  label,
  className,
  onClick,
}: {
  checked: boolean
  mixed?: boolean
  label?: string
  className?: string
  onClick: () => void
}) {
  let checkboxIcon: ReactNode
  if (mixed) {
    checkboxIcon = <Minus className="h-3 w-3" strokeWidth={3} />
  } else if (checked) {
    checkboxIcon = <Check className="h-3 w-3" strokeWidth={3} />
  } else {
    checkboxIcon = null
  }
  return (
    <button
      type="button"
      aria-label={label ?? (checked ? "Exclude file from commit" : "Include file in commit")}
      aria-checked={mixed ? "mixed" : checked}
      aria-pressed={mixed ? "mixed" : checked}
      onClick={(event) => {
        event.stopPropagation()
        onClick()
      }}
      className={cn(
        "flex size-4.5 shrink-0 cursor-pointer items-center justify-center rounded-[5px] border transition-colors focus-visible:outline-2 focus-visible:outline-brand",
        checked || mixed
          ? "border-foreground bg-foreground text-background"
          : "border-border bg-background text-transparent",
        className
      )}
    >
      {checkboxIcon}
    </button>
  )
}


function CommitHistoryRow({ entry, isPendingPush = false, ports }: { entry: ChatBranchHistoryEntry; isPendingPush?: boolean; ports?: RightSidebarPorts }) {
  const dom = ports?.dom ?? domAdapter
  const relativeTime = formatRelativeTime(entry.authoredAt)
  const isClickable = Boolean(entry.githubUrl)
  let tagSection: ReactNode
  if (entry.tags.length > 0) {
    tagSection = (
      <div className="flex shrink-0 flex-wrap justify-end gap-1">
        {entry.tags.map((tag) => (
          <span key={tag} className={INSPECTOR_CHIP}>
            {tag}
          </span>
        ))}
        {isPendingPush ? (
          <span className={INSPECTOR_CHIP}>
            <ArrowUp className="size-3" />
          </span>
        ) : null}
      </div>
    )
  } else if (isPendingPush) {
    tagSection = (
      <div className="flex shrink-0 flex-wrap justify-end gap-1">
        <span className={INSPECTOR_CHIP}>
          <ArrowUp className="size-3" />
        </span>
      </div>
    )
  } else {
    tagSection = null
  }
  return (
    <button
      type="button"
      disabled={!isClickable}
      onClick={() => {
        if (!entry.githubUrl) return
        dom.openWindow(entry.githubUrl, "_blank", "noopener,noreferrer")
      }}
      className={cn(
        "flex w-full items-start gap-3 rounded-[9px] px-2.5 py-2 text-left",
        isClickable ? INSPECTOR_PRESSABLE_ROW : "cursor-default opacity-60"
      )}
    >
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium text-foreground">{entry.summary}</div>
        {entry.description ? (
          <div className={cn("mt-[3px] line-clamp-2 whitespace-pre-wrap", INSPECTOR_META)}>
            {entry.description}
          </div>
        ) : null}
        <div className={cn("mt-[3px] flex min-w-0 items-center gap-1", INSPECTOR_META)}>
          {entry.authorName ? <span className="truncate">{entry.authorName}</span> : null}
          {entry.authorName && relativeTime ? <span aria-hidden="true">•</span> : null}
          {relativeTime ? <span>{relativeTime}</span> : null}
        </div>
      </div>
      {tagSection}
    </button>
  )
}


function GitHubPublishModal({
  open,
  onOpenChange,
  onGetGitHubPublishInfo,
  onCheckGitHubRepoAvailability,
  onPublish,
  returnFocusRef,
  ports,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  returnFocusRef: RefObject<HTMLButtonElement | null>
  onGetGitHubPublishInfo: () => Promise<GitHubPublishInfo>
  onCheckGitHubRepoAvailability: (args: { owner: string; name: string }) => Promise<GitHubRepoAvailabilityResult>
  onPublish: (args: { owner: string; name: string; visibility: GitRepoVisibility; description: string }) => Promise<BranchActionResult | null>
  ports?: RightSidebarPorts
}) {
  const timer = ports?.timer ?? timerAdapter
  const info = useRightSidebarUiStore((store) => store.publishInfo)
  const isLoadingInfo = useRightSidebarUiStore((store) => store.isLoadingPublishInfo)
  const owner = useRightSidebarUiStore((store) => store.publishOwner)
  const name = useRightSidebarUiStore((store) => store.publishName)
  const visibility = useRightSidebarUiStore((store) => store.publishVisibility)
  const description = useRightSidebarUiStore((store) => store.publishDescription)
  const availability = useRightSidebarUiStore((store) => store.publishAvailability)
  const isCheckingAvailability = useRightSidebarUiStore((store) => store.isCheckingPublishAvailability)
  const isPublishing = useRightSidebarUiStore((store) => store.isPublishing)
  const setInfo = useRightSidebarUiStore((store) => store.setPublishInfo)
  const setIsLoadingInfo = useRightSidebarUiStore((store) => store.setIsLoadingPublishInfo)
  const setOwner = useRightSidebarUiStore((store) => store.setPublishOwner)
  const setName = useRightSidebarUiStore((store) => store.setPublishName)
  const setVisibility = useRightSidebarUiStore((store) => store.setPublishVisibility)
  const handleVisibilityChange = useCallback((value: string) => {
    if (isRepoVisibility(value)) setVisibility(value)
  }, [setVisibility])
  const setDescription = useRightSidebarUiStore((store) => store.setPublishDescription)
  const setAvailability = useRightSidebarUiStore((store) => store.setPublishAvailability)
  const setIsCheckingAvailability = useRightSidebarUiStore((store) => store.setIsCheckingPublishAvailability)
  const setIsPublishing = useRightSidebarUiStore((store) => store.setIsPublishing)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setIsLoadingInfo(true)
    setAvailability(null)
    runDetached("github publish info", onGetGitHubPublishInfo()
      .then((result) => {
        if (cancelled) return
        setInfo(result)
        setOwner(result.owners[0] ?? result.activeAccountLogin ?? "")
        setName(result.suggestedRepoName)
        setVisibility("private")
        setDescription("")
      }, onRejected((error) => {
        if (cancelled) return
        reportCommandFailure(error)
      }))
      .finally(() => {
        if (cancelled) return
        setIsLoadingInfo(false)
      }))
    return () => {
      cancelled = true
    }
  }, [onGetGitHubPublishInfo, open, setAvailability, setDescription, setInfo, setIsLoadingInfo, setName, setOwner, setVisibility])

  useEffect(() => {
    if (!open || !info?.ghInstalled || !info.authenticated) {
      return
    }
    const trimmedOwner = owner.trim()
    const trimmedName = name.trim()
    if (!trimmedOwner || !trimmedName) {
      setAvailability(null)
      return
    }

    let cancelled = false
    setIsCheckingAvailability(true)
    const timeoutId = timer.setTimeout(() => {
      runDetached("github repo availability", onCheckGitHubRepoAvailability({ owner: trimmedOwner, name: trimmedName })
        .then((result) => {
          if (cancelled) return
          setAvailability(result)
        }, onRejected((error) => {
          if (cancelled) return
          setAvailability({ available: false, message: errorMessage(error) })
        }))
        .finally(() => {
          if (cancelled) return
          setIsCheckingAvailability(false)
        }))
    }, 250)

    return () => {
      cancelled = true
      timer.clearTimeout(timeoutId)
    }
  }, [info?.authenticated, info?.ghInstalled, name, onCheckGitHubRepoAvailability, open, owner, setAvailability, setIsCheckingAvailability, timer])

  function launchPublish() {
    runPendingAction(pendingActionKey("chat.publishToGitHub", owner.trim(), name.trim()), handlePublish)
  }

  async function handlePublish() {
    if (!owner.trim() || !name.trim()) return
    setIsPublishing(true)
    try {
      const result = await onPublish({
        owner: owner.trim(),
        name: name.trim(),
        visibility,
        description,
      })
      if (result?.ok) {
        onOpenChange(false)
      }
    } finally {
      setIsPublishing(false)
    }
  }

  const canPublish = Boolean(
    info?.ghInstalled
    && info.authenticated
    && owner.trim()
    && name.trim()
    && availability?.available
    && !isCheckingAvailability
    && !isPublishing
  )

  let availabilityIndicator: ReactNode
  if (isCheckingAvailability) {
    availabilityIndicator = (
      <div className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-muted-foreground">
        <LoaderCircle className="size-4 animate-spin" />
      </div>
    )
  } else if (availability) {
    availabilityIndicator = (
      <div className="absolute inset-y-0 right-2 flex items-center">
        <Tooltip delayDuration={0}>
          <TooltipTrigger asChild>
            <button
              type="button"
              tabIndex={-1}
              aria-label={availability.message}
              className={cn(
                "flex size-6 items-center justify-center rounded-md",
                availability.available
                  ? "text-success-text"
                  : "text-destructive"
              )}
            >
              {availability.available ? <Check className="size-4" /> : <AlertTriangle className="size-4" />}
            </button>
          </TooltipTrigger>
          <TooltipContent>{availability.message}</TooltipContent>
        </Tooltip>
      </div>
    )
  } else {
    availabilityIndicator = null
  }

  let infoContent: ReactNode
  if (isLoadingInfo) {
    infoContent = (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <LoaderCircle className="size-4 animate-spin" />
        <span>Checking GitHub CLI…</span>
      </div>
    )
  } else if (info && !info.ghInstalled) {
    infoContent = (
      <div className="space-y-2 text-sm text-muted-foreground">
        <p>GitHub CLI is not installed.</p>
        <div className="rounded-[9px] bg-pre-bg px-3 py-2 font-mono text-xs text-foreground">
          brew install gh
        </div>
        <p>Then run:</p>
        <div className="rounded-[9px] bg-pre-bg px-3 py-2 font-mono text-xs text-foreground">
          gh auth login
        </div>
      </div>
    )
  } else if (info && !info.authenticated) {
    infoContent = (
      <div className="space-y-2 text-sm text-muted-foreground">
        <p>GitHub CLI is installed but not signed in.</p>
        <div className="rounded-[9px] bg-pre-bg px-3 py-2 font-mono text-xs text-foreground">
          gh auth login
        </div>
      </div>
    )
  } else {
    infoContent = (
      <>
        <div className="space-y-2">
          <Select value={owner} onValueChange={setOwner}>
            <SelectTrigger className="pl-[11px] [&>span]:flex [&>span]:items-center [&>span]:gap-2">
              <SelectValue placeholder="Select owner" />
            </SelectTrigger>
            <SelectContent>
              {(info?.owners ?? []).map((candidate) => (
                <SelectItem key={candidate} value={candidate}>
                  <span className="flex items-center gap-2">
                    {candidate === info?.activeAccountLogin ? (
                      <UserRound className="size-4 text-muted-foreground" />
                    ) : (
                      <Building2 className="size-4 text-muted-foreground" />
                    )}
                    <span className="pl-[1px]">{candidate}</span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <div className="relative">
            <Input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="my-repo"
              className="pl-9 pr-10"
            />
            <PencilLine className="pointer-events-none absolute inset-y-0 left-3 my-auto size-4 text-muted-foreground" />
            {availabilityIndicator}
          </div>
        </div>
        <div className="space-y-2">
          <div className="relative">
            <FileText className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground" />
            <Textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={3}
              placeholder="Optional description"
              className="pl-9 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            />
          </div>
        </div>
        <div className="space-y-2">
          <Select value={visibility} onValueChange={handleVisibilityChange}>
            <SelectTrigger className="pl-[11px] [&>span]:flex [&>span]:items-center [&>span]:gap-2">
              <SelectValue placeholder="Select visibility" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="private">
                <span className="flex items-center gap-2">
                  <Lock className="size-4 text-muted-foreground" />
                  <span className="pl-[1px]">Private</span>
                </span>
              </SelectItem>
              <SelectItem value="public">
                <span className="flex items-center gap-2">
                  <Globe className="size-4 text-muted-foreground" />
                  <span className="pl-[1px]">Public</span>
                </span>
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
      </>
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm" className="max-w-[min(92vw,475px)]" returnFocusRef={returnFocusRef}>
        <DialogBody className="space-y-2">
          <div className="space-y-1">
            <DialogTitle>Push to GitHub</DialogTitle>
            <DialogDescription>Create a GitHub repository from this local project using GitHub CLI.</DialogDescription>
          </div>
          {infoContent}
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button size="sm" disabled={!canPublish} onClick={launchPublish}>
            {isPublishing ? (
              <>
                <LoaderCircle className="mr-1.5 size-3.5 animate-spin" />
                Publishing…
              </>
            ) : (
              "Push to GitHub"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function MergeBranchModal({
  open,
  onOpenChange,
  branchList,
  currentBranchName,
  onPreviewMergeBranch,
  onMergeBranch,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  branchList: ChatBranchListResult | null
  currentBranchName?: string
  onPreviewMergeBranch: (branch: ChatBranchListEntry) => Promise<ChatMergePreviewResult>
  onMergeBranch: (branch: ChatBranchListEntry) => Promise<ChatMergeBranchResult | null>
}) {
  const query = useRightSidebarUiStore((store) => store.mergeBranchQuery)
  const selectedName = useRightSidebarUiStore((store) => store.mergeBranchSelectedName)
  const preview = useRightSidebarUiStore((store) => store.mergePreview)
  const previewError = useRightSidebarUiStore((store) => store.mergePreviewError)
  const isPreviewLoading = useRightSidebarUiStore((store) => store.isMergePreviewLoading)
  const isMerging = useRightSidebarUiStore((store) => store.isMergeBranching)
  const setQuery = useRightSidebarUiStore((store) => store.setMergeBranchQuery)
  const setSelectedName = useRightSidebarUiStore((store) => store.setMergeBranchSelectedName)
  const setPreview = useRightSidebarUiStore((store) => store.setMergePreview)
  const setPreviewError = useRightSidebarUiStore((store) => store.setMergePreviewError)
  const setIsPreviewLoading = useRightSidebarUiStore((store) => store.setIsMergePreviewLoading)
  const setIsMerging = useRightSidebarUiStore((store) => store.setIsMergeBranching)
  const resetMergeBranchModal = useRightSidebarUiStore((store) => store.resetMergeBranchModal)
  const resetMergePreview = useRightSidebarUiStore((store) => store.resetMergePreview)

  const groupedEntries = useMemo(() => {
    if (!branchList) {
      return { defaultBranch: undefined, recent: [], other: [] }
    }
    return getMergeBranchGroups(branchList, currentBranchName)
  }, [branchList, currentBranchName])

  const visible = useMemo(() => filterMergeBranchGroups(groupedEntries, query), [groupedEntries, query])

  const selectedEntry = useMemo(() => {
    if (!selectedName) return null
    return [groupedEntries.defaultBranch, ...groupedEntries.recent, ...groupedEntries.other]
      .find((entry): entry is ChatBranchListEntry => entry !== undefined && entry.name === selectedName) ?? null
  }, [groupedEntries.defaultBranch, groupedEntries.other, groupedEntries.recent, selectedName])

  useEffect(() => {
    if (!open) {
      resetMergeBranchModal()
    }
  }, [open, resetMergeBranchModal])

  useEffect(() => {
    if (!open || !selectedEntry) {
      resetMergePreview()
      return
    }

    let cancelled = false
    setPreview(null)
    setPreviewError(null)
    setIsPreviewLoading(true)

    void onPreviewMergeBranch(selectedEntry)
      .then((result) => {
        if (cancelled) return
        setPreview(result)
      })
      .catch((error) => {
        if (cancelled) return
        setPreviewError(errorMessage(error))
      })
      .finally(() => {
        if (cancelled) return
        setIsPreviewLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [onPreviewMergeBranch, open, resetMergePreview, selectedEntry, setIsPreviewLoading, setPreview, setPreviewError])

  const mergeDisabled = !selectedEntry || !preview || isPreviewLoading || isMerging || preview.status !== "mergeable"

  function launchMerge() {
    if (!selectedEntry) return
    runPendingAction(pendingActionKey("chat.mergeBranch", selectedEntry.id), handleMerge)
  }

  async function handleMerge() {
    if (!selectedEntry || mergeDisabled) return
    setIsMerging(true)
    try {
      const result = await onMergeBranch(selectedEntry)
      if (result?.ok) {
        onOpenChange(false)
      }
    } finally {
      setIsMerging(false)
    }
  }

  let previewStatusIcon: ReactNode
  if (preview) {
    if (preview.status === "up_to_date") {
      previewStatusIcon = <Check className="mt-1 size-3.5 shrink-0 text-success-text" />
    } else if (preview.status === "conflicts") {
      previewStatusIcon = <AlertTriangle className="mt-1 size-3.5 shrink-0 text-warning-text" />
    } else if (preview.status === "mergeable") {
      previewStatusIcon = <GitBranchPlus className="mt-1 size-3.5 shrink-0 text-muted-foreground" />
    } else {
      previewStatusIcon = <AlertTriangle className="mt-1 size-3.5 shrink-0 text-destructive" />
    }
  } else {
    previewStatusIcon = null
  }

  let mergePreviewContent: ReactNode
  if (!selectedEntry) {
    mergePreviewContent = (
      <div className="text-sm text-muted-foreground">
        Select a branch to preview the merge.
      </div>
    )
  } else if (isPreviewLoading) {
    mergePreviewContent = (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <LoaderCircle className="size-3.5 animate-spin" />
        <span>Checking merge preview…</span>
      </div>
    )
  } else if (previewError) {
    mergePreviewContent = (
      <div className="text-sm text-destructive">
        {previewError}
      </div>
    )
  } else if (preview) {
    mergePreviewContent = (
      <div className="flex items-start gap-2">
        {previewStatusIcon}
        <div className="min-w-0 space-y-1">
          <div className="text-sm font-medium text-foreground">{preview.message}</div>
          {preview.detail ? (
            <div className="line-clamp-2 whitespace-pre-wrap text-xs text-muted-foreground">{preview.detail}</div>
          ) : null}
        </div>
      </div>
    )
  } else {
    mergePreviewContent = (
      <div className="text-sm text-muted-foreground">
        Preview unavailable.
      </div>
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm" className="max-w-[min(92vw,475px)]">
        <DialogBody className="flex min-h-0 flex-col gap-3">
          <div className="space-y-1">
            <DialogTitle>Merge into {currentBranchName ?? "current branch"}</DialogTitle>
            <DialogDescription>
              Choose a branch to continue.
            </DialogDescription>
          </div>
          <BranchSearchInput
            value={query}
            onChange={setQuery}
            placeholder="Search branches"
          />
          <div className="max-h-[375px] space-y-3 overflow-y-auto pr-1">
            <BranchListSection
              title="Default Branch"
              entries={visible.defaultBranch ? [visible.defaultBranch] : []}
              emptyLabel="No default branch available."
              selectedName={selectedName}
              onSelect={(entry) => setSelectedName(entry.name)}
            />
            <BranchListSection
              title="Recent Branches"
              entries={visible.recent}
              emptyLabel="No recent branches."
              selectedName={selectedName}
              onSelect={(entry) => setSelectedName(entry.name)}
            />
            <BranchListSection
              title="Other Branches"
              entries={visible.other}
              emptyLabel="No other branches match this search."
              selectedName={selectedName}
              onSelect={(entry) => setSelectedName(entry.name)}
            />
          </div>
          <div className="px-2">
            {mergePreviewContent}
          </div>
        </DialogBody>
        <DialogFooter>
          <div className="flex min-w-0 w-full items-center justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button className="max-w-full min-w-0" size="sm" disabled={mergeDisabled} onClick={launchMerge}>
              {isMerging ? (
                <>
                  <LoaderCircle className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  Merging…
                </>
              ) : (
                <span className="block max-w-full truncate">Merge</span>
              )}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function BranchSwitcher({
  ownerKey,
  currentBranchName,
  onListBranches,
  onPreviewMergeBranch,
  onMergeBranch,
  onCheckoutBranch,
  onCreateBranch,
}: {
  ownerKey: string
  currentBranchName?: string
  onListBranches: () => Promise<ChatBranchListResult>
  onPreviewMergeBranch: (branch: ChatBranchListEntry) => Promise<ChatMergePreviewResult>
  onMergeBranch: (branch: ChatBranchListEntry) => Promise<ChatMergeBranchResult | null>
  onCheckoutBranch: (branch: ChatBranchListEntry) => Promise<void>
  onCreateBranch: () => Promise<void>
}) {
  const open = useRightSidebarUiStore((store) => store.branchSwitcherOpen)
  const mergeModalOpen = useRightSidebarUiStore((store) => store.mergeModalOpen)
  const isLoading = useRightSidebarUiStore((store) => store.branchSwitcherIsLoading)
  const isMutating = useRightSidebarUiStore((store) => store.branchSwitcherIsMutating)
  const query = useRightSidebarUiStore((store) => store.branchSwitcherQuery)
  const entryView = useRightSidebarUiStore((store) => store.branchSwitcherEntryView)
  const branchList = useRightSidebarUiStore((store) => store.branchList)
  const error = useRightSidebarUiStore((store) => store.branchSwitcherError)
  const setOpen = useRightSidebarUiStore((store) => store.setBranchSwitcherOpen)
  const setMergeModalOpen = useRightSidebarUiStore((store) => store.setMergeModalOpen)
  const setIsLoading = useRightSidebarUiStore((store) => store.setBranchSwitcherIsLoading)
  const setIsMutating = useRightSidebarUiStore((store) => store.setBranchSwitcherIsMutating)
  const setQuery = useRightSidebarUiStore((store) => store.setBranchSwitcherQuery)
  const setEntryView = useRightSidebarUiStore((store) => store.setBranchSwitcherEntryView)
  const handleEntryViewChange = useCallback((value: string) => {
    if (isEntryView(value)) setEntryView(value)
  }, [setEntryView])
  const setBranchList = useRightSidebarUiStore((store) => store.setBranchList)
  const setError = useRightSidebarUiStore((store) => store.setBranchSwitcherError)

  useEffect(() => {
    if (!open) return
    setIsLoading(true)
    setError(null)
    void onListBranches()
      .then((result) => setBranchList(result))
      .catch((loadError) => {
        setError(errorMessage(loadError))
      })
      .finally(() => {
        setIsLoading(false)
      })
  }, [onListBranches, open, setBranchList, setError, setIsLoading])

  const { currentName, recent, local, remote, pullRequests, totalPullRequestCount } =
    deriveBranchListSnapshot(branchList ?? null, currentBranchName, query)

  const checkoutScope = pendingActionKey("chat.checkoutBranch", ownerKey)
  const createBranchKey = pendingActionKey("chat.createBranch", ownerKey)
  const isCreatingBranch = usePendingAction(createBranchKey)

  function launchCheckout(entry: ChatBranchListEntry) {
    runPendingAction(pendingActionKey(checkoutScope, entry.id), () => handleCheckout(entry))
  }

  function launchCreate() {
    runPendingAction(createBranchKey, handleCreate)
  }

  async function handleCheckout(entry: ChatBranchListEntry) {
    setIsMutating(true)
    try {
      await onCheckoutBranch(entry)
      setOpen(false)
      setQuery("")
      setEntryView("branches")
    } finally {
      setIsMutating(false)
    }
  }

  async function handleCreate() {
    setIsMutating(true)
    try {
      await onCreateBranch()
      setOpen(false)
      setQuery("")
      setEntryView("branches")
    } finally {
      setIsMutating(false)
    }
  }

  function openMergeModal() {
    setOpen(false)
    setMergeModalOpen(true)
  }

  let pullRequestsEmptyLabel: string
  if (branchList?.pullRequestsStatus === "error") {
    pullRequestsEmptyLabel = branchList.pullRequestsError ?? "Could not load pull requests."
  } else if (branchList?.pullRequestsStatus === "unavailable") {
    pullRequestsEmptyLabel = "Pull requests unavailable for this repository."
  } else {
    pullRequestsEmptyLabel = "No open pull requests."
  }

  let branchListContent: ReactNode
  if (isLoading) {
    branchListContent = (
      <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
        <LoaderCircle className="h-4 w-4 animate-spin" />
        <span>Loading branches…</span>
      </div>
    )
  } else if (error) {
    branchListContent = (
      <div className="rounded-[9px] border border-card-border px-3 py-2 text-sm text-muted-foreground">{error}</div>
    )
  } else if (entryView === "pull_requests") {
    branchListContent = (
      <BranchListSection
        title="Open PRs"
        entries={pullRequests}
        emptyLabel={pullRequestsEmptyLabel}
        disabled={isMutating}
        stickyTitle
        pendingScope={checkoutScope}
        onSelect={launchCheckout}
      />
    )
  } else {
    branchListContent = (
      <div className="space-y-3">
        <BranchListSection
          title="Recent"
          entries={recent}
          emptyLabel="No recent branches."
          disabled={isMutating}
          stickyTitle
          pendingScope={checkoutScope}
          onSelect={launchCheckout}
        />
        <BranchListSection
          title="Local"
          entries={local}
          emptyLabel="No local branches."
          disabled={isMutating}
          stickyTitle
          pendingScope={checkoutScope}
          onSelect={launchCheckout}
        />
        <BranchListSection
          title="Remote"
          entries={remote}
          emptyLabel="No remote branches."
          disabled={isMutating}
          stickyTitle
          pendingScope={checkoutScope}
          onSelect={launchCheckout}
        />
      </div>
    )
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="flex min-w-0 max-w-full cursor-pointer items-center gap-1.5 rounded-[9px] px-2 py-1.5 text-sm text-foreground transition-colors duration-150 hover:bg-hover focus-visible:outline-2 focus-visible:outline-brand motion-reduce:transition-none"
          aria-label={`${currentBranchName ?? "Detached HEAD"}, open branch switcher`}
        >
          <GitBranch className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{currentBranchName ?? "Detached HEAD"}</span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[320px] p-2">
        <div className="space-y-2">
          <BranchSearchInput
            value={query}
            onChange={setQuery}
            placeholder={entryView === "pull_requests" ? "Search pull requests" : "Search branches"}
            disabled={isLoading || isMutating}
            trailingAction={(
              <Button
                variant="ghost"
                size="sm"
                onClick={launchCreate}
                disabled={isLoading || isMutating}
                pending={isCreatingBranch}
                className="h-7 px-2 text-xs hover:!bg-transparent hover:!border-border/0"
              >
                + New
              </Button>
            )}
          />
          <SegmentedControl
            value={entryView}
            onValueChange={handleEntryViewChange}
            size="sm"
            className="w-full"
            optionClassName="flex-1 justify-center"
            options={[
              { value: "branches", label: "Branches" },
              { value: "pull_requests", label: `Open PRs ${totalPullRequestCount}` },
            ]}
          />
          <div className="max-h-[420px] overflow-y-auto pr-1.5 -mr-[8px]">
            {branchListContent}
          </div>
          {currentName ? (
            <Button
              variant="default"
              size="sm"
              disabled={isLoading || isMutating || Boolean(error)}
              onClick={openMergeModal}
              className="h-9 w-full justify-center px-3 text-sm"
            >
              <span className="block max-w-full truncate">
                <GitMerge className="mr-1.5 inline h-3.5 w-3.5 shrink-0" />
                Merge branch into {currentName}...
              </span>
            </Button>
          ) : null}
        </div>
      </PopoverContent>
      <MergeBranchModal
        open={mergeModalOpen}
        onOpenChange={setMergeModalOpen}
        branchList={branchList}
        currentBranchName={currentName}
        onPreviewMergeBranch={onPreviewMergeBranch}
        onMergeBranch={onMergeBranch}
      />
    </Popover>
  )
}

function DiffFileCard({
  file,
  rootRef,
  projectId,
  ownerKey,
  isCollapsed,
  isChecked,
  editorLabel,
  diffRenderMode,
  wrapLines,
  onToggleCollapsed,
  onToggleChecked,
  fileActions,
  patch,
  patchError,
  isPatchLoading,
  onLoadPatch,
  ports,
}: {
  file: DiffFile
  rootRef: RefObject<HTMLElement | null>
  projectId: string | null
  ownerKey: string
  isCollapsed: boolean
  isChecked: boolean
  editorLabel: string
  diffRenderMode: DiffRenderMode
  wrapLines: boolean
  onToggleCollapsed: () => void
  onToggleChecked: () => void
  fileActions: DiffFileActions
  patch?: string
  patchError?: string
  isPatchLoading: boolean
  onLoadPatch: (path: string) => Promise<string>
  ports?: RightSidebarPorts
}) {
  const dom = ports?.dom ?? domAdapter
  const canIgnore = canIgnoreDiffFile(file)
  const canIgnoreFolder = canIgnoreDiffFolder(file)
  const selectedAttachmentId = DiffFileCardStore.useScopedStore((state) => state.selectedAttachmentId)
  const setSelectedAttachmentId = DiffFileCardStore.useScopedStore((state) => state.setSelectedAttachmentId)
  const cardRef = useRef<HTMLDivElement | null>(null)
  const autoLoadPatchKeyRef = useRef<string | null>(null)
  const { sentinelRef, isStuck } = useStickyState<HTMLDivElement>({
    rootRef,
    disabled: isCollapsed,
  })
  const previewAttachment = useMemo(() => getDiffPreviewAttachment(projectId, file), [file, projectId])
  const hasPreviewAttachment = previewAttachment !== null
  const shouldLoadPatchWhenVisible = shouldLoadDiffPatchNow({
    isCollapsed,
    hasPreviewAttachment,
    patch,
    patchError,
    isPatchLoading,
  })

  useEffect(() => {
    if (!shouldLoadPatchWhenVisible) {
      return
    }

    const autoLoadKey = `${file.path}\u0000${file.patchDigest}`
    if (autoLoadPatchKeyRef.current === autoLoadKey) {
      return
    }

    autoLoadPatchKeyRef.current = autoLoadKey
    runDetached("diff patch prefetch", onLoadPatch(file.path))
  }, [file.patchDigest, file.path, onLoadPatch, shouldLoadPatchWhenVisible])

  const fileActionKey = pendingActionKey("diff.fileAction", ownerKey, file.path)
  const isFileActionPending = usePendingAction(fileActionKey)

  function runFileAction(action: (path: string) => Promise<void>) {
    runPendingAction(fileActionKey, () => action(file.path))
  }

  function handleAttachmentClick(attachment: ChatAttachment) {
    const target = classifyAttachmentPreview(attachment)
    if (target.openInNewTab) {
      dom.openWindow(new URL(attachment.contentUrl, dom.getOrigin()).toString(), "_blank", "noopener,noreferrer")
      return
    }
    setSelectedAttachmentId(attachment.id)
  }

  function handleToggleRequest() {
    if (!isCollapsed) {
      onToggleCollapsed()
      return
    }

    if (hasPreviewAttachment || patch !== undefined) {
      onToggleCollapsed()
      return
    }

    if (isPatchLoading) {
      return
    }

    const shouldLoadBeforeExpand = patchError !== undefined || shouldLoadDiffPatchNow({
      isCollapsed: false,
      hasPreviewAttachment,
      patch,
      patchError,
      isPatchLoading,
    })
    if (!shouldLoadBeforeExpand) {
      onToggleCollapsed()
      return
    }

    runPendingAction(pendingActionKey("project.readDiffPatch", ownerKey, file.path), async () => {
      await onLoadPatch(file.path)
      onToggleCollapsed()
    })
  }

  let collapseIcon: ReactNode
  if (isPatchLoading && isCollapsed && !previewAttachment) {
    collapseIcon = <LoaderCircle className="h-3.5 w-3.5 shrink-0 animate-spin" />
  } else if (isCollapsed) {
    collapseIcon = <ChevronDown className="h-3.5 w-3.5 shrink-0" />
  } else {
    collapseIcon = <ChevronUp className="h-3.5 w-3.5 shrink-0" />
  }

  let patchContent: ReactNode
  if (previewAttachment) {
    patchContent = (
      <div className="flex justify-center p-3">
        {previewAttachment.kind === "image" ? (
          <AttachmentImageCard
            attachment={previewAttachment}
            onClick={() => handleAttachmentClick(previewAttachment)}
          />
        ) : (
          <AttachmentFileCard
            attachment={previewAttachment}
            onClick={() => handleAttachmentClick(previewAttachment)}
          />
        )}
      </div>
    )
  } else if (isPatchLoading) {
    patchContent = (
      <div className="flex items-center justify-center px-3 py-8 text-sm text-muted-foreground">
        <LoaderCircle className="mr-2 h-4 w-4 animate-spin" />
        Loading diff...
      </div>
    )
  } else if (patchError) {
    patchContent = (
      <div className="px-3 py-4 text-sm text-destructive">{patchError}</div>
    )
  } else if (patch !== undefined) {
    patchContent = (
      <Suspense fallback={<div className="px-3 py-8 text-center text-sm text-muted-foreground">Preparing diff…</div>}>
        <PatchDiff
          patch={patch}
          options={{
            diffStyle: diffRenderMode,
            disableFileHeader: true,
            disableBackground: false,
            overflow: wrapLines ? "wrap" : "scroll",
            lineDiffType: "word",
            diffIndicators: "classic",
          }}
        />
      </Suspense>
    )
  } else {
    patchContent = (
      <div className="px-3 py-4 text-sm text-muted-foreground">Diff unavailable.</div>
    )
  }

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div ref={cardRef} key={file.path} aria-busy={isFileActionPending || undefined} className="relative rounded-[14px] border border-card-border bg-card">
          {!isCollapsed ? <div ref={sentinelRef} className="pointer-events-none absolute inset-x-0 top-0 h-px" aria-hidden="true" /> : null}
          <div
            role="button"
            tabIndex={0}
            onClick={handleToggleRequest}
            onKeyDown={(event) => {
              if (event.key !== "Enter" && event.key !== " ") return
              event.preventDefault()
              handleToggleRequest()
            }}
            className={cn(
              "group/header sticky top-0 z-20 flex cursor-pointer items-center justify-between gap-3 bg-card py-2 pl-[11px] pr-2.5 text-sm text-foreground transition-colors duration-150 hover:bg-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand motion-reduce:transition-none",
              !isCollapsed && !isStuck && "rounded-t-[13px]",
              isCollapsed && "rounded-[13px]",
              !isCollapsed && "border-b border-border"
            )}
          >
            <div className="flex min-w-0 items-center">
              <StageCheckbox
                checked={isChecked}
                onClick={onToggleChecked}
              />
              <div className="ml-[9px] mr-1 min-w-0 truncate font-medium select-none">{file.path}</div>
            </div>
            <div className="flex shrink-0 items-center gap-2 select-none">
              <span className="whitespace-nowrap text-xs font-mono">
                {file.additions > 0 ? <span className={DIFF_ADD_TEXT}>+{file.additions}</span> : null}
                {file.deletions > 0 ? (
                  <span className={cn(DIFF_DEL_TEXT, file.additions > 0 && "ml-2")}>
                    -{file.deletions}
                  </span>
                ) : null}
              </span>
              <button
                type="button"
                aria-label={`Open actions for ${file.path}`}
                onClick={(event) => openContextMenuFromButton(event, dom, cardRef.current)}
                disabled={isFileActionPending}
                className="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-muted-foreground transition-colors hover:bg-card hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand"
              >
                {isFileActionPending ? <Spinner /> : <Ellipsis className="h-3.5 w-3.5 shrink-0" />}
              </button>
              {collapseIcon}
            </div>
          </div>
          {!isCollapsed ? (
            <div className={cn("kanna-diff-patch overflow-hidden rounded-b-[13px] pb-[1px]", DIFF_PATCH_TOKENS)}>
              {patchContent}
            </div>
          ) : null}
          <FilePreviewSheet
            source={
              previewAttachment && selectedAttachmentId === previewAttachment.id
                ? toPreviewSourceFromAttachment(previewAttachment, "user_attachment")
                : null
            }
            open={previewAttachment !== null && selectedAttachmentId === previewAttachment.id}
            onOpenChange={(open) => !open && setSelectedAttachmentId(null)}
          />
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem
          onSelect={(event) => {
            event.stopPropagation()
            runFileAction(fileActions.onOpenFile)
          }}
        >
          <Code className="h-3.5 w-3.5" />
          <span className="text-xs font-medium">Open in {editorLabel}</span>
        </ContextMenuItem>
        <ContextMenuItem
          onSelect={(event) => {
            event.stopPropagation()
            runFileAction(fileActions.onOpenInFinder)
          }}
        >
          <FolderOpen className="h-3.5 w-3.5" />
          <span className="text-xs font-medium">Open in Finder</span>
        </ContextMenuItem>
        <ContextMenuItem
          onSelect={(event) => {
            event.stopPropagation()
            runFileAction(fileActions.onDiscardFile)
          }}
          className="text-destructive hover:bg-destructive/10 focus:bg-destructive/10"
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span className="text-xs font-medium">Discard Changes</span>
        </ContextMenuItem>
        <ContextMenuItem
          disabled={!canIgnore}
          onSelect={(event) => {
            event.stopPropagation()
            if (!canIgnore) return
            runFileAction(fileActions.onIgnoreFile)
          }}
        >
          <Ban className="h-3.5 w-3.5" />
          <span className="text-xs font-medium">Ignore File</span>
        </ContextMenuItem>
        <ContextMenuItem
          disabled={!canIgnoreFolder}
          onSelect={(event) => {
            event.stopPropagation()
            if (!canIgnoreFolder) return
            runFileAction(fileActions.onIgnoreFolder)
          }}
        >
          <Ban className="h-3.5 w-3.5" />
          <span className="text-xs font-medium">Ignore folder...</span>
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem
          onSelect={(event) => {
            event.stopPropagation()
            runFileAction(fileActions.onCopyFilePath)
          }}
        >
          <Copy className="h-3.5 w-3.5" />
          <span className="text-xs font-medium">Copy File Path</span>
        </ContextMenuItem>
        <ContextMenuItem
          onSelect={(event) => {
            event.stopPropagation()
            runFileAction(fileActions.onCopyRelativePath)
          }}
        >
          <Copy className="h-3.5 w-3.5" />
          <span className="text-xs font-medium">Copy Relative Path</span>
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}

const RightSidebarImpl = (props: RightSidebarProps) => props.checkout === null ? <CheckoutLoading /> : <CheckoutPanel {...props} checkout={props.checkout} />

function CheckoutPanel({
  projectId,
  checkout,
  diffs,
  editorLabel,
  diffRenderMode,
  wrapLines,
  fileActions,
  onListBranches,
  onPreviewMergeBranch,
  onMergeBranch,
  onCheckoutBranch,
  onCreateBranch,
  onGenerateCommitMessage,
  onInitializeGit,
  onGetGitHubPublishInfo,
  onCheckGitHubRepoAvailability,
  onSetupGitHub,
  onCommit,
  onSyncWithRemote,
  onLoadPatch,
  onDiffRenderModeChange,
  onWrapLinesChange,
  ports,
}: RightSidebarProps & { checkout: CheckoutIdentity }) {
  const ownerKey = checkout.ownerKey
  const dom = ports?.dom ?? domAdapter
  const hasChanges = diffs.files.length > 0
  const gitActionScope = ownerKey
  const generateKey = pendingActionKey("chat.generateCommitMessage", gitActionScope)
  const syncKey = pendingActionKey("chat.syncBranch", gitActionScope)
  const isGenerating = usePendingAction(generateKey)
  const commitModeInFlight = useRightSidebarUiStore((store) => store.commitModesInFlight[ownerKey] ?? null)
  const isSyncing = usePendingAction(syncKey)
  const isGitHubPublishModalOpen = useRightSidebarUiStore((store) => store.isGitHubPublishModalOpen)
  const patchesByPath = useRightSidebarUiStore((store) => store.patchesByPath)
  const patchErrorsByPath = useRightSidebarUiStore((store) => store.patchErrorsByPath)
  const loadingPatchPaths = useRightSidebarUiStore((store) => store.loadingPatchPaths)
  const setCommitModeInFlight = useRightSidebarUiStore((store) => store.setCommitModeInFlight)
  const setIsGitHubPublishModalOpen = useRightSidebarUiStore((store) => store.setIsGitHubPublishModalOpen)
  const publishTriggerRef = useRef<HTMLButtonElement | null>(null)
  const reconcilePatches = useRightSidebarUiStore((store) => store.reconcilePatches)
  const setPatchLoading = useRightSidebarUiStore((store) => store.setPatchLoading)
  const clearPatchLoading = useRightSidebarUiStore((store) => store.clearPatchLoading)
  const clearPatchError = useRightSidebarUiStore((store) => store.clearPatchError)
  const setPatchResult = useRightSidebarUiStore((store) => store.setPatchResult)
  const setPatchError = useRightSidebarUiStore((store) => store.setPatchError)
  const scrollContainerRef = useRef<HTMLElement | null>(null)
  const filesListRef = useRef<LegendListRef | null>(null)
  const patchDigestsByPathRef = useRef<Record<string, string>>({})
  const filePaths = useMemo(() => diffs.files.map((file) => file.path), [diffs.files])
  const filePathsKey = useMemo(() => filePaths.join("\u0000"), [filePaths])
  const defaultViewMode: SidebarViewMode = hasChanges ? "changes" : "history"
  const viewMode = useRightSidebarStore((store) => (store.projectUi[ownerKey]?.viewMode ?? defaultViewMode))
  const collapsedPaths = useRightSidebarStore((store) => (store.projectUi[ownerKey]?.collapsedPaths ?? EMPTY_CHECKED_PATHS))
  const summary = useRightSidebarStore((store) => (store.projectUi[ownerKey]?.summary ?? ""))
  const description = useRightSidebarStore((store) => (store.projectUi[ownerKey]?.description ?? ""))
  const reconcileCollapsedPaths = useRightSidebarStore((store) => store.reconcileCollapsedPaths)
  const toggleCollapsedPath = useRightSidebarStore((store) => store.toggleCollapsedPath)
  const setViewMode = useRightSidebarStore((store) => store.setViewMode)
  const setCommitDraft = useRightSidebarStore((store) => store.setCommitDraft)
  const setCommitSummary = useRightSidebarStore((store) => store.setCommitSummary)
  const setCommitDescription = useRightSidebarStore((store) => store.setCommitDescription)
  const clearCommitDraft = useRightSidebarStore((store) => store.clearCommitDraft)
  const checkedPaths = useDiffCommitStore((store) => (store.checkedPathsByProjectId[ownerKey] ?? EMPTY_CHECKED_PATHS))
  const reconcileCheckedPaths = useDiffCommitStore((store) => store.reconcileProject)
  const toggleCheckedPath = useDiffCommitStore((store) => store.toggleChecked)
  const toggleAllCheckedPaths = useDiffCommitStore((store) => store.toggleAllChecked)
  const handleToggleCollapsed = useCallback((path: string) => {
    toggleCollapsedPath(ownerKey, path)
  }, [ownerKey, toggleCollapsedPath])

  const handleToggleChecked = useCallback((path: string) => {
    toggleCheckedPath(ownerKey, path)
  }, [ownerKey, toggleCheckedPath])

  const handleToggleAllChecked = useCallback(() => {
    toggleAllCheckedPaths(ownerKey, filePaths)
  }, [ownerKey, toggleAllCheckedPaths, filePaths])

  const handleViewModeChange = useCallback((value: string) => {
    if (isSidebarViewMode(value)) setViewMode(ownerKey, value)
  }, [ownerKey, setViewMode])

  const handleSummaryChange = useCallback((event: ReactChangeEvent<HTMLInputElement>) => {
    setCommitSummary(ownerKey, event.target.value)
  }, [ownerKey, setCommitSummary])

  const handleDescriptionChange = useCallback((event: ReactChangeEvent<HTMLTextAreaElement>) => {
    setCommitDescription(ownerKey, event.target.value)
  }, [ownerKey, setCommitDescription])

  const previousHasChangesRef = useRef(hasChanges)

  useEffect(() => {
    reconcileCollapsedPaths(ownerKey, filePaths)
  }, [filePaths, filePathsKey, ownerKey, reconcileCollapsedPaths])

  useEffect(() => {
    const nextDigestsByPath = Object.fromEntries(diffs.files.map((file) => [ownedPathKey(ownerKey, file.path), file.patchDigest]))
    const isCurrentDigest = (path: string) => patchDigestsByPathRef.current[path] === nextDigestsByPath[path]
    reconcilePatches(filePaths.map((path) => ownedPathKey(ownerKey, path)), isCurrentDigest)
    patchDigestsByPathRef.current = nextDigestsByPath
  }, [diffs.files, filePaths, filePathsKey, ownerKey, reconcilePatches])

  useEffect(() => {
    reconcileCheckedPaths(ownerKey, filePaths)
  }, [filePaths, filePathsKey, ownerKey, reconcileCheckedPaths])

  useEffect(() => {
    const previousHasChanges = previousHasChangesRef.current
    if (previousHasChanges !== hasChanges) {
      setViewMode(ownerKey, hasChanges ? "changes" : "history")
      previousHasChangesRef.current = hasChanges
      return
    }
    previousHasChangesRef.current = hasChanges
  }, [hasChanges, ownerKey, setViewMode])

  const selectedPaths = useMemo(
    () => diffs.files.filter((file) => checkedPaths[file.path] ?? true).map((file) => file.path),
    [checkedPaths, diffs.files]
  )
  const selectedCount = selectedPaths.length
  const allSelected = diffs.files.length > 0 && selectedCount === diffs.files.length
  const someSelected = selectedCount > 0 && selectedCount < diffs.files.length
  const trimmedSummary = summary.trim()
  const hasSummary = trimmedSummary.length > 0
  const isCommitting = commitModeInFlight !== null
  const isBusy = isGenerating || isCommitting
  const branchHistory = diffs.branchHistory?.entries ?? []
  const {
    syncAction,
    compareUrl,
    canOpenPullRequest,
    primaryCommitMode,
    isPublishedBranch,
    hasRemoteOrigin,
    behindCount,
    aheadCount,
    resolvedBranchName,
  } = deriveRepositorySnapshot(diffs)
  const canGenerate = diffs.status === "ready"
    && selectedCount > 0
    && !isBusy
  const canCommit = diffs.status === "ready"
    && selectedCount > 0
    && hasSummary
    && !isBusy

  async function handleCommit(mode: DiffCommitMode) {
    if (!canCommit) return
    setCommitModeInFlight(ownerKey, mode)
    try {
      const result = await onCommit({
        paths: selectedPaths,
        summary: trimmedSummary,
        description: description.trim(),
        mode,
      })
      if (result?.ok || result?.localCommitCreated) {
        clearCommitDraft(ownerKey)
      }
    } finally {
      setCommitModeInFlight(ownerKey, null)
    }
  }

  async function handleGenerate() {
    if (!canGenerate) return
    const result = await onGenerateCommitMessage({ paths: selectedPaths })
    setCommitDraft(ownerKey, {
      summary: result.subject,
      description: result.body,
    })
  }

  const initGitKey = pendingActionKey("chat.initGit", gitActionScope)
  const isInitializingGit = usePendingAction(initGitKey)

  function launchCommit(mode: DiffCommitMode) {
    runPendingAction(pendingActionKey("chat.commitDiffs", gitActionScope), () => handleCommit(mode))
  }

  function launchGenerate() {
    runPendingAction(generateKey, handleGenerate)
  }

  function launchPrimaryCommitAction() {
    if (hasSummary) {
      launchCommit(primaryCommitMode)
      return
    }
    launchGenerate()
  }

  function launchSync(action: GitSyncAction = syncAction) {
    runPendingAction(syncKey, () => handleSync(action))
  }

  function launchInitGit() {
    runPendingAction(initGitKey, onInitializeGit)
  }

  function handleCommitKeyDown(event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) {
    if (!(event.metaKey || event.ctrlKey) || event.key !== "Enter") {
      return
    }
    event.preventDefault()
    launchPrimaryCommitAction()
  }

  async function handleSync(action: GitSyncAction = syncAction) {
    if (diffs.status !== "ready") return
    await onSyncWithRemote(action)
  }

  const handleLoadPatch = useCallback(async (path: string) => {
    const key = ownedPathKey(ownerKey, path)
    const { patchesByPath: currentPatches, loadingPatchPaths: currentLoading } = useRightSidebarUiStore.getState()
    if (currentPatches[key] !== undefined || currentLoading[key]) {
      return currentPatches[key] ?? ""
    }

    setPatchLoading(key)
    clearPatchError(key)

    try {
      const patch = await onLoadPatch(path)
      setPatchResult(key, patch)
      const digest = diffs.files.find((file) => file.path === path)?.patchDigest
      if (digest) {
        patchDigestsByPathRef.current = {
          ...patchDigestsByPathRef.current,
          [key]: digest,
        }
      }
      return patch
    } catch (error) {
      const message = errorMessage(error)
      setPatchError(key, message)
      throw error
    } finally {
      clearPatchLoading(key)
    }
  }, [clearPatchError, clearPatchLoading, diffs.files, onLoadPatch, ownerKey, setPatchError, setPatchLoading, setPatchResult])

  const diffFileKey = useCallback((file: DiffFile) => file.path, [])

  const renderDiffFileItem = useCallback(
    ({ item: file }: { item: DiffFile }) => {
      const isCollapsed = collapsedPaths[file.path] ?? true
      const isChecked = checkedPaths[file.path] ?? true
      return (
        <div className="pb-2">
          <DiffFileCardStore.Provider init={undefined}>
            <DiffFileCard
              file={file}
              rootRef={scrollContainerRef}
              projectId={projectId}
              ownerKey={ownerKey}
              isCollapsed={isCollapsed}
              isChecked={isChecked}
              editorLabel={editorLabel}
              diffRenderMode={diffRenderMode}
              wrapLines={wrapLines}
              onToggleCollapsed={() => handleToggleCollapsed(file.path)}
              onToggleChecked={() => handleToggleChecked(file.path)}
              fileActions={fileActions}
              patch={patchesByPath[ownedPathKey(ownerKey, file.path)]}
              patchError={patchErrorsByPath[ownedPathKey(ownerKey, file.path)]}
              isPatchLoading={Boolean(loadingPatchPaths[ownedPathKey(ownerKey, file.path)])}
              onLoadPatch={handleLoadPatch}
              ports={ports}
            />
          </DiffFileCardStore.Provider>
        </div>
      )
    },
    [
      checkedPaths,
      collapsedPaths,
      diffRenderMode,
      editorLabel,
      fileActions,
      handleLoadPatch,
      loadingPatchPaths,
      patchErrorsByPath,
      patchesByPath,
      ports,
      handleToggleChecked,
      handleToggleCollapsed,
      ownerKey,
      projectId,
      wrapLines,
    ],
  )

  useEffect(() => {
    const node = filesListRef.current?.getScrollableNode?.()
    scrollContainerRef.current = node instanceof HTMLElement ? node : null
  }, [viewMode, diffs.files.length])

  const stageCheckboxLabel = allSelected
    ? "Unselect all files from commit"
    : "Select all files for commit"

  let syncButtonArea: ReactNode
  if (diffs.status === "ready") {
    if (!hasRemoteOrigin) {
      syncButtonArea = (
        <Button
          ref={publishTriggerRef}
          variant="default"
          size="sm"
          onClick={() => setIsGitHubPublishModalOpen(true)}
          className="h-7 gap-1.5 px-3 text-xs"
        >
          <GithubMark className="h-3.5 w-3.5" />
          <span>Push to GitHub</span>
        </Button>
      )
    } else if (syncAction === "publish") {
      syncButtonArea = (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => launchSync()}
          disabled={isSyncing}
          className="h-7 gap-1.5 px-2 text-13"
        >
          {isSyncing ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
          <span>Publish Branch</span>
        </Button>
      )
    } else {
      syncButtonArea = (
        <div className="flex items-center gap-1">
          {syncAction === "fetch" ? (
            <Tooltip delayDuration={0}>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => launchSync()}
                  disabled={isSyncing}
                  className="h-7 gap-1.5 px-2 text-13"
                >
                  {isSyncing ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                  <span>Fetch</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent>{formatFetchTooltip(diffs.lastFetchedAt)}</TooltipContent>
            </Tooltip>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => launchSync()}
              disabled={isSyncing}
              className="h-7 gap-1.5 px-2 text-13"
            >
              {isSyncing ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
              <span>Pull</span>
              <span className="inline-flex min-w-4 items-center justify-center rounded-full bg-chip px-1 text-xs text-muted-foreground">
                {behindCount}
              </span>
            </Button>
          )}
          {isPublishedBranch && aheadCount > 0 ? (
            <Button
              variant="default"
              size="sm"
              onClick={() => launchSync("push")}
              disabled={isSyncing}
              className="h-7 gap-1.5 px-2 text-xs"
            >
              {isSyncing ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
              <span>Push</span>
              <span className="inline-flex min-w-4 items-center justify-center rounded-full bg-primary-foreground/15 px-1 text-xs text-primary-foreground">
                {aheadCount}
              </span>
            </Button>
          ) : null}
          {canOpenPullRequest && compareUrl ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                dom.openWindow(compareUrl, "_blank", "noopener,noreferrer")
              }}
              className="h-7 gap-1.5 px-2 text-13"
            >
              <GitPullRequest className="h-3.5 w-3.5" />
              <span>PR</span>
            </Button>
          ) : null}
        </div>
      )
    }
  } else {
    syncButtonArea = null
  }

  let mainContent: ReactNode
  if (diffs.status === "no_repo") {
    mainContent = (
      <div className="flex h-full items-center justify-center px-6 py-3 text-center">
        <div className="flex max-w-[280px] flex-col items-center gap-3">
          <p className="text-sm text-muted-foreground">Initialize git here to start tracking branches, diffs, and history.</p>
          <Button size="sm" pending={isInitializingGit} onClick={launchInitGit}>
            Init Git
          </Button>
        </div>
      </div>
    )
  } else if (viewMode === "history") {
    if (branchHistory.length === 0) {
      mainContent = (
        <div className="flex h-full items-center justify-center px-6 py-3 text-center">
          <p className="text-sm text-muted-foreground">No recent commits on {diffs.branchName ?? "this branch"}.</p>
        </div>
      )
    } else {
      mainContent = (
        <div className="h-full space-y-0.5 overflow-y-auto px-[13px] py-1.5 [scrollbar-gutter:stable]">
          {branchHistory.map((entry, index) => <CommitHistoryRow key={entry.sha} entry={entry} isPendingPush={index < aheadCount} ports={ports} />)}
        </div>
      )
    }
  } else if (diffs.files.length === 0) {
    mainContent = (
      <div className="flex h-full items-center justify-center px-6 py-3 text-center">
        <p className="text-sm text-muted-foreground">No file changes.</p>
      </div>
    )
  } else {
    mainContent = null
  }

  let commitButtonIcon: ReactNode
  if (hasSummary) {
    if (isCommitting) {
      commitButtonIcon = <LoaderCircle strokeWidth={2.5} className="size-3 shrink-0 animate-spin" />
    } else if (primaryCommitMode === "commit_and_push" && diffs.hasUpstream) {
      commitButtonIcon = <Upload strokeWidth={2.5} className="size-3 shrink-0" />
    } else if (primaryCommitMode === "commit_and_push") {
      commitButtonIcon = <GitBranchPlus strokeWidth={2.5} className="size-3 shrink-0" />
    } else {
      commitButtonIcon = <Check strokeWidth={2.5} className="size-3 shrink-0" />
    }
  } else if (isGenerating) {
    commitButtonIcon = <LoaderCircle strokeWidth={2.5} className="size-3 shrink-0 animate-spin" />
  } else {
    commitButtonIcon = <PenLine strokeWidth={2.5} className="size-3 shrink-0" />
  }

  let commitButtonLabel: ReactNode
  if (hasSummary) {
    if (isCommitting) {
      commitButtonLabel = commitModeInFlight === "commit_only" ? "Committing..." : "Committing & Pushing..."
    } else if (primaryCommitMode === "commit_only") {
      commitButtonLabel = <>Commit to <GitBranch strokeWidth={2.5} className="mr-[4.5px] ml-0.5 inline size-3 " />{resolvedBranchName}</>
    } else if (diffs.hasUpstream) {
      commitButtonLabel = <>Commit &amp; push to <GitBranch strokeWidth={2.5} className="mr-[4.5px] ml-0.5 inline size-3 " />{resolvedBranchName}</>
    } else {
      commitButtonLabel = <>Commit &amp; publish <GitBranch strokeWidth={2.5} className="mr-[4.5px] ml-0.5 inline size-3 " />{resolvedBranchName}</>
    }
  } else if (isGenerating) {
    commitButtonLabel = "Generating..."
  } else {
    commitButtonLabel = <>Generate message for <GitBranch strokeWidth={2.5} className="mr-[4.5px] ml-0.5 inline size-3 " />{resolvedBranchName}</>
  }

  return (
    <div className="h-full min-h-0">
      <div className="flex h-full min-h-0 flex-col">
        <div className="flex shrink-0 items-center gap-2 px-[13px] pb-1 pt-2.5">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            {diffs.status === "ready" ? (
              <BranchSwitcher
                ownerKey={ownerKey}
                currentBranchName={diffs.branchName}
                onListBranches={onListBranches}
                onPreviewMergeBranch={onPreviewMergeBranch} onMergeBranch={onMergeBranch}
                onCheckoutBranch={onCheckoutBranch}
                onCreateBranch={onCreateBranch}
              />
            ) : <RepositoryStatusLabel status={diffs.status} />}
          </div>
          {syncButtonArea}
        </div>
        <CheckoutLabel checkout={checkout} />
        <div className="relative flex min-h-0 flex-1 flex-col">
          <div className="sticky top-0 z-30 shrink-0 bg-gradient-to-b from-card to-transparent px-[13px] pt-[6px]">
            <div className="relative h-[40px]  flex min-w-0 items-center justify-center gap-[13px]">
              <div className="grid min-w-0 flex-1 grid-cols-[1fr_auto_1fr] items-center gap-[13px]">
                {viewMode === "changes" ? (
                  <div className={cn("flex items-center gap-2 justify-self-start whitespace-nowrap", INSPECTOR_META)}>
                    <StageCheckbox
                      checked={allSelected}
                      mixed={someSelected}
                      label={stageCheckboxLabel}
                      onClick={handleToggleAllChecked}
                    />
                    <span>{selectedCount} files</span>
                  </div>
                ) : <div />}
                <SegmentedControl
                  value={viewMode}
                  onValueChange={handleViewModeChange}
                  size="sm"
                  optionClassName="flex-1 justify-center"
                  options={[
                    { value: "changes", label: "Changes"},
                    { value: "history", label: "History" },
                  ]}
                />
                {viewMode === "changes" ? (
                  <div className="flex items-center gap-1 justify-self-end">
                    <IconButton
                      label="Unified diff"
                      active={diffRenderMode === "unified"}
                      onClick={() => onDiffRenderModeChange("unified")}
                    >
                      <Rows3 className="h-4 w-4" />
                    </IconButton>
                    <IconButton
                      label="Side-by-side diff"
                      active={diffRenderMode === "split"}
                      onClick={() => onDiffRenderModeChange("split")}
                    >
                      <Columns2 className="h-4 w-4" />
                    </IconButton>
                    <IconButton
                      label={wrapLines ? "Disable word wrap" : "Enable word wrap"}
                      active={wrapLines}
                      onClick={() => onWrapLinesChange(!wrapLines)}
                    >
                      <WrapText className="h-4 w-4" />
                    </IconButton>
                  </div>
                ) : <div />}
              </div>
            </div>
          </div>
          <div className="min-h-0 flex-1">
            {mainContent}
            {diffs.status !== "no_repo" && viewMode !== "history" && diffs.files.length > 0 && (
              <div className="flex h-full min-h-0 flex-col kanna-panel-content-in">
                <LegendList<DiffFile>
                  ref={filesListRef}
                  data={diffs.files}
                  keyExtractor={diffFileKey}
                  renderItem={renderDiffFileItem}
                  extraData={{ collapsedPaths, checkedPaths, patchesByPath, patchErrorsByPath, loadingPatchPaths, diffRenderMode, wrapLines }}
                  estimatedItemSize={44}
                  className="min-h-0 flex-1 overflow-y-auto px-[13px] py-1.5 [scrollbar-gutter:stable]"
                  contentContainerStyle={{ paddingBottom: 16 }}
                />

                {viewMode === "changes" ? (
                  <div data-commit-footer className="shrink-0 border-t border-border bg-card p-[13px]">
                    <div className="mx-auto max-w-[700px] space-y-0">
                      <Input
                        value={summary}
                        onChange={handleSummaryChange}
                        onKeyDown={handleCommitKeyDown}
                        placeholder="Commit message (override)"
                        className="rounded-t-[9px] rounded-b-none px-3"
                        disabled={isBusy || diffs.status !== "ready"}
                      />
                      <Textarea
                        value={description}
                        onChange={handleDescriptionChange}
                        onKeyDown={handleCommitKeyDown}
                        placeholder="Description"
                        rows={3}
                        className="-mt-px mb-2 rounded-t-none rounded-b-[9px] px-3 outline-none focus-visible:outline-2 focus-visible:outline-brand"
                        disabled={isBusy || diffs.status !== "ready"}
                      />
                      <ContextMenu>
                        <ContextMenuTrigger asChild>
                          <Button
                            type="button"
                            className="w-full"
                            disabled={hasSummary ? !canCommit : !canGenerate}
                            onClick={launchPrimaryCommitAction}
                          >
                            <span className="flex min-w-0 items-center gap-1.5">
                              {commitButtonIcon}
                              <span className="min-w-0 truncate text-left">
                                {commitButtonLabel}
                              </span>
                            </span>
                          </Button>
                        </ContextMenuTrigger>
                        {diffs.hasUpstream ? (
                          <ContextMenuContent>
                            <ContextMenuItem
                              disabled={!hasSummary || !canCommit}
                              onSelect={(event) => {
                                event.stopPropagation()
                                launchCommit("commit_only")
                              }}
                            >
                              Commit Only
                            </ContextMenuItem>
                          </ContextMenuContent>
                        ) : null}
                      </ContextMenu>
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </div>
        </div>
        <GitHubPublishModal
          open={isGitHubPublishModalOpen}
          onOpenChange={setIsGitHubPublishModalOpen}
          onGetGitHubPublishInfo={onGetGitHubPublishInfo}
          onCheckGitHubRepoAvailability={onCheckGitHubRepoAvailability}
          onPublish={onSetupGitHub}
          returnFocusRef={publishTriggerRef}
          ports={ports}
        />
      </div>
    </div>
  )
}

export const RightSidebar = memo(RightSidebarImpl)
