import { useCallback, useEffect, useMemo } from "react"
import { Keyboard } from "lucide-react"
import { useNavigate } from "react-router-dom"
import type { InboxActivityItem, InboxFilter } from "#shared/inbox/types.ts"
import { Button } from "#client/components/ui/button.tsx"
import { WORKSPACE_HEADER_BUTTON_CLASS, type WorkspaceCrumb } from "#client/components/workspace/WorkspaceHeader.tsx"
import { SegmentedControl, type SegmentedOption } from "#client/components/ui/segmented-control.tsx"
import {
  EMPTY_FILTER,
  groupRecords,
  inboxEmptyReason,
  inboxQuickCounts,
  olderPageCursors,
  visibleRecords,
  type InboxQuickCounts,
  type InboxQuickFilter,
  type InboxRecord,
  type InboxTabId,
} from "#client/lib/inboxFilter.ts"
import { adjacentThreadId } from "#client/lib/inboxKeyboard.ts"
import { sendCommandWithFeedback } from "#client/lib/commandFeedback.ts"
import { listInboundTargets } from "#client/lib/webhookTargets.ts"
import { cn } from "#client/lib/utils.ts"
import {
  selectCheckedThreads,
  selectInboxFilter,
  selectInboxItems,
  selectInboxTab,
  selectInboxThreads,
  selectInboxTotal,
  selectInboxUnreadCount,
  selectKeepUnreadId,
  selectOlderExhausted,
  selectQuickFilter,
  selectSearchQuery,
  selectSelectedThread,
  selectSnapshotAt,
  useInboxStore,
} from "#client/stores/inboxStore.ts"
import { useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { InboxActivityRow } from "#client/app/InboxActivityRow.tsx"
import { InboxBulkBar } from "#client/app/InboxBulkBar.tsx"
import { InboxFilterBar } from "#client/app/InboxFilterBar.tsx"
import { InboxEmptyList } from "#client/app/InboxListStates.tsx"
import { InboxQuickFilters } from "#client/app/InboxQuickFilters.tsx"
import { InboxSearchBox } from "#client/app/InboxSearchBox.tsx"
import { InboxShortcutHint } from "#client/app/InboxShortcutHint.tsx"
import { InboxShortcutsDialog } from "#client/app/InboxShortcutsDialog.tsx"
import { InboxThreadDetail } from "#client/app/InboxThreadDetail.tsx"
import { InboxThreadRow } from "#client/app/InboxThreadRow.tsx"
import { useInboxKeyboard } from "#client/app/useInboxKeyboard.ts"
import { useOptionalKannaSocket } from "#client/app/KannaSocketProvider.tsx"
import { chatPath } from "#client/lib/paneTree/index.ts"
import { PageTopBar } from "#client/app/PageHeader.tsx"

interface Props {
  threadId: string | null
}

const TAB_OPTIONS: SegmentedOption<InboxTabId>[] = [
  { value: "inbox", label: "Inbox" },
  { value: "activity", label: "Activity" },
]

const INBOX_CRUMBS: readonly WorkspaceCrumb[] = [{ label: "Inbox" }]
const inboxTrail = (): readonly WorkspaceCrumb[] => INBOX_CRUMBS
const INBOX_HEADER_BUTTON = cn(WORKSPACE_HEADER_BUTTON_CLASS, "shrink-0")

const MARK_ALL_KEY = pendingActionKey("inbox.markAllRead")
const LOAD_OLDER_KEY = pendingActionKey("inbox.page")

export function InboxPage({ threadId }: Props) {
  const socket = useOptionalKannaSocket()
  const navigate = useNavigate()
  const tab = useInboxStore(selectInboxTab)
  const filter = useInboxStore(selectInboxFilter)
  const quick = useInboxStore(selectQuickFilter)
  const query = useInboxStore(selectSearchQuery)
  const threads = useInboxStore(selectInboxThreads)
  const items = useInboxStore(selectInboxItems)
  const total = useInboxStore(selectInboxTotal)
  const unread = useInboxStore(selectInboxUnreadCount)
  const exhausted = useInboxStore(selectOlderExhausted)
  const snapshotAt = useInboxStore(selectSnapshotAt)
  const selected = useInboxStore(selectSelectedThread)
  const checked = useInboxStore(selectCheckedThreads)
  const keepUnreadId = useInboxStore(selectKeepUnreadId)
  const sidebarData = useKannaStateStore((state) => state.sidebarData)
  const targets = useMemo(() => listInboundTargets(sidebarData), [sidebarData])
  const markAllPending = usePendingAction(MARK_ALL_KEY)
  const olderPending = usePendingAction(LOAD_OLDER_KEY)

  const activeFilter = tab === "activity" ? filter : EMPTY_FILTER
  const records = useMemo(
    () => visibleRecords(tab, threads, items, activeFilter, quick, query),
    [tab, threads, items, activeFilter, quick, query],
  )
  const groups = useMemo(() => groupRecords(tab, records, snapshotAt), [tab, records, snapshotAt])
  const counts = useMemo(() => inboxQuickCounts(threads, items, query), [threads, items, query])
  const visibleThreadIds = useMemo(
    () => new Set(records.flatMap((record) => (record.kind === "thread" ? [record.id] : []))),
    [records],
  )
  const checkedIds = useMemo(
    () => records.flatMap((record) => (record.kind === "thread" && checked[record.id] === true ? [record.id] : [])),
    [records, checked],
  )
  const anyChecked = checkedIds.length > 0

  useEffect(() => {
    useInboxStore.getState().pruneChecked(visibleThreadIds)
  }, [visibleThreadIds])

  useEffect(() => {
    useInboxStore.getState().select(threadId)
  }, [threadId])

  const selectedId = selected?.id ?? null
  const selectedUnread = selected?.unread === true
  useEffect(() => {
    if (selectedId === null || !selectedUnread || keepUnreadId === selectedId) return
    runPendingAction(pendingActionKey("inbox.markRead", selectedId), async () => {
      await sendCommandWithFeedback(socket, { type: "inbox.markRead", ids: [selectedId] })
    })
  }, [keepUnreadId, selectedId, selectedUnread, socket])

  const handleTab = useCallback((next: InboxTabId) => useInboxStore.getState().setTab(next), [])

  const handleOpenThread = useCallback(
    (id: string) => {
      navigate(`/inbox/${id}`)
    },
    [navigate],
  )
  const handleCloseDetail = useCallback(() => {
    navigate("/inbox")
  }, [navigate])

  const handleOpenItem = useCallback(
    (item: InboxActivityItem) => {
      if (item.unread) {
        runPendingAction(pendingActionKey("inbox.markRead", item.id), async () => {
          await sendCommandWithFeedback(socket, { type: "inbox.markRead", ids: [item.id] })
        })
      }
      if (item.chatId !== undefined) navigate(chatPath(item.chatId))
    },
    [navigate, socket],
  )

  const handleBulkRemoved = useCallback(
    (removedIds: readonly string[]) => {
      useInboxStore.getState().clearChecked()
      if (selectedId !== null && removedIds.includes(selectedId)) navigate("/inbox")
    },
    [navigate, selectedId],
  )

  const handleMarkAll = useCallback(() => {
    runPendingAction(MARK_ALL_KEY, async () => {
      await sendCommandWithFeedback(socket, { type: "inbox.markAllRead" })
    })
  }, [socket])

  const handleLoadOlder = useCallback(() => {
    runPendingAction(LOAD_OLDER_KEY, async () => {
      const state = useInboxStore.getState()
      const cursors = olderPageCursors(state.threads, state.items, state.filter)
      const [olderThreads, olderItems] = await Promise.all([
        sendCommandWithFeedback(socket, { type: "inbox.page", beforeTs: cursors.threadBefore, limit: 50, filter: state.filter }),
        sendCommandWithFeedback(socket, { type: "inbox.page", beforeTs: cursors.itemBefore, limit: 50, filter: state.filter }),
      ])
      useInboxStore.getState().appendPage({
        threads: olderThreads.threads,
        items: olderItems.items,
      })
    })
  }, [socket])

  useInboxKeyboard(records, selected, handleOpenThread, handleCloseDetail)

  const inList = selectedId !== null && records.some((record) => record.id === selectedId)
  const prevId = inList ? adjacentThreadId(records, selectedId, -1) : null
  const nextId = inList ? adjacentThreadId(records, selectedId, 1) : null
  const emptyReason = inboxEmptyReason({ loaded: snapshotAt > 0, tab, quick, query, inboxCount: counts.all })
  const handleShowShortcuts = useCallback(() => useInboxStore.getState().setShortcutsOpen(true), [])

  const hasMore = tab === "activity" && !exhausted && threads.length + items.length < total

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <PageTopBar
        trail={inboxTrail}
        trailing={
          <>
            <span className="shrink-0 text-13 tabular-nums text-muted-foreground max-roomy:hidden">{unread} unread</span>
            <InboxShortcutHint label="Keyboard shortcuts" action="inboxShowShortcuts">
              <Button variant="none" size="none" aria-label="Keyboard shortcuts" className={cn(INBOX_HEADER_BUTTON, "max-md:hidden")} onClick={handleShowShortcuts}>
                <Keyboard aria-hidden strokeWidth={1.7} className="size-[18px]" />
              </Button>
            </InboxShortcutHint>
            <Button variant="none" size="none" disabled={unread === 0} pending={markAllPending} className={cn(INBOX_HEADER_BUTTON, "px-[10px] disabled:opacity-50")} onClick={handleMarkAll}>
              Mark all read
            </Button>
          </>
        }
      />
      <h1 className="sr-only">Inbox, {unread} unread</h1>
      <div className={cn("space-y-3 border-b border-border px-[22px] pb-3 max-roomy:px-3", selected !== null && "max-md:hidden")}>
        <div className="flex flex-wrap items-center gap-[9px]">
          <SegmentedControl value={tab} onValueChange={handleTab} options={TAB_OPTIONS} size="sm" />
          <InboxSearchBox />
        </div>
        <InboxControlsRow
          checkedIds={checkedIds}
          tab={tab}
          filter={filter}
          targets={targets}
          quick={quick}
          counts={counts}
          onBulkRemoved={handleBulkRemoved}
        />
      </div>
      <div className="relative flex min-h-0 flex-1">
        <div className="min-w-0 flex-1 overflow-y-auto md:max-w-[440px] md:flex-none md:basis-[420px] md:border-r md:border-border">
          {records.length === 0 ? (
            <InboxEmptyList reason={emptyReason} tab={tab} quick={quick} query={query} />
          ) : (
            groups.map((group) => (
              <section key={group.key} aria-label={group.label}>
                <h2 className="px-4 pb-[7px] pt-[18px] text-13 font-[550] text-muted-foreground">{group.label}</h2>
                {group.records.map((record) => (
                  <InboxRecordRow
                    key={record.id}
                    record={record}
                    selectedId={selectedId}
                    checked={checked}
                    anyChecked={anyChecked}
                    now={snapshotAt}
                    onOpenThread={handleOpenThread}
                    onOpenItem={handleOpenItem}
                  />
                ))}
              </section>
            ))
          )}
          {hasMore ? (
            <div className="px-4 py-4">
              <Button variant="secondary" size="sm" pending={olderPending} onClick={handleLoadOlder}>
                Load older
              </Button>
            </div>
          ) : null}
        </div>
        {selected === null ? (
          <div className="hidden min-w-0 flex-1 items-center justify-center px-6 text-sm leading-[1.65] text-muted-foreground md:flex">
            Select a thread to read it.
          </div>
        ) : (
          <div className="absolute inset-0 z-20 flex min-w-0 bg-background md:static md:z-auto md:flex-1">
            <InboxThreadDetail
              thread={selected}
              prevId={prevId}
              nextId={nextId}
              onOpenThread={handleOpenThread}
              onBack={handleCloseDetail}
              onArchived={handleCloseDetail}
              onSnoozed={handleCloseDetail}
            />
          </div>
        )}
      </div>
      <InboxShortcutsDialog />
    </div>
  )
}

