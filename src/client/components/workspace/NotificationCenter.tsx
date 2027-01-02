import { useId, useMemo } from "react"
import { INBOX_PATH } from "#shared/notifications.ts"
import { needsYou, type AppNotice } from "#client/app/notices.ts"
import { settingsSectionPath } from "#client/app/settingsSections.ts"
import { useAppNotices } from "#client/app/useAppNotices.ts"
import { formatAgoLabel } from "#client/lib/formatters.ts"
import { formatUnreadBadge } from "#client/lib/inboxPresentation.ts"
import { sessionFilterLabel } from "#client/lib/sessionIndex.ts"
import { statusMotionClass, statusToneClass } from "#client/lib/statusLabel.ts"
import { cn } from "#client/lib/utils.ts"
import { useNow } from "#client/hooks/useNow.ts"
import { useNotificationCenterStore, type NoticeFilter } from "#client/stores/notificationCenterStore.ts"
import { Notice } from "#client/components/ui/notice.tsx"
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "#client/components/ui/popover.tsx"
import { SegmentedControl, type SegmentedOption } from "#client/components/ui/segmented-control.tsx"
import { WorkspaceIcon } from "#client/components/workspace/WorkspaceIcon.tsx"

export const NOTIFICATIONS_LABEL = "Notifications"
const NEEDS_YOU_LABEL = sessionFilterLabel("needs_you")
const AGE_TICK_MS = 30_000

export interface NotificationBellProps {
  readonly className?: string
  readonly onOpen: (path: string) => void
}

const ROW_CLASS = "block w-full text-left transition-colors hover:bg-hover hover:status-on-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
const FOOTER_LINK_CLASS = "rounded-[7px] px-1.5 py-1 underline-offset-2 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-brand"
const GROUP_HEADING_CLASS = "px-4 pb-1 pt-2.5 text-13 font-[550] text-row-meta"

const FILTER_OPTION_CLASS = "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand"

function noticeDetail(notice: AppNotice, now: number): string {
  const age = formatAgoLabel(notice.at ?? undefined, now)
  return [notice.source, age].flatMap((part) => (part === null || part.length === 0 ? [] : [` · ${part}`])).join("")
}

function NoticeRow({ notice, now, onOpen }: { notice: AppNotice; now: number; onOpen: (path: string) => void }) {
  return (
    <PopoverClose asChild>
      <button type="button" data-notice-id={notice.id} onClick={() => onOpen(notice.path)} className={ROW_CLASS}>
        <Notice
          tone={notice.tone}
          placement="row"
          emphasis={notice.unread}
          title={notice.title}
          meta={(
            <span className="tabular-nums">
              <span className={statusToneClass(notice.tone)}>{notice.label}</span>
              {noticeDetail(notice, now)}
            </span>
          )}
          actions={notice.unread ? (
            <span className="mt-1.5 flex size-2 rounded-full bg-info">
              <span className="sr-only">Unread</span>
            </span>
          ) : null}
        />
      </button>
    </PopoverClose>
  )
}

function NoticeGroup({ heading, notices, now, onOpen }: { heading: string; notices: readonly AppNotice[]; now: number; onOpen: (path: string) => void }) {
  const headingId = useId()
  if (notices.length === 0) return null
  return (
    <section aria-labelledby={headingId} className="border-t border-border first:border-t-0">
      <h3 id={headingId} className={GROUP_HEADING_CLASS}>{heading}</h3>
      <ul>
        {notices.map((notice) => (
          <li key={notice.id}>
            <NoticeRow notice={notice} now={now} onOpen={onOpen} />
          </li>
        ))}
      </ul>
    </section>
  )
}

function filterOptions(total: number, waiting: number): SegmentedOption<NoticeFilter>[] {
  return [
    { value: "all", label: `All ${formatUnreadBadge(total)}` },
    { value: "needs_you", label: `${NEEDS_YOU_LABEL} ${formatUnreadBadge(waiting)}` },
  ]
}

function NoticeList({ titleId, notices, onOpen }: { titleId: string; notices: readonly AppNotice[]; onOpen: (path: string) => void }) {
  const now = useNow(AGE_TICK_MS)
  const filter = useNotificationCenterStore((state) => state.filter)
  const setFilter = useNotificationCenterStore((state) => state.setFilter)
  const waiting = useMemo(() => notices.filter(needsYou), [notices])
  const rest = useMemo(() => notices.filter((notice) => !needsYou(notice)), [notices])
  const options = useMemo(() => filterOptions(notices.length, waiting.length), [notices.length, waiting.length])
  const shown = filter === "all" ? notices.length : waiting.length
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-2.5 pt-3">
        <h2 id={titleId} className="text-15 font-semibold">{NOTIFICATIONS_LABEL}</h2>
        <SegmentedControl value={filter} onValueChange={setFilter} options={options} size="sm" className="tabular-nums" optionClassName={FILTER_OPTION_CLASS} />
      </div>
      <div className="max-h-[min(60dvh,520px)] min-h-0 overflow-y-auto border-t border-border">
        {shown === 0 ? <p className="px-4 py-6 text-sm text-muted-foreground">You’re all caught up.</p> : null}
        <NoticeGroup heading={NEEDS_YOU_LABEL} notices={waiting} now={now} onOpen={onOpen} />
        {filter === "all" ? <NoticeGroup heading="Earlier" notices={rest} now={now} onOpen={onOpen} /> : null}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-2.5 py-2 text-13 text-row-meta">
        <PopoverClose asChild>
          <button type="button" onClick={() => onOpen(INBOX_PATH)} className={FOOTER_LINK_CLASS}>Open Inbox</button>
        </PopoverClose>
        <PopoverClose asChild>
          <button type="button" onClick={() => onOpen(settingsSectionPath("notifications"))} className={FOOTER_LINK_CLASS}>Notification settings</button>
        </PopoverClose>
      </div>
    </>
  )
}

export function NotificationBell({ className, onOpen }: NotificationBellProps) {
  const notices = useAppNotices()
  const waitingCount = useMemo(() => notices.filter(needsYou).length, [notices])
  const countId = useId()
  const titleId = useId()
  return (
    <Popover modal>
      <PopoverTrigger asChild>
        <button type="button" aria-label={NOTIFICATIONS_LABEL} aria-describedby={waitingCount > 0 ? countId : undefined} className={cn(className, "data-[state=open]:bg-selected")}>
          <WorkspaceIcon name="bell" className={waitingCount > 0 ? cn("origin-top fill-current text-status-waiting", statusMotionClass("waiting_for_user")) : undefined} />
          {waitingCount > 0 ? (
            <>
              <span className="whitespace-nowrap text-13 font-[550] max-rail:hidden @max-5xl:hidden">{NEEDS_YOU_LABEL}</span>
              <span id={countId} className="flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-xs leading-none text-primary-foreground tabular-nums">
                {formatUnreadBadge(waitingCount)}
                <span className="sr-only"> need you</span>
              </span>
            </>
          ) : null}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={6} aria-labelledby={titleId} className="w-[min(430px,calc(100vw-28px))] animate-none! overflow-hidden p-0 text-sm leading-[1.45] data-[state=closed]:animate-none!">
        <NoticeList titleId={titleId} notices={notices} onOpen={onOpen} />
      </PopoverContent>
    </Popover>
  )
}
