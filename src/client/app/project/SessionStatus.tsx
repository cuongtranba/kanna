import type { KannaStatus } from "#shared/types.ts"
import { WorkspaceIcon, type WorkspaceIconName } from "#client/components/workspace/WorkspaceIcon.tsx"
import { statusLabel, statusMotionClass } from "#client/lib/statusLabel.ts"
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

export interface SessionStatusProps {
  readonly status: KannaStatus
  readonly label?: string
  readonly iconClassName?: string
  readonly live?: boolean
}

export function SessionStatus({ status, label = statusLabel(status), iconClassName, live = true }: SessionStatusProps) {
  const look = STATUS_LOOKS[status]
  return (
    <span className={cn("flex shrink-0 items-center gap-1.5 whitespace-nowrap text-13 leading-[1.45] max-roomy:text-xs max-roomy:leading-[1.45]", look.text)}>
      <WorkspaceIcon name={look.icon} className={cn("size-4", look.iconTone, live && statusMotionClass(status), iconClassName)} />
      {label}
    </span>
  )
}
