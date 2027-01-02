import type { KannaStatus } from "#shared/types.ts"
import { WorkspaceIcon, type WorkspaceIconName } from "#client/components/workspace/WorkspaceIcon.tsx"
import { IN_LINE_LABEL, statusLabel, statusMotionClass } from "#client/lib/statusLabel.ts"
import { useIsInLine } from "#client/stores/runsStore.ts"
import { HoverHint } from "#client/components/ui/truncated-text.tsx"
import { cn } from "#client/lib/utils.ts"

interface StatusLook {
  readonly icon: WorkspaceIconName
  readonly text: string
  readonly iconTone: string
}

const STATUS_LOOKS: Readonly<Record<KannaStatus, StatusLook>> = {
  waiting_for_user: { icon: "wait", text: "text-status-waiting", iconTone: "" },
  starting: { icon: "run", text: "text-status-running", iconTone: "" },
  running: { icon: "run", text: "text-status-running", iconTone: "" },
  failed: { icon: "close", text: "text-destructive-text", iconTone: "" },
  idle: { icon: "done", text: "text-status-text", iconTone: "text-status-done" },
}

const IN_LINE_LOOK: StatusLook = { icon: "clock", text: "text-status-text", iconTone: "" }

export interface SessionStatusProps {
  readonly status: KannaStatus
  readonly label?: string
  readonly iconClassName?: string
  readonly live?: boolean
  readonly inLine?: boolean
}

export function ChatSessionStatus({ chatId, status }: { readonly chatId: string; readonly status: KannaStatus }) {
  const inLine = useIsInLine(chatId, status)
  return <SessionStatus status={status} inLine={inLine} label={inLine ? IN_LINE_LABEL : undefined} />
}

export function SessionStatusGlyph({ status, inLine = false, live = true, className }: { readonly status: KannaStatus; readonly inLine?: boolean; readonly live?: boolean; readonly className?: string }) {
  const look = inLine ? IN_LINE_LOOK : STATUS_LOOKS[status]
  return <WorkspaceIcon name={look.icon} className={cn("pointer-events-none size-4", look.text, look.iconTone, live && !inLine && statusMotionClass(status), className)} />
}

export function ChatSessionStatusIcon({ chatId, status }: { readonly chatId: string; readonly status: KannaStatus }) {
  const inLine = useIsInLine(chatId, status)
  const label = inLine ? IN_LINE_LABEL : statusLabel(status)
  return (
    <HoverHint label={label}>
      <span role="img" aria-label={label} className="flex h-8 w-full items-center justify-center">
        <SessionStatusGlyph status={status} inLine={inLine} className="size-[18px]" />
      </span>
    </HoverHint>
  )
}

export function SessionStatus({ status, label = statusLabel(status), iconClassName, live = true, inLine = false }: SessionStatusProps) {
  const look = inLine ? IN_LINE_LOOK : STATUS_LOOKS[status]
  return (
    <span className={cn("flex shrink-0 items-center gap-1.5 whitespace-nowrap text-13 leading-[1.45] max-roomy:text-xs max-roomy:leading-[1.45]", look.text)}>
      <SessionStatusGlyph status={status} inLine={inLine} live={live} className={iconClassName} />
      {label}
    </span>
  )
}
