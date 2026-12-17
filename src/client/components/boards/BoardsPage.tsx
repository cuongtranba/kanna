import { useCallback, useEffect } from "react"
import { MoreHorizontal, Plus } from "lucide-react"
import { Button } from "#client/components/ui/button.tsx"
import { Spinner } from "#client/components/ui/spinner.tsx"
import { Input } from "#client/components/ui/input.tsx"
import { Popover, PopoverContent, PopoverTrigger } from "#client/components/ui/popover.tsx"
import { cn } from "#client/lib/utils.ts"
import { ownerKey, selectBoards, useBoardsStore } from "#client/stores/boardsStore.ts"
import { selectTemplates, useBoardsPageStore, type TemplatesStatus } from "#client/components/boards/BoardsPage.store.ts"
import { COLUMN_DOT_CLASS } from "#client/lib/boards/columnStyle.ts"
import {
  pendingActionKey,
  runPendingAction,
  usePendingAction,
  usePendingActionsStore,
} from "#client/stores/pendingActionsStore.ts"
import { LOG_PREFIX } from "#shared/branding.ts"
import { onRejected } from "#shared/errors.ts"
import { log } from "#shared/log.ts"
import type { BoardsSnapshot, ClientCommand, SubscriptionTopic } from "#shared/protocol.ts"
import type { CommandPort } from "#client/ports/commandPort.ts"
import type { BoardOwnerKind, BoardSummary, BoardTemplate } from "#shared/boards/types.ts"


export interface BoardsPageSocket extends CommandPort {
  subscribe(topic: SubscriptionTopic, onSnapshot: (snapshot: BoardsSnapshot) => void): () => void
}

const BOARD_ROW_ACTION_SCOPES = ["board.update", "board.duplicate", "board.saveAsTemplate", "board.archive"] as const

function useBoardRowPending(boardId: string): boolean {
  return usePendingActionsStore((state) =>
    BOARD_ROW_ACTION_SCOPES.some((scope) => state.inFlight[pendingActionKey(scope, boardId)] === true),
  )
}

export interface BoardsPageProps {
  ownerKind: BoardOwnerKind
  ownerId: string
  ownerName: string
  socket: BoardsPageSocket
  onOpenBoard: (boardId: string) => void
}

