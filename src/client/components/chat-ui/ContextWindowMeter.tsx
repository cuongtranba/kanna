import { cn } from "#client/lib/utils.ts"
import { type ContextWindowSnapshot, formatContextWindowTokens, formatPercentage } from "#client/lib/contextWindow.ts"
import { Popover, PopoverContent, PopoverTrigger } from "#client/components/ui/popover.tsx"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "#client/components/ui/tooltip.tsx"

export function ContextWindowMeter({ usage }: { usage: ContextWindowSnapshot }) {
  const usedPercentage = usage.usedPercentage !== null && Number.isFinite(usage.usedPercentage)
    ? formatPercentage(usage.usedPercentage)
    : null
  const shownPercent = usage.usedPercentage !== null && Number.isFinite(usage.usedPercentage) ? Math.round(usage.usedPercentage) : null
  const reading = shownPercent !== null ? String(shownPercent) : formatContextWindowTokens(usage.usedTokens)
  const accessibleName = shownPercent !== null
    ? `${usage.compactsAtLimit ? "Auto-compact window" : "Context window"} ${reading}% used`
    : `Context window ${reading} tokens used`
  const normalizedPercentage = Math.max(0, Math.min(100, usage.usedPercentage ?? 0))
  const radius = 9.75
  const circumference = 2 * Math.PI * radius
  const dashOffset = circumference - (normalizedPercentage / 100) * circumference

  return (
    <TooltipProvider>
    <Tooltip>
    <Popover>
      <TooltipTrigger asChild>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="group inline-flex h-9 w-9 cursor-pointer touch-manipulation items-center justify-center rounded-full transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={accessibleName}
        >
          <span className="relative flex h-6 w-6 items-center justify-center">
            <svg
              viewBox="0 0 24 24"
              className="-rotate-90 absolute inset-0 h-full w-full transform-gpu"
              aria-hidden="true"
            >
              <circle
                cx="12"
                cy="12"
                r={radius}
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="text-muted-foreground/20"
              />
              <circle
                cx="12"
                cy="12"
                r={radius}
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                className="text-muted-foreground transition-[stroke-dashoffset] duration-500 ease-out"
              />
            </svg>
            <span
              className={cn(
                "relative flex size-5 items-center justify-center rounded-full bg-background text-xs font-medium",
                "text-muted-foreground",
              )}
            >
              {reading}
            </span>
          </span>
        </button>
      </PopoverTrigger>
      </TooltipTrigger>
      <TooltipContent side="top">{accessibleName}</TooltipContent>
      <PopoverContent side="top" align="center" className="w-max max-w-none px-3 py-2">
        <div className="space-y-1.5 leading-tight">
          {usage.limitTokens !== null && usedPercentage ? (
            <div className="whitespace-nowrap text-xs font-medium text-foreground">
              <span>{usedPercentage}</span>
              <span className="mx-1">·</span>
              <span>{formatContextWindowTokens(usage.usedTokens)}</span>
              <span>/</span>
              <span>
                {formatContextWindowTokens(usage.limitTokens)} {usage.compactsAtLimit ? "auto-compact" : "context used"}
              </span>
            </div>
          ) : (
            <div className="text-sm text-foreground">
              {formatContextWindowTokens(usage.usedTokens)} tokens used so far
            </div>
          )}
          {usage.compactsAtLimit && usage.maxTokens !== undefined ? (
            <div className="whitespace-nowrap text-xs text-muted-foreground">
              {formatContextWindowTokens(usage.maxTokens)} context window
            </div>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
    </Tooltip>
    </TooltipProvider>
  )
}
