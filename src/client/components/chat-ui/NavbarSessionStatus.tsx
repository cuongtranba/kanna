import { useMemo, useRef, type ReactNode, type RefObject } from "react"
import type { ChatStateTimings, KannaStatus } from "#shared/types.ts"
import { Button } from "#client/components/ui/button.tsx"
import { Popover, PopoverAnchor, PopoverContent } from "#client/components/ui/popover.tsx"
import { Reduction } from "#client/components/ui/reduction.tsx"
import { StateMark } from "#client/components/ui/state-mark.tsx"
import { formatCompactDuration, formatLiveDuration } from "#client/lib/formatDuration.ts"
import { statusLabel, statusTone, statusToneClass } from "#client/lib/statusLabel.ts"

const EMPTY_DURATIONS: readonly number[] = []

export const SESSION_ACTIVITY_LABEL = "Session activity"

function isResting(status: KannaStatus): boolean {
  return status === "idle"
}

function isTimed(status: KannaStatus): boolean {
  return status === "starting" || status === "running" || status === "waiting_for_user"
}

function turnCountLabel(count: number): string {
  return count === 1 ? "1 turn" : `${String(count)} turns`
}

function SessionSigil({ durationsMs, live, className }: { durationsMs: readonly number[]; live: boolean; className?: string }) {
  const shown = durationsMs.length + (live ? 1 : 0)
  if (shown === 0) return null
  return (
    <Reduction
      durationsMs={durationsMs}
      live={live}
      label={`Session shape: ${turnCountLabel(shown)}${live ? ", running" : ""}`}
      className={className}
    />
  )
}

function ActivityRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="min-w-0 truncate text-muted-foreground">{label}</dt>
      <dd className="shrink-0 tabular-nums">{children}</dd>
    </div>
  )
}

function SessionActivityDetails({ timings, status, durationsMs }: { timings: ChatStateTimings; status: KannaStatus; durationsMs: readonly number[] }) {
  const live = status === "running"
  const tone = statusTone(status)
  return (
    <div className="space-y-3 text-13 leading-[1.45]">
      <div className="flex min-w-0 items-center gap-2 text-sm font-semibold">
        <StateMark tone={tone} className={statusToneClass(tone)} />
        <span className="min-w-0 truncate tabular-nums">
          {statusLabel(status)} for {formatCompactDuration(timings.derivedAtMs - timings.stateEnteredAt)}
        </span>
      </div>
      {durationsMs.length > 0 || live ? (
        <div className="flex min-w-0 items-center gap-3 text-muted-foreground">
          <SessionSigil durationsMs={durationsMs} live={live} className="size-12" />
          <span className="min-w-0 truncate tabular-nums">{turnCountLabel(durationsMs.length + (live ? 1 : 0))}</span>
        </div>
      ) : null}
      <dl className="space-y-1.5">
        {timings.lastTurnDurationMs != null ? <ActivityRow label="Last turn">{formatCompactDuration(timings.lastTurnDurationMs)}</ActivityRow> : null}
        <ActivityRow label="This session">{formatCompactDuration(timings.derivedAtMs - timings.activeSessionStartedAt)}</ActivityRow>
        <ActivityRow label="Running in total">{formatCompactDuration(timings.cumulativeMs.running)}</ActivityRow>
        <ActivityRow label="Waiting for you in total">{formatCompactDuration(timings.cumulativeMs.waiting_for_user)}</ActivityRow>
        <ActivityRow label="Idle in total">{formatCompactDuration(timings.cumulativeMs.idle)}</ActivityRow>
        <ActivityRow label="Session created">{formatCompactDuration(timings.derivedAtMs - timings.chatCreatedAt)} ago</ActivityRow>
      </dl>
    </div>
  )
}

export interface NavbarSessionStatusProps {
  timings: ChatStateTimings
  status: KannaStatus
  turnDurationsMs?: readonly number[]
  open: boolean
  onOpenChange: (open: boolean) => void
  restingAnchor: RefObject<HTMLElement | null>
}

export function NavbarSessionStatus({ timings, status, turnDurationsMs, open, onOpenChange, restingAnchor }: NavbarSessionStatusProps) {
  const durationsMs = turnDurationsMs ?? EMPTY_DURATIONS
  const triggerRef = useRef<HTMLButtonElement>(null)
  const dismissedOutside = useRef(false)
  const virtualRef = useMemo(() => ({
    current: { getBoundingClientRect: () => (triggerRef.current ?? restingAnchor.current)?.getBoundingClientRect() ?? new DOMRect() },
  }), [restingAnchor])
  const tone = statusTone(status)

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverAnchor virtualRef={virtualRef} />
      {isResting(status) ? null : (
        <Button
          ref={triggerRef}
          data-session-status
          variant="ghost"
          size="none"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => onOpenChange(!open)}
          className="h-8 min-w-0 shrink-0 gap-2 px-[7px] text-header-text"
        >
          <span className="flex shrink-0 items-center gap-1.5">
            <StateMark tone={tone} className={statusToneClass(tone)} />
            <span className="shrink-0 whitespace-nowrap text-13 text-status-text max-[23.5rem]:sr-only">{statusLabel(status)}</span>
          </span>
          {isTimed(status) ? (
            <span className="hidden shrink-0 text-13 tabular-nums text-muted-foreground @md:inline">
              {formatLiveDuration(timings.derivedAtMs - timings.stateEnteredAt)}
            </span>
          ) : null}
          {status === "running" ? (
            <span className="hidden h-5 shrink-0 items-center @2xl:flex">
              <SessionSigil durationsMs={durationsMs} live />
            </span>
          ) : null}
        </Button>
      )}
      <PopoverContent
        align="end"
        aria-label={SESSION_ACTIVITY_LABEL}
        className="w-72 p-4"
        onOpenAutoFocus={() => { dismissedOutside.current = false }}
        onInteractOutside={(event) => {
          const target = event.target
          if (target instanceof Node && triggerRef.current?.contains(target)) {
            event.preventDefault()
            return
          }
          dismissedOutside.current = true
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          if (!dismissedOutside.current) (triggerRef.current ?? restingAnchor.current)?.focus()
        }}
      >
        <SessionActivityDetails timings={timings} status={status} durationsMs={durationsMs} />
      </PopoverContent>
    </Popover>
  )
}
