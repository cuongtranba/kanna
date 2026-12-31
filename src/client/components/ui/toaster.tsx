import { useCallback, useEffect, useRef } from "react"
import { X } from "lucide-react"
import { timerAdapter } from "#client/adapters/timer.adapter.ts"
import type { TimerPort } from "#client/ports/timerPort.ts"
import { Button } from "#client/components/ui/button.tsx"
import { Notice, noticeRole } from "#client/components/ui/notice.tsx"
import { staysUntilDismissed, TOAST_LIFETIME_MS, useNoticeToastStore, VISIBLE_TOAST_LIMIT, type NoticeToast } from "#client/stores/noticeToastStore.ts"

function ToastCard({ toast }: { toast: NoticeToast }) {
  const dismiss = useNoticeToastStore((state) => state.dismiss)
  const { id, action } = toast
  const handleDismiss = useCallback(() => dismiss(id), [dismiss, id])
  const handleAction = useCallback(() => {
    action?.run()
    dismiss(id)
  }, [action, dismiss, id])
  return (
    <Notice
      tone={toast.tone}
      placement="toast"
      role={noticeRole(toast.tone)}
      title={toast.title}
      meta={toast.description}
      className="kanna-notice-in pointer-events-auto"
      actions={(
        <>
          {action ? <Button variant="secondary" size="sm" onClick={handleAction}>{action.label}</Button> : null}
          <Button variant="ghost" size="icon-sm" aria-label="Dismiss" onClick={handleDismiss}>
            <X aria-hidden strokeWidth={1.7} className="size-4" />
          </Button>
        </>
      )}
    />
  )
}

function useToastLifetimes(toasts: readonly NoticeToast[], held: boolean, timer: TimerPort) {
  const dismiss = useNoticeToastStore((state) => state.dismiss)
  const running = useRef(new Map<string, number>())

  useEffect(() => {
    const live = running.current
    for (const [id, handle] of live) {
      if (held || !toasts.some((toast) => toast.id === id)) {
        timer.clearTimeout(handle)
        live.delete(id)
      }
    }
    if (held) return
    for (const toast of toasts) {
      if (staysUntilDismissed(toast) || live.has(toast.id)) continue
      live.set(toast.id, timer.setTimeout(() => {
        live.delete(toast.id)
        dismiss(toast.id)
      }, TOAST_LIFETIME_MS))
    }
  }, [dismiss, held, timer, toasts])

  useEffect(() => {
    const live = running.current
    return () => {
      for (const handle of live.values()) timer.clearTimeout(handle)
      live.clear()
    }
  }, [timer])
}

export function Toaster({ timer = timerAdapter }: { timer?: TimerPort }) {
  const toasts = useNoticeToastStore((state) => state.toasts)
  const held = useNoticeToastStore((state) => state.held)
  const hold = useNoticeToastStore((state) => state.hold)
  const release = useNoticeToastStore((state) => state.release)
  const dismissAll = useNoticeToastStore((state) => state.dismissAll)
  useToastLifetimes(toasts, held, timer)

  if (toasts.length === 0) return null
  const visible = toasts.slice(-VISIBLE_TOAST_LIMIT)
  const hiddenCount = toasts.length - visible.length
  return (
    <section
      aria-label="Notifications"
      data-notice-toaster=""
      onPointerEnter={hold}
      onPointerLeave={release}
      onFocus={hold}
      onBlur={release}
      className="pointer-events-none fixed right-4 top-16 z-[60] flex w-[min(380px,calc(100vw-2rem))] flex-col-reverse gap-2"
    >
      {hiddenCount > 0 ? (
        <div className="pointer-events-auto flex items-center justify-between gap-3 rounded-[14px] border border-card-border bg-popover py-1 pl-3.5 pr-1 text-13 text-row-meta shadow-dialog">
          <span className="min-w-0 truncate tabular-nums">and {hiddenCount} more</span>
          <Button variant="ghost" size="sm" className="shrink-0" onClick={dismissAll}>Dismiss all</Button>
        </div>
      ) : null}
      {visible.map((toast) => <ToastCard key={toast.id} toast={toast} />)}
    </section>
  )
}