export function BoardsPage({ ownerKind, ownerId, ownerName, socket, onOpenBoard }: BoardsPageProps) {
  const key = ownerKey(ownerKind, ownerId)
  const boards = useBoardsStore(selectBoards(key))
  const templates = useBoardsPageStore(selectTemplates)
  const picking = useBoardsPageStore((state) => state.picking)
  const renamingId = useBoardsPageStore((state) => state.renamingId)
  const error = useBoardsPageStore((state) => state.error)
  const templatesStatus = useBoardsPageStore((state) => state.templatesStatus)
  const createKey = pendingActionKey("board.create", key)
  const creating = usePendingAction(createKey)
  const { openPicker, closePicker, startRename, stopRename, setError, setTemplates } =
    useBoardsPageStore.getState()

  useEffect(() => {
    return socket.subscribe(
      { type: "boards", ownerKind, ownerId },
      (snapshot) => {
        useBoardsStore.getState().setBoards(ownerKey(snapshot.ownerKind, snapshot.ownerId), snapshot.boards)
      },
    )
  }, [ownerKind, ownerId, socket])

  useEffect(() => {
    let cancelled = false
    const pageStore = useBoardsPageStore.getState()
    if (pageStore.templatesStatus !== "ready") pageStore.beginTemplatesLoad()
    socket.command({ type: "board.templates.list" }).then(
      (list) => {
        if (!cancelled) setTemplates(list)
      },
      onRejected((cause) => {
        log.error(LOG_PREFIX, "board.templates.list failed", cause)
        if (!cancelled) useBoardsPageStore.getState().failTemplatesLoad()
      }),
    )
    return () => {
      cancelled = true
    }
  }, [socket, setTemplates])

  const run = useCallback(
    async (command: ClientCommand): Promise<boolean> => {
      try {
        await socket.command(command)
        setError(null)
        return true
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "That did not work.")
        return false
      }
    },
    [socket, setError],
  )

  const handleCreate = useCallback(
    (template: BoardTemplate | null) => {
      runPendingAction(createKey, async () => {
        const created = await run({
          type: "board.create",
          ownerKind,
          ownerId,
          title: template ? template.name : "Untitled board",
          templateId: template?.id ?? null,
        })
        if (created) closePicker()
      })
    },
    [closePicker, createKey, ownerKind, ownerId, run],
  )

  const handleRename = useCallback(
    (boardId: string, title: string) => {
      stopRename()
      const trimmed = title.trim()
      if (trimmed === "") return
      runPendingAction(pendingActionKey("board.update", boardId), () =>
        run({ type: "board.update", boardId, title: trimmed }),
      )
    },
    [run, stopRename],
  )

  const showPicker = picking || boards.length === 0

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background">
      <header className="flex items-end justify-between gap-4 border-b border-border px-6 py-4">
        <div className="min-w-0">
          <h1 className="text-lg font-medium leading-tight tracking-[-0.01em] text-foreground">Boards</h1>
          <p className="truncate text-13 text-muted-foreground">
            {ownerName}
            {boards.length > 0 ? <span className="tabular-nums"> · {boards.length} boards</span> : null}
          </p>
        </div>
        {boards.length > 0 ? (
          <Button size="sm" onClick={openPicker} pending={creating}>
            <Plus className="size-3.5" />
            New board
          </Button>
        ) : null}
      </header>

      {error ? (
        <p className="border-b border-border px-6 py-2 text-13 text-destructive-text">{error}</p>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto">
        {showPicker ? (
          <TemplatePicker
            templates={templates}
            templatesStatus={templatesStatus}
            creating={creating}
            firstRun={boards.length === 0}
            onPick={handleCreate}
            onCancel={closePicker}
          />
        ) : null}

        {boards.length > 0 ? (
          <ul className="px-4 py-1">
            {boards.map((board) => (
              <BoardRow
                key={board.id}
                board={board}
                renaming={renamingId === board.id}
                onOpen={onOpenBoard}
                onStartRename={startRename}
                onRename={handleRename}
                onCancelRename={stopRename}
                onCommand={run}
              />
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  )
}

function BoardRow({
  board,
  renaming,
  onOpen,
  onStartRename,
  onRename,
  onCancelRename,
  onCommand,
}: {
  board: BoardSummary
  renaming: boolean
  onOpen: (boardId: string) => void
  onStartRename: (boardId: string) => void
  onRename: (boardId: string, title: string) => void
  onCancelRename: () => void
  onCommand: (command: ClientCommand) => Promise<boolean>
}) {
  const pending = useBoardRowPending(board.id)
  const handleOpen = useCallback(() => onOpen(board.id), [board.id, onOpen])

  const handleRenameKey = useCallback(
    (event: React.KeyboardEvent<HTMLInputElement>) => {
      if (event.key === "Enter") onRename(board.id, event.currentTarget.value)
      if (event.key === "Escape") onCancelRename()
    },
    [board.id, onCancelRename, onRename],
  )

  const handleRenameBlur = useCallback(
    (event: React.FocusEvent<HTMLInputElement>) => onRename(board.id, event.currentTarget.value),
    [board.id, onRename],
  )

  return (
    <li
      aria-busy={pending || undefined}
      className="group grid grid-cols-[1fr_auto_auto] items-center gap-5 border-b border-border px-3 py-3 last:border-b-0 hover:bg-secondary"
    >
      <div className="min-w-0">
        {renaming ? (
          <Input
            autoFocus
            defaultValue={board.title}
            onKeyDown={handleRenameKey}
            onBlur={handleRenameBlur}
            className="h-7 max-w-sm"
            aria-label="Board name"
          />
        ) : (
          <button type="button" onClick={handleOpen} className="block w-full text-left">
            <span className="block truncate text-15 font-semibold tracking-[-0.005em] text-foreground">
              {board.title}
            </span>
            {board.description ? (
              <span className="mt-0.5 block truncate text-13 text-muted-foreground">{board.description}</span>
            ) : null}
          </button>
        )}
      </div>

      <div className="flex items-center gap-4 text-xs text-muted-foreground">
        <span>
          <b className="font-medium tabular-nums text-foreground">{board.columnCount}</b> columns
        </span>
        <span>
          <b className="font-medium tabular-nums text-foreground">{board.cardCount}</b> cards
        </span>
      </div>

      <RowMenu board={board} pending={pending} onStartRename={onStartRename} onCommand={onCommand} />
    </li>
  )
}

function RowMenu({
  board,
  pending,
  onStartRename,
  onCommand,
}: {
  board: BoardSummary
  pending: boolean
  onStartRename: (boardId: string) => void
  onCommand: (command: ClientCommand) => Promise<boolean>
}) {
  const open = useBoardsPageStore((state) => state.openMenuId === board.id)
  const { openMenu, closeMenu } = useBoardsPageStore.getState()

  const handleOpenChange = useCallback(
    (next: boolean) => {
      if (next) openMenu(board.id)
      else closeMenu()
    },
    [board.id, closeMenu, openMenu],
  )

  const rename = useCallback(() => {
    closeMenu()
    onStartRename(board.id)
  }, [board.id, closeMenu, onStartRename])

  const duplicate = useCallback(() => {
    closeMenu()
    runPendingAction(pendingActionKey("board.duplicate", board.id), () =>
      onCommand({ type: "board.duplicate", boardId: board.id, title: `${board.title} copy` }),
    )
  }, [board.id, board.title, closeMenu, onCommand])

  const saveTemplate = useCallback(() => {
    closeMenu()
    runPendingAction(pendingActionKey("board.saveAsTemplate", board.id), () =>
      onCommand({ type: "board.saveAsTemplate", boardId: board.id, name: board.title }),
    )
  }, [board.id, board.title, closeMenu, onCommand])

  const archive = useCallback(() => {
    closeMenu()
    runPendingAction(pendingActionKey("board.archive", board.id), () =>
      onCommand({ type: "board.archive", boardId: board.id }),
    )
  }, [board.id, closeMenu, onCommand])

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Actions for ${board.title}`}
          disabled={pending}
          aria-busy={pending || undefined}
          className={cn(
            "rounded-md px-1.5 py-1 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 data-[state=open]:opacity-100",
            pending && "opacity-100",
          )}
        >
          {pending ? <Spinner className="size-4" /> : <MoreHorizontal className="size-4" />}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-56 p-1">
        <MenuButton onClick={rename}>Rename</MenuButton>
        <MenuButton onClick={duplicate}>Duplicate structure</MenuButton>
        <MenuButton onClick={saveTemplate}>Save as template</MenuButton>
        <div className="my-1 h-px bg-border" />
        <MenuButton onClick={archive} tone="destructive">
          Archive
        </MenuButton>
      </PopoverContent>
    </Popover>
  )
}

function MenuButton({
  onClick,
  children,
  tone,
}: {
  onClick: () => void
  children: React.ReactNode
  tone?: "destructive"
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-center rounded-sm px-2 py-1.5 text-left text-xs font-medium hover:bg-secondary",
        tone === "destructive" && "text-destructive-text",
      )}
    >
      {children}
    </button>
  )
}

function TemplatePicker({
  templates,
  templatesStatus,
  creating,
  firstRun,
  onPick,
  onCancel,
}: {
  templates: BoardTemplate[]
  templatesStatus: TemplatesStatus
  creating: boolean
  firstRun: boolean
  onPick: (template: BoardTemplate | null) => void
  onCancel: () => void
}) {
  const handleEmpty = useCallback(() => onPick(null), [onPick])

  return (
    <div className="px-6 py-8">
      {firstRun ? (
        <>
          <h2 className="text-15 font-semibold text-foreground">No boards yet.</h2>
          <p className="mt-1 max-w-[58ch] text-sm text-muted-foreground">
            A board turns issues into work your agents can pick up. Start from a shape, or import an existing
            tracker.
          </p>
        </>
      ) : (
        <h2 className="text-15 font-semibold text-foreground">Start from a shape</h2>
      )}

      <div className="mt-4 max-w-xl rounded-lg border border-border" aria-busy={creating || undefined}>
        {templates.map((template) => (
          <TemplateRow key={template.id} template={template} disabled={creating} onPick={onPick} />
        ))}
        {templatesStatus === "loading" ? (
          <p role="status" className="flex items-center gap-2 px-3.5 py-2.5 text-xs text-muted-foreground">
            <Spinner />
            Loading templates…
          </p>
        ) : null}
        {templatesStatus === "failed" ? (
          <p className="px-3.5 py-2.5 text-xs text-muted-foreground">Couldn't load templates.</p>
        ) : null}
        <button
          type="button"
          onClick={handleEmpty}
          disabled={creating}
          className="flex w-full items-center border-t border-border px-3.5 py-2.5 text-left hover:bg-secondary disabled:pointer-events-none disabled:opacity-60"
        >
          <span>
            <span className="block text-sm font-medium text-foreground">Empty board</span>
            <span className="block text-xs text-muted-foreground">Name your own columns</span>
          </span>
        </button>
      </div>

      {creating ? (
        <p role="status" className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
          <Spinner />
          Creating board…
        </p>
      ) : null}

      {!firstRun ? (
        <Button variant="ghost" size="sm" className="mt-3" onClick={onCancel}>
          Cancel
        </Button>
      ) : null}
    </div>
  )
}

function TemplateRow({
  template,
  disabled,
  onPick,
}: {
  template: BoardTemplate
  disabled: boolean
  onPick: (template: BoardTemplate) => void
}) {
  const handlePick = useCallback(() => onPick(template), [onPick, template])
  const columns = template.definition.columns

  return (
    <button
      type="button"
      onClick={handlePick}
      disabled={disabled}
      className="flex w-full items-center gap-3 border-b border-border px-3.5 py-2.5 text-left last:border-b-0 hover:bg-secondary disabled:pointer-events-none disabled:opacity-60"
    >
      <span className="min-w-0">
        <span className="block text-sm font-medium text-foreground">{template.name}</span>
        <span className="block truncate text-xs text-muted-foreground">
          {columns.map((column) => column.title).join(" · ")}
        </span>
      </span>
      <span aria-hidden className="ml-auto flex shrink-0 gap-1">
        {columns.map((column, index) => (
          <span
            key={`${template.id}-${String(index)}`}
            className={cn(
              "size-1.5 rounded-full",
              column.colorToken ? COLUMN_DOT_CLASS[column.colorToken] : "bg-muted-icon",
            )}
          />
        ))}
      </span>
    </button>
  )
}