interface RowProps {
  record: InboxRecord
  selectedId: string | null
  checked: Readonly<Record<string, true>>
  anyChecked: boolean
  now: number
  onOpenThread: (threadId: string) => void
  onOpenItem: (item: InboxActivityItem) => void
}

function InboxRecordRow({ record, selectedId, checked, anyChecked, now, onOpenThread, onOpenItem }: RowProps) {
  if (record.kind === "thread") {
    return (
      <InboxThreadRow
        thread={record.thread}
        selected={record.id === selectedId}
        checked={checked[record.id] === true}
        anyChecked={anyChecked}
        now={now}
        onOpen={onOpenThread}
      />
    )
  }
  return <InboxActivityRow item={record.item} now={now} onOpen={onOpenItem} />
}

interface ControlsProps {
  checkedIds: readonly string[]
  tab: InboxTabId
  filter: InboxFilter
  targets: ReturnType<typeof listInboundTargets>
  quick: InboxQuickFilter
  counts: InboxQuickCounts
  onBulkRemoved: (threadIds: readonly string[]) => void
}

function InboxControlsRow({ checkedIds, tab, filter, targets, quick, counts, onBulkRemoved }: ControlsProps) {
  if (checkedIds.length > 0) return <InboxBulkBar threadIds={checkedIds} onArchived={onBulkRemoved} onSnoozed={onBulkRemoved} />
  if (tab === "activity") return <InboxFilterBar filter={filter} targets={targets} />
  return <InboxQuickFilters value={quick} counts={counts} />
}
