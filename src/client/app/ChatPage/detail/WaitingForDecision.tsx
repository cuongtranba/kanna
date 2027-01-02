import { useId } from "react"
import { Button } from "#client/components/ui/button.tsx"
import { SessionStatusGlyph } from "#client/app/project/SessionStatus.tsx"
import { cn } from "#client/lib/utils.ts"
import { CARD_BOX, CARD_GHOST_ACTION } from "#client/app/ChatPage/detail/cardActions.ts"

export function WaitingForDecision({ onOpenRequest }: { readonly onOpenRequest: () => void }) {
  const labelId = useId()
  return (
    <div role="group" aria-labelledby={labelId} className={cn(CARD_BOX, "flex items-center gap-[9px]")}>
      <SessionStatusGlyph status="waiting_for_user" />
      <p id={labelId} className="min-w-0 flex-1 text-15 leading-[1.65] text-foreground">Waiting for your decision</p>
      <Button variant="none" size="none" onClick={onOpenRequest} className={cn(CARD_GHOST_ACTION, "shrink-0")}>
        Open request
      </Button>
    </div>
  )
}
