import type { ReactNode } from "react"
import { cn } from "#client/lib/utils.ts"
import { statusToneClass, type StatusTone } from "#client/lib/statusLabel.ts"
import { StateMark } from "#client/components/ui/state-mark.tsx"

export type NoticePlacement = "row" | "toast" | "inline"

const PLACEMENT_CLASS: Readonly<Record<NoticePlacement, string>> = {
  row: "px-4 py-2.5",
  toast: "rounded-[14px] border border-card-border bg-popover px-3.5 py-3 text-popover-foreground shadow-dialog",
  inline: "rounded-[14px] border border-card-border bg-field px-3.5 py-3",
}

export interface NoticeProps {
  tone: StatusTone
  placement: NoticePlacement
  title: ReactNode
  meta?: ReactNode
  actions?: ReactNode
  emphasis?: boolean
  role?: "status" | "alert"
  className?: string
}

export function noticeRole(tone: StatusTone): "status" | "alert" {
  return tone === "destructive" ? "alert" : "status"
}

export function Notice({ tone, placement, title, meta, actions, emphasis = placement !== "row", role, className }: NoticeProps) {
  return (
    <div role={role} data-notice={placement} data-notice-tone={tone} className={cn("flex min-w-0 items-start gap-3 text-left text-sm leading-[1.45] text-foreground", PLACEMENT_CLASS[placement], className)}>
      <StateMark tone={tone} className={cn("mt-0.5 h-4 w-[11px]", statusToneClass(tone))} />
      <div className="min-w-0 flex-1">
        <div className={cn("min-w-0 whitespace-pre-wrap break-words", emphasis && "font-semibold")}>{title}</div>
        {meta ? <div className="min-w-0 break-words text-13 text-status-text">{meta}</div> : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-1.5">{actions}</div> : null}
    </div>
  )
}
