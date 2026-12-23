import { Loader2, X } from "lucide-react"
import { MetaRow, MetaContent } from "#client/components/messages/shared.tsx"
import { AnimatedShinyText } from "#client/components/ui/animated-shiny-text.tsx"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { Spinner } from "#client/components/ui/spinner.tsx"
import { cn } from "#client/lib/utils.ts"

interface DrainingIndicatorProps {
  chatId: string | null
  onStop: () => Promise<void>
}

export function DrainingIndicator({ chatId, onStop }: DrainingIndicatorProps) {
  const stopKey = pendingActionKey("chat.stopDraining", chatId ?? "")
  const stopPending = usePendingAction(stopKey)
  return (
    <MetaRow className="ml-[1px]">
      <MetaContent>
        <div className="group/draining relative flex items-center gap-1.5">
          <div className={cn("flex items-center gap-1.5 group-hover/draining:opacity-0 transition-opacity", stopPending && "opacity-0")}>
            <Loader2 aria-hidden strokeWidth={1.7} className="size-4 animate-spin text-muted-foreground" />
            <AnimatedShinyText className="ml-[1px] text-sm">
              Running...
            </AnimatedShinyText>
          </div>
          <button
            type="button"
            onClick={() => runPendingAction(stopKey, onStop)}
            disabled={stopPending}
            aria-busy={stopPending || undefined}
            className={cn(
              "absolute inset-0 flex cursor-pointer items-center gap-1.5 rounded-[7px] opacity-0 transition-opacity group-hover/draining:opacity-100 focus-visible:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-default",
              stopPending && "opacity-100",
            )}
          >
            {stopPending
              ? <Spinner className="size-4 text-muted-foreground" />
              : <X aria-hidden strokeWidth={1.7} className="size-4 text-muted-foreground" />}
            <span className="text-sm text-muted-foreground">
              {stopPending ? "Stopping…" : "Stop"}
            </span>
          </button>
        </div>
      </MetaContent>
    </MetaRow>
  )
}
