import { cn } from "#client/lib/utils.ts"
import { stateMarkKind, stateMarkStrokes } from "#client/lib/stateMark.ts"
import { WorkspaceIcon } from "#client/components/workspace/WorkspaceIcon.tsx"
import { statusMotionClass, statusToneClass, type StatusTone } from "#client/lib/statusLabel.ts"

export function StateMark({ tone, working = false, className }: { tone: StatusTone; working?: boolean; className?: string }) {
  if (working) return <WorkspaceIcon name="run" className={cn("size-3.5", statusMotionClass("running"), className)} />
  const strokes = stateMarkStrokes(stateMarkKind(tone))
  return (
    <svg
      aria-hidden
      viewBox="0 0 9 13"
      className={cn("inline-block h-3.5 w-[9px] shrink-0 align-[-2px]", className)}
    >
      {strokes.map((s, i) => (
        <line
          key={i}
          x1={s.x1}
          y1={s.y1}
          x2={s.x2}
          y2={s.y2}
          stroke="currentColor"
          strokeWidth={1.5}
        />
      ))}
    </svg>
  )
}

export function StateMarkLabel({
  tone,
  label,
  working,
  className,
}: {
  tone: StatusTone
  label: string
  working?: boolean
  className?: string
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-[7px] font-mono text-xs tracking-wide tabular-nums",
        statusToneClass(tone),
        className,
      )}
    >
      <StateMark tone={tone} working={working} />
      {label}
    </span>
  )
}
