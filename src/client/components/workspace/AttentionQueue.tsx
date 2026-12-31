import { useMemo } from "react"
import type { SidebarData } from "#shared/types.ts"
import { sessionIndexOf, sessionsInFilter, type SessionEntry } from "#client/lib/sessionIndex.ts"
import { statusLabel, statusMotionClass } from "#client/lib/statusLabel.ts"
import { cn } from "#client/lib/utils.ts"
import { useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { Dialog, DialogClose, DialogContent, DialogTitle, DialogTitleRow, DialogTrigger } from "#client/components/ui/dialog.tsx"
import { WorkspaceIcon } from "#client/components/workspace/WorkspaceIcon.tsx"

export interface AttentionBellProps {
  readonly className?: string
  readonly onOpenChat: (chatId: string) => void
}

const QUEUE_DIALOG_CLASS =
  "w-[94vw] max-w-[min(520px,calc(100%-34px))] gap-0 rounded-[18px] border border-border p-[18px] text-sm leading-[1.45] text-foreground shadow-dialog max-md:pb-[18px] md:rounded-[18px]"

function AttentionRow({ entry, onOpenChat }: { entry: SessionEntry; onOpenChat: (chatId: string) => void }) {
  return (
    <DialogClose asChild>
      <button
        type="button"
        data-attention-chat={entry.chatId}
        onClick={() => onOpenChat(entry.chatId)}
        className="flex w-full min-w-0 items-center gap-[9px] rounded-[9px] px-[10px] py-2 text-left leading-[1.45] transition-colors hover:bg-hover hover:status-on-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate">{entry.title}</span>
          <small className="block truncate text-13 text-muted-foreground">{entry.owner.label}</small>
        </span>
        <span className="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-13 text-status-waiting max-roomy:text-xs">
          <WorkspaceIcon name="wait" className={cn("size-4", statusMotionClass(entry.status))} />
          {statusLabel(entry.status)}
        </span>
      </button>
    </DialogClose>
  )
}

function AttentionList({ onOpenChat }: { onOpenChat: (chatId: string) => void }) {
  const sessions = useKannaStateStore((state) => sessionIndexOf(state.sidebarData).sessions)
  const waiting = useMemo(() => sessionsInFilter(sessions, "needs_you"), [sessions])
  if (waiting.length === 0) return <p className="my-4 text-16 leading-[1.65]">You’re all caught up.</p>
  return (
    <ul aria-label="Sessions that need you" className="min-h-0 overflow-y-auto">
      {waiting.map((entry) => (
        <li key={entry.chatId}>
          <AttentionRow entry={entry} onOpenChat={onOpenChat} />
        </li>
      ))}
    </ul>
  )
}

function selectWaitingCount(state: { sidebarData: SidebarData }): number {
  return sessionsInFilter(sessionIndexOf(state.sidebarData).sessions, "needs_you").length
}

export function AttentionBell({ className, onOpenChat }: AttentionBellProps) {
  const waitingCount = useKannaStateStore(selectWaitingCount)
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" aria-label={waitingCount > 0 ? `Attention queue, ${String(waitingCount)} waiting` : "Attention queue"} className={className}>
          <WorkspaceIcon name="bell" />
          {waitingCount > 0 ? <span aria-hidden className="shrink-0 text-xs font-[550] tabular-nums text-foreground">{waitingCount}</span> : null}
        </button>
      </DialogTrigger>
      <DialogContent backdropBlur="dim-layer" aria-describedby={undefined} focusCloseOnOpen className={QUEUE_DIALOG_CLASS}>
        <DialogTitleRow>
          <DialogTitle>Needs you</DialogTitle>
        </DialogTitleRow>
        <AttentionList onOpenChat={onOpenChat} />
      </DialogContent>
    </Dialog>
  )
}
