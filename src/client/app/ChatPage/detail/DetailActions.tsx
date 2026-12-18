import type { ReactNode } from "react"
import { Button } from "../../../components/ui/button"
import { WorkspaceIcon } from "../../../components/workspace/WorkspaceIcon"
import { cn } from "../../../lib/utils"
import { CARD_GHOST_ACTION } from "./cardActions"

export function DetailActions({ owner, onOpenInspector }: { readonly owner: ReactNode; readonly onOpenInspector: () => void }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-[9px] gap-y-1">
      <p className="min-w-0 flex-1 truncate text-13 text-muted-foreground">{owner}</p>
      <Button variant="none" size="none" onClick={onOpenInspector} className={cn(CARD_GHOST_ACTION, "shrink-0")}>
        <WorkspaceIcon name="code" />
        Open in Inspector
      </Button>
    </div>
  )
}
