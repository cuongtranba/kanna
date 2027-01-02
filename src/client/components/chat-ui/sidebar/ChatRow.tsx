import { type MouseEvent, type ReactNode, memo } from "react"
import { Archive, BellOff, Check, ShieldAlert, Split } from "lucide-react"
import type { KannaStatus, SidebarChatRow } from "#shared/types.ts"
import { Button } from "#client/components/ui/button.tsx"
import { Kbd } from "#client/components/ui/kbd.tsx"
import { HoverHint } from "#client/components/ui/truncated-text.tsx"
import { SessionMark } from "#client/components/ui/session-mark.tsx"
import { WorkspaceIcon, type WorkspaceIconName } from "#client/components/workspace/WorkspaceIcon.tsx"
import { cn } from "#client/lib/utils.ts"
import { formatCompactDuration, formatLiveDuration } from "#client/lib/formatDuration.ts"
import { IN_LINE_LABEL, statusLabel, statusMotionClass } from "#client/lib/statusLabel.ts"
import { formatBackgroundWork } from "#shared/background-work.ts"
import { chatStatusIndicator, sessionStateBadge } from "#client/lib/chatStatusIndicator.ts"
import { selectIsSpawning, useNewSessionStore } from "#client/stores/newSessionStore.ts"
import { runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { useIsInLine } from "#client/stores/runsStore.ts"
import { useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import { useOptionalKannaSocket } from "#client/app/KannaSocketProvider.tsx"
import { RAIL_BUTTON_CLASS } from "#client/app/rail/railButton.ts"
import { surfaceCommandError } from "#client/lib/commandFeedback.ts"
import { DEFAULT_PEER_INBOUND_MODE, resolvePeerInbound } from "#shared/peer-messaging/inbound.ts"
import { Spinner } from "#client/components/ui/spinner.tsx"
import { ChatRowMenu } from "#client/components/chat-ui/sidebar/Menus.tsx"
import { chatRowActionKey, useChatRowPending, type ChatRowAction } from "#client/components/chat-ui/sidebar/sidebarPendingActions.ts"

export type SelectionGesture = "toggle" | "range"

interface Props {
  chat: SidebarChatRow
  activeChatId: string | null
  nowMs: number
  shortcutHint?: string | null
  showShortcutHint?: boolean
  onSelectChat: (chatId: string) => void
  onRenameChat: (chatId: string) => Promise<void>
  onOpenInFinder: (localPath: string) => Promise<void>
  onForkChat: (chatId: string) => Promise<void>
  onArchiveChat: (chatId: string) => Promise<void>
  onTogglePin: (chatId: string, pinned: boolean) => Promise<void>
  onDeleteChat: (chatId: string) => Promise<void>
  onEditPermissions?: (chatId: string) => void
  silent?: boolean
  isSelected?: boolean
  isSelecting?: boolean
  onSelectionGesture?: (gesture: SelectionGesture) => void
  ownerLabel?: string
  ownerVisible?: boolean
  duplicateTag?: string
}

const RAIL_STATE_ICONS: Readonly<Record<KannaStatus, WorkspaceIconName>> = {
  starting: "run",
  running: "run",
  waiting_for_user: "wait",
  failed: "wait",
  idle: "done",
}

function railStatus(chat: SidebarChatRow, backgroundWork: string | null): KannaStatus {
  if (chat.status !== "idle") return chat.status
  if (chat.hasProblem) return "waiting_for_user"
  return backgroundWork ? "running" : "idle"
}

function ChatRowImpl({
  chat,
  activeChatId,
  nowMs,
  shortcutHint = null,
  showShortcutHint = false,
  onSelectChat,
  onRenameChat,
  onOpenInFinder,
  onForkChat,
  onArchiveChat,
  onTogglePin,
  onDeleteChat,
  onEditPermissions,
  silent = false,
  isSelected = false,
  isSelecting = false,
  onSelectionGesture,
  ownerLabel,
  ownerVisible = false,
  duplicateTag,
}: Props) {
  const inLine = useIsInLine(chat.chatId, chat.status)
  const isLiveState = !inLine && (chat.status === "running" || chat.status === "waiting_for_user") && chat.stateEnteredAt != null
  const indicator = chatStatusIndicator(chat)
  const backgroundWork = formatBackgroundWork(chat.activity)
  const backgroundLabel = !isLiveState && backgroundWork !== null && indicator?.label === backgroundWork
    ? backgroundWork
    : null
  let stampLabel: string
  if (isLiveState && chat.stateEnteredAt != null) {
    stampLabel = `${statusLabel(chat.status)} ${formatLiveDuration(nowMs - chat.stateEnteredAt)}`
  } else if (inLine) {
    stampLabel = IN_LINE_LABEL
  } else if (backgroundLabel) {
    stampLabel = backgroundLabel
  } else {
    stampLabel = formatCompactDuration(nowMs - (chat.lastMessageAt ?? chat._creationTime))
  }

  const showShortcutKeycap = showShortcutHint && Boolean(shortcutHint)
  const isActive = activeChatId === chat.chatId
  const taggedTitle = duplicateTag ? `${chat.title} ${duplicateTag}` : chat.title
  const rowName = ownerLabel ? `${taggedTitle} (${ownerLabel})` : taggedTitle
  const statusHint = isLiveState || inLine || backgroundLabel ? stampLabel : [indicator?.label, stampLabel].filter(Boolean).join(" · ")
  const hint = [ownerLabel, statusHint].filter(Boolean).join(" · ")
  const shownStatus = railStatus(chat, backgroundWork)

  const isSpawning = useNewSessionStore(selectIsSpawning(chat.chatId))
  const rowPending = useChatRowPending(chat.chatId)
  const forkPending = usePendingAction(chatRowActionKey("chat.fork", chat.chatId))
  const archivePending = usePendingAction(chatRowActionKey("chat.archive", chat.chatId))

  function launch(action: ChatRowAction, run: () => Promise<void>) {
    runPendingAction(chatRowActionKey(action, chat.chatId), run)
  }

  const socket = useOptionalKannaSocket()
  const globalPeerInbound = useAppSettingsStore((s) => s.settings?.peerMessagesInbound ?? DEFAULT_PEER_INBOUND_MODE)
  const acceptsPeerMessages = resolvePeerInbound(chat.peerInbound, globalPeerInbound) === "accept"

  async function togglePeerInbound(target: NonNullable<typeof socket>) {
    const next = acceptsPeerMessages ? "refuse" : "accept"
    await surfaceCommandError(() => target.command({
      type: "chat.setPeerInbound",
      chatId: chat.chatId,
      peerInbound: next === globalPeerInbound ? null : next,
    }))
  }

  function handleMainClick(event: MouseEvent) {
    let gesture: SelectionGesture | null = null
    if (event.shiftKey) gesture = "range"
    else if (event.metaKey || event.ctrlKey || isSelecting) gesture = "toggle"
    if (gesture && onSelectionGesture) {
      onSelectionGesture(gesture)
      return
    }
    onSelectChat(chat.chatId)
  }

  function handleMainMouseDown(event: MouseEvent) {
    if (event.shiftKey) event.preventDefault()
  }

  const highlighted = isSelecting ? isSelected : isActive
  const rowBgClass = highlighted ? "bg-selected" : "hover:bg-hover focus-within:bg-hover"

  const pinned = chat.pinnedAt !== undefined
  const showsPin = pinned && !inLine && shownStatus === "idle"
  const pinnedLabel = showsPin ? "Pinned" : `Pinned, ${inLine ? IN_LINE_LABEL : statusLabel(shownStatus)}`

  let leadingIndicator: ReactNode
  if (isSelecting) {
    leadingIndicator = (
      <span aria-hidden className={cn(
        "flex size-4 shrink-0 items-center justify-center rounded-[4px] border transition-colors duration-100",
        isSelected ? "border-primary bg-primary text-primary-foreground" : "border-input bg-background",
      )}>
        {isSelected && <Check className="size-3" strokeWidth={3} />}
      </span>
    )
  } else {
    leadingIndicator = (
      <HoverHint label={hint}>
        <span
          className={cn("flex shrink-0 items-center", chat.status === "failed" && "text-destructive-text", shownStatus === "waiting_for_user" && "text-status-waiting")}
          role={pinned ? "img" : undefined}
          aria-label={pinned ? pinnedLabel : undefined}
        >
          {showsPin
            ? <WorkspaceIcon name="pin" className="size-4 fill-current" />
            : <WorkspaceIcon name={inLine ? "clock" : RAIL_STATE_ICONS[shownStatus]} className={cn("size-4", !inLine && statusMotionClass(shownStatus))} />}
        </span>
      </HoverHint>
    )
  }

  let trailingContent: ReactNode = null
  if (rowPending) {
    trailingContent = <span className="ml-auto flex shrink-0 items-center text-muted-foreground"><Spinner /></span>
  } else if (showShortcutKeycap) {
    trailingContent = (
      <span className="ml-auto hidden shrink-0 items-center text-xs text-muted-foreground rail:flex">
        <Kbd>{shortcutHint}</Kbd>
      </span>
    )
  }

  const badge = sessionStateBadge(chat.sessionState)
  const titleLine = (
    <span className="flex min-w-0 items-center gap-[11px]">
      <span data-flip-title className="min-w-0 truncate">{chat.title}</span>
      {duplicateTag ? <span className="shrink-0 font-mono text-xs font-normal text-muted-foreground">{duplicateTag}</span> : null}
    </span>
  )
  const label = ownerLabel && ownerVisible ? (
    <span className="flex min-w-0 flex-1 flex-col rail:flex-row rail:items-center rail:gap-2">
      {titleLine}
      <span
        data-row-owner
        dir="rtl"
        className="min-w-0 truncate text-left text-xs font-normal text-muted-foreground rail:ml-auto rail:max-w-[45%] rail:shrink-0"
      >
        {" "}
        <bdi dir="ltr">{ownerLabel}</bdi>
      </span>
    </span>
  ) : (
    <>
      {titleLine}
      {ownerLabel ? <span className="sr-only">{` ${ownerLabel}`}</span> : null}
    </>
  )
  const mainAction = (
    <button
      type="button"
      className={cn(
        RAIL_BUTTON_CLASS,
        "min-w-0 flex-1 focus-visible:-outline-offset-2 pointer-coarse:min-h-11",
        isActive ? "font-[550] text-rail-text-active" : "text-rail-text",
        chat.unread && !isActive && "text-rail-text-active",
      )}
      onClick={handleMainClick}
      onMouseDown={handleMainMouseDown}
      aria-pressed={isSelecting ? isSelected : undefined}
    >
      {leadingIndicator}
      {label}
      {badge ? (
        <HoverHint label={badge.title}>
          <span className={cn("flex shrink-0 items-center", badge.toneClass)} aria-label={badge.title}>
            <SessionMark kind={badge.kind} />
          </span>
        </HoverHint>
      ) : null}
      {chat.hasPolicyOverride ? (
        <ShieldAlert className="size-3.5 shrink-0 text-warning-text" aria-label="Per-session permission override active" />
      ) : null}
      {silent ? <BellOff className="size-3.5 shrink-0 text-muted-foreground" aria-label="Silenced" /> : null}
      {showShortcutKeycap ? null : <span className="sr-only">{stampLabel}</span>}
      {trailingContent}
    </button>
  )

  return (
    <div
      data-chat-id={chat.chatId}
      aria-busy={rowPending || undefined}
      className={cn(
        "group relative flex items-center rounded-[9px] transition-colors duration-150 motion-reduce:transition-none",
        rowBgClass,
        isSpawning && "kanna-spawn-row-in",
      )}
    >
      {isSpawning ? (
        <span
          aria-hidden
          className="kanna-spawn-rail-in pointer-events-none absolute inset-y-0 left-0 w-0.5 rounded-full bg-logo"
        />
      ) : null}
      {isSelecting ? (
        mainAction
      ) : (
        <ChatRowMenu
          canFork={chat.canFork}
          onRename={() => launch("chat.rename", () => onRenameChat(chat.chatId))}
          onOpenInFinder={() => launch("chat.openInFinder", () => onOpenInFinder(chat.localPath))}
          onFork={() => launch("chat.fork", () => onForkChat(chat.chatId))}
          onArchive={() => launch("chat.archive", () => onArchiveChat(chat.chatId))}
          pinned={chat.pinnedAt !== undefined}
          onTogglePin={() => launch("chat.setPin", () => onTogglePin(chat.chatId, chat.pinnedAt === undefined))}
          onDelete={() => launch("chat.delete", () => onDeleteChat(chat.chatId))}
          onEditPermissions={onEditPermissions ? () => onEditPermissions(chat.chatId) : undefined}
          acceptsPeerMessages={acceptsPeerMessages}
          onTogglePeerInbound={socket ? () => launch("chat.setPeerInbound", () => togglePeerInbound(socket)) : undefined}
        >
          {mainAction}
        </ChatRowMenu>
      )}
      {!isSelecting && (
        <div
          className={cn(
            "flex shrink-0 items-center rounded-r-[9px] pr-1",
            "pointer-fine:absolute pointer-fine:inset-y-0 pointer-fine:right-0 pointer-fine:bg-inherit pointer-fine:pl-1",
            "transition-opacity duration-[var(--motion-quick)] motion-reduce:transition-none",
            "pointer-fine:pointer-events-none pointer-fine:opacity-0 pointer-fine:group-hover:pointer-events-auto pointer-fine:group-hover:opacity-100 pointer-fine:focus-within:pointer-events-auto pointer-fine:focus-within:opacity-100",
          )}
        >
          {chat.canFork ? (
            <HoverHint label="Fork session">
              <Button
                variant="ghost"
                size="icon"
                className="size-7 cursor-pointer rounded-[7px] text-rail-text hover:!bg-selected !border-0"
                pending={forkPending}
                onClick={(event) => {
                  event.stopPropagation()
                  launch("chat.fork", () => onForkChat(chat.chatId))
                }}
                aria-label={`Fork session: ${rowName}`}
              >
                <Split className="size-3.5" />
              </Button>
            </HoverHint>
          ) : null}
          <HoverHint label="Archive session">
            <Button
              variant="ghost"
              size="icon"
              className="size-7 cursor-pointer rounded-[7px] text-rail-text hover:!bg-selected !border-0"
              pending={archivePending}
              onClick={(event) => {
                event.stopPropagation()
                launch("chat.archive", () => onArchiveChat(chat.chatId))
              }}
              aria-label={`Archive session: ${rowName}`}
            >
              <Archive className="size-3.5" />
            </Button>
          </HoverHint>
        </div>
      )}
    </div>
  )
}

export const ChatRow = memo(ChatRowImpl)
