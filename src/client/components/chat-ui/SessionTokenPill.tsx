import {
  type SessionTotals,
  formatContextWindowTokens,
  formatCostUsd,
  formatPercentage,
} from "#client/lib/contextWindow.ts"
import { cn } from "#client/lib/utils.ts"
import { TOUCH_HIT_AREA } from "#client/app/ChatPage/detail/cardActions.ts"
import { Popover, PopoverContent, PopoverTrigger } from "#client/components/ui/popover.tsx"

interface SessionTokenPillProps {
  totals: SessionTotals | null
  className?: string
}

export function SessionTokenPill({ totals, className }: SessionTokenPillProps) {
  if (!totals) return null

  const cacheLabel = totals.cacheHitPercentage === null
    ? null
    : formatPercentage(Math.max(0, Math.min(100, totals.cacheHitPercentage)))

  const hasCost = totals.costUsd > 0
  const costLabel = hasCost ? formatCostUsd(totals.costUsd) : null
  const total = formatContextWindowTokens(totals.inputTokens + totals.outputTokens)
  const details = [
    `${formatContextWindowTokens(totals.inputTokens)} in`,
    `${formatContextWindowTokens(totals.outputTokens)} out`,
    ...(cacheLabel === null ? [] : [`${cacheLabel} cache`]),
    ...(costLabel === null ? [] : [costLabel]),
  ].join(", ")

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            TOUCH_HIT_AREA,
            "inline-flex min-h-9 shrink-0 cursor-pointer touch-manipulation items-center gap-1 whitespace-nowrap rounded-[9px] px-2 text-13 tabular-nums text-footer-text transition-colors hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            className,
          )}
        >
          <span className="sr-only">Session tokens: </span>
          <span className="font-medium text-foreground">{total}</span>{" "}
          <span className="max-roomy:sr-only">tokens</span>
          <span className="sr-only"> ({details})</span>
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" align="center" className="w-max max-w-none px-3 py-2">
        <div className="space-y-1 text-xs leading-tight">
          <Row label="Input" value={formatContextWindowTokens(totals.inputTokens)} />
          <Row label="Output" value={formatContextWindowTokens(totals.outputTokens)} />
          <Row label="Cache read" value={formatContextWindowTokens(totals.cachedTokens)} />
          {cacheLabel !== null
            ? <Row label="Cache hit" value={cacheLabel} />
            : null}
          {costLabel !== null
            ? <Row label="Cost" value={costLabel} />
            : null}
        </div>
      </PopoverContent>
    </Popover>
  )
}



function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-6 whitespace-nowrap">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium tabular-nums text-foreground">{value}</span>
    </div>
  )
}
