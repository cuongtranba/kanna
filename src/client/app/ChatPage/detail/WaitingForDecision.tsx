import { useId } from "react"
import { Button } from "../../../components/ui/button"
import { cn } from "../../../lib/utils"
import { CARD_BOX, CARD_GHOST_ACTION } from "./cardActions"

export function WaitingForDecision({ onOpenRequest }: { readonly onOpenRequest: () => void }) {
  const labelId = useId()
  return (
    <div role="group" aria-labelledby={labelId} className={cn(CARD_BOX, "flex items-center gap-[9px]")}>
      <p id={labelId} className="min-w-0 flex-1 text-15 leading-[1.65] text-foreground">Waiting for your decision</p>
      <Button variant="none" size="none" onClick={onOpenRequest} className={cn(CARD_GHOST_ACTION, "shrink-0")}>
        Open request
      </Button>
    </div>
  )
}
