import { Button } from "../../../components/ui/button"
import { cn } from "../../../lib/utils"
import { CARD_BOX, CARD_GHOST_ACTION } from "./cardActions"

export function WaitingForDecision({ onAnswer }: { readonly onAnswer: () => void }) {
  return (
    <div className={cn(CARD_BOX, "flex flex-wrap items-center gap-x-3 gap-y-2")}>
      <p className="min-w-0 flex-1 text-15 leading-[1.65] text-foreground">This session is waiting for your decision.</p>
      <Button variant="none" size="none" onClick={onAnswer} className={cn(CARD_GHOST_ACTION, "shrink-0")}>
        Answer in conversation
      </Button>
    </div>
  )
}
