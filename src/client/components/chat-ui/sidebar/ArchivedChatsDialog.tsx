import type { SidebarChatRow, SidebarProjectGroup } from "#shared/types.ts"
import { formatSidebarAgeLabel } from "#client/lib/formatters.ts"
import { getSidebarChatTimestamp } from "#client/lib/sidebarChats.ts"
import { runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { unarchiveChatKey } from "#client/components/chat-ui/sidebar/sidebarPendingActions.ts"
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "#client/components/ui/dialog.tsx"
import { Spinner } from "#client/components/ui/spinner.tsx"

function ArchivedChatButton({
  chat,
  nowMs,
  onOpenChat,
}: {
  chat: SidebarChatRow
  nowMs: number
  onOpenChat: (chatId: string) => Promise<void>
}) {
  const pending = usePendingAction(unarchiveChatKey(chat.chatId))
  return (
    <button
      type="button"
      disabled={pending}
      aria-busy={pending || undefined}
      className="flex w-full min-h-[37px] items-center justify-between gap-[9px] rounded-[9px] px-2.5 py-2 text-left text-sm transition-colors duration-150 hover:bg-hover motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-70"
      onClick={() => runPendingAction(unarchiveChatKey(chat.chatId), () => onOpenChat(chat.chatId))}
    >
      <span className="min-w-0 truncate">{chat.title}</span>
      {pending ? (
        <Spinner className="text-muted-foreground" />
      ) : (
        <span className="shrink-0 text-13 tabular-nums text-muted-foreground">
          {formatSidebarAgeLabel(getSidebarChatTimestamp(chat), nowMs)}
        </span>
      )}
    </button>
  )
}

export function ArchivedChatsDialog({
  project,
  nowMs,
  onOpenChange,
  onOpenChat,
}: {
  project: SidebarProjectGroup | null
  nowMs: number
  onOpenChange: (open: boolean) => void
  onOpenChat: (chatId: string) => Promise<void>
}) {
  return (
    <Dialog open={Boolean(project)} onOpenChange={onOpenChange}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>Archived sessions</DialogTitle>
          <DialogDescription className="truncate font-mono text-13">
            {project?.localPath ?? ""}
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="flex flex-col gap-px">
          {project?.archivedChats?.length ? (
            project.archivedChats.map((chat) => (
              <ArchivedChatButton key={chat.chatId} chat={chat} nowMs={nowMs} onOpenChat={onOpenChat} />
            ))
          ) : (
            <p className="px-2.5 py-2 text-sm text-muted-foreground">No archived sessions</p>
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  )
}
