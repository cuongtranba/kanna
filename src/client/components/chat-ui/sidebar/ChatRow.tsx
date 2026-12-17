import { type MouseEvent, type ReactNode, memo } from "react"
import { Archive, BellOff, Check, Pin, ShieldAlert, Split } from "lucide-react"
import type { SidebarChatRow } from "../../../../shared/types"
import { Button } from "../../ui/button"
import { Kbd } from "../../ui/kbd"
import { HoverHint } from "../../ui/truncated-text"
import { SessionMark } from "../../ui/session-mark"
import { cn } from "../../../lib/utils"
import { formatCompactDuration, formatLiveDuration } from "../../../lib/formatDuration"
import { statusLabel } from "../../../lib/statusLabel"
import { formatBackgroundWork } from "../../../../shared/stack-activity"
import {
  chatDotBgClass,
  chatDotTextClass,
  chatStatusIndicator,
  sessionStateBadge,
} from "../../../lib/chatStatusIndicator"
import { selectIsSpawning, useNewSessionStore } from "../../../stores/newSessionStore"
import { runPendingAction, usePendingAction } from "../../../stores/pendingActionsStore"
import { useAppSettingsStore } from "../../../stores/appSettingsStore"
import { useOptionalKannaSocket } from "../../../app/KannaSocketProvider"
import { surfaceCommandError } from "../../../lib/commandFeedback"
import { DEFAULT_PEER_INBOUND_MODE, resolvePeerInbound } from "../../../../shared/peer-messaging/inbound"
import { Spinner } from "../../ui/spinner"
import { ChatRowMenu } from "./Menus"
import { chatRowActionKey, useChatRowPending, type ChatRowAction } from "./sidebarPendingActions"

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
  ownerVisible = true,
  duplicateTag,
}: Props) {
  const isLiveState = (chat.status === "running" || chat.status === "waiting_for_user") && chat.stateEnteredAt != null
  const indicator = chatStatusIndicator(chat)
  const backgroundWork = formatBackgroundWork(chat.activity)
  const backgroundLabel = !isLiveState && backgroundWork !== null && indicator?.label === backgroundWork
    ? backgroundWork
    : null
  let stampLabel: string
  if (isLiveState && chat.stateEnteredAt != null) {
    stampLabel = `${statusLabel(chat.status)} ${formatLiveDuration(nowMs - chat.stateEnteredAt)}`
  } else if (backgroundLabel) {
    stampLabel = backgroundLabel
  } else {
    stampLabel = formatCompactDuration(nowMs - (chat.lastMessageAt ?? chat._creationTime))
  }

  const trailingLabel = showShortcutHint && shortcutHint ? shortcutHint : stampLabel
  const showShortcutKeycap = showShortcutHint && Boolean(shortcutHint)
  const isActive = activeChatId === chat.chatId
  const taggedTitle = duplicateTag ? `${chat.title} ${duplicateTag}` : chat.title
  const rowName = ownerLabel ? `${taggedTitle} (${ownerLabel})` : taggedTitle
  const titleTone = cn(
    isActive ? "font-medium text-foreground" : "text-foreground/90",
    chat.status === "idle" && !chat.unread && !isActive ? "text-muted-foreground" : "",
  )

  const tone = indicator?.tone ?? null
  const minSlotWidth = chat.canFork ? "min-w-12" : "min-w-6"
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

  let rowBgClass: string
  if (isSelecting) {
    rowBgClass = isSelected ? "bg-muted/60" : "hover:bg-muted/40"
  } else {
    rowBgClass = isActive ? "bg-muted" : "hover:bg-muted/40"
  }

  let leadingIndicator: ReactNode
  if (isSelecting) {
    const checkboxBorderBg = isSelected
      ? "border-foreground bg-foreground"
      : "border-muted-foreground/50 bg-transparent"
    leadingIndicator = (
      <span className={cn(
        "flex h-3.5 w-3.5 rounded-sm border items-center justify-center transition-colors duration-100",
        checkboxBorderBg
      )}>
        {isSelected && <Check className="h-2.5 w-2.5 text-background" strokeWidth={3} />}
      </span>
    )
  } else {
    leadingIndicator = tone
      ? <span className={cn("h-2 w-2 rounded-full", chatDotBgClass(tone))} />
      : null
  }

  let trailingLabelContent: ReactNode = null
  if (rowPending) {
    trailingLabelContent = (
      <span className="flex items-center justify-end pr-1 text-muted-foreground">
        <Spinner />
      </span>
    )
  } else if (trailingLabel) {
    if (showShortcutKeycap) {
      trailingLabelContent = (
        <span className="hidden md:flex items-center justify-end pr-0.5 text-xs text-foreground transition-opacity duration-150 group-hover:opacity-0">
          <Kbd className="h-4 min-w-4 rounded-sm border-border/50 bg-transparent px-1 text-xs">
            {shortcutHint}
          </Kbd>
        </span>
      )
    } else {
      trailingLabelContent = (
        <span
          className={cn(
            "hidden md:flex items-center justify-end pr-1 text-xs tabular-nums transition-opacity duration-150 group-hover:opacity-0 whitespace-nowrap",
            isLiveState || backgroundLabel ? chatDotTextClass(tone) : "text-muted-foreground"
          )}
        >
          {trailingLabel}
        </span>
      )
    }
  }

  const mainAction = (
    <button
      type="button"
      className="flex min-w-0 flex-1 items-center gap-2 py-1.5 pl-2 text-left origin-left transition-transform duration-[var(--motion-instant)] ease-[var(--motion-ease-arriving)] active:scale-[0.985] motion-reduce:transition-none motion-reduce:active:scale-100"
      onClick={handleMainClick}
      onMouseDown={handleMainMouseDown}
      aria-pressed={isSelecting ? isSelected : undefined}
    >
      <span className="relative flex h-3.5 w-3.5 shrink-0 items-center justify-center" aria-hidden>
        {leadingIndicator}
      </span>
      {(() => {
        const badge = sessionStateBadge(chat.sessionState)
        return badge ? (
          <HoverHint label={badge.title}>
            <span className={cn("flex shrink-0 items-center", badge.toneClass)} aria-label={badge.title}>
              <SessionMark kind={badge.kind} />
            </span>
          </HoverHint>
        ) : null
      })()}
      {chat.hasPolicyOverride ? (
        <ShieldAlert className="size-3 shrink-0 text-warning-text" aria-label="Per-chat permission override active" />
      ) : null}
      {chat.pinnedAt !== undefined ? <Pin className="size-3 shrink-0 text-muted-foreground" aria-label="Pinned" /> : null}
      <span className={cn("min-w-0 flex-1", ownerLabel && ownerVisible && "grid")}>
        <span className="flex min-w-0 items-baseline gap-1.5">
          <span data-flip-title className={cn("min-w-0 truncate text-sm", titleTone)}>
            {chat.title}
          </span>
          {duplicateTag ? <span className="shrink-0 font-mono text-xs text-muted-foreground">{duplicateTag}</span> : null}
        </span>
        {ownerLabel ? <span className={ownerVisible ? "truncate text-xs text-muted-foreground" : "sr-only"}>{ownerLabel}</span> : null}
      </span>
      {silent ? <BellOff className="size-3 shrink-0 text-muted-foreground" aria-label="Silenced" /> : null}
      {trailingLabelContent}
    </button>
  )

  const row = (
    <div
      key={chat._id}
      data-chat-id={chat.chatId}
      aria-busy={rowPending || undefined}
      className={cn(
        "group relative flex items-center rounded-md pr-1 transition-colors duration-[var(--motion-quick)]",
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
            "flex h-8 shrink-0 items-center justify-end gap-0",
            "transition-[opacity,transform] duration-[var(--motion-quick)] ease-[var(--motion-ease-arriving)] motion-reduce:transition-none",
            "md:translate-x-2 md:opacity-0 md:group-hover:translate-x-0 md:group-hover:opacity-100 md:focus-within:translate-x-0 md:focus-within:opacity-100",
            minSlotWidth
          )}
        >
          {chat.canFork ? (
            <Button
              variant="ghost"
              size="icon"
              className="size-8 cursor-pointer rounded-sm hover:!bg-transparent !border-0"
              pending={forkPending}
              onClick={(event) => {
                event.stopPropagation()
                launch("chat.fork", () => onForkChat(chat.chatId))
              }}
              title="Fork chat"
              aria-label={`Fork chat: ${rowName}`}
            >
              <Split className="size-3.5" />
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="icon"
            className="size-8 cursor-pointer rounded-sm hover:!bg-transparent !border-0"
            pending={archivePending}
            onClick={(event) => {
              event.stopPropagation()
              launch("chat.archive", () => onArchiveChat(chat.chatId))
            }}
            title="Archive chat"
            aria-label={`Archive chat: ${rowName}`}
          >
            <Archive className="size-3.5" />
          </Button>
        </div>
      )}
    </div>
  )

  return row
}

export const ChatRow = memo(ChatRowImpl)
