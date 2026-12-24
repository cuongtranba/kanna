import { Fragment, type ReactNode } from "react"
import type { LucideIcon } from "lucide-react"
import { ContextMenuContent, ContextMenuItem, ContextMenuSeparator } from "#client/components/ui/context-menu.tsx"

export interface MenuAction {
  id: string
  label: string
  icon: LucideIcon
  run: () => void
  destructive?: boolean
  disabled?: boolean
  keepsMenuOpen?: boolean
  separatorAfter?: boolean
}

interface SelectEvent {
  preventDefault: () => void
  stopPropagation: () => void
}

const DESTRUCTIVE_CONTEXT_CLASS =
  "text-destructive-text hover:bg-destructive/10 focus:bg-destructive/10"

export function runContextMenuAction(action: MenuAction, event: SelectEvent): void {
  if (action.keepsMenuOpen) event.preventDefault()
  else event.stopPropagation()
  if (action.disabled) return
  action.run()
}

export function ContextMenuActions({ actions }: { actions: MenuAction[] }): ReactNode {
  return (
    <ContextMenuContent>
      {actions.map((action) => (
        <Fragment key={action.id}>
          <ContextMenuItem
            disabled={action.disabled}
            className={action.destructive ? DESTRUCTIVE_CONTEXT_CLASS : undefined}
            onSelect={(event) => runContextMenuAction(action, event)}
          >
            <action.icon className="size-4" strokeWidth={1.7} />
            <span>{action.label}</span>
          </ContextMenuItem>
          {action.separatorAfter ? <ContextMenuSeparator /> : null}
        </Fragment>
      ))}
    </ContextMenuContent>
  )
}
