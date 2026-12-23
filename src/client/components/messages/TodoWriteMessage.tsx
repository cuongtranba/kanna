import { Circle, ListChecks } from "lucide-react"
import { cn } from "#client/lib/utils.ts"
import type { HydratedToolCall } from "#shared/types.ts"
import { CARD_BOX } from "#client/app/ChatPage/detail/cardActions.ts"
import { WorkspaceIcon } from "#client/components/workspace/WorkspaceIcon.tsx"

const TODO_ICON_CLASS = "size-4 shrink-0"

const STATUS_CONFIG = {
  completed: { icon: <WorkspaceIcon name="done" className={cn(TODO_ICON_CLASS, "text-status-done")} />, textClass: "text-muted-foreground" },
  in_progress: { icon: <WorkspaceIcon name="run" className={cn(TODO_ICON_CLASS, "text-status-running")} />, textClass: "font-[550] text-foreground" },
  pending: { icon: <Circle aria-hidden strokeWidth={1.7} className={cn(TODO_ICON_CLASS, "text-muted-foreground")} />, textClass: "text-footer-text" },
} as const

interface Props {
  message: Extract<HydratedToolCall, { toolKind: "todo_write" }>
}

export function TodoWriteMessage({ message }: Props) {
  const todos = message.input.todos

  if (!todos.length) return null

  return (
    <div className="w-full">
      <div className={cn(CARD_BOX, "my-0 overflow-hidden p-0")}>
        <h3 className="flex items-center gap-2 border-b border-border px-[17px] py-3 text-sm font-[550] text-foreground">
          <ListChecks aria-hidden strokeWidth={1.7} className="size-4 text-muted-foreground" />
          Progress
        </h3>
        <div>
          {todos.map((todo, index) => {
            const isLast = index === todos.length - 1
            const { icon, textClass } = STATUS_CONFIG[todo.status]
            return (
              <div
                key={index}
                className={cn(
                  "flex items-center gap-3 px-[17px] py-2.5",
                  !isLast && "border-b border-border"
                )}
              >
                {icon}
                <span className={cn("min-w-0 break-words text-sm", textClass)}>
                  {todo.status === "in_progress" ? todo.activeForm : todo.content}
                </span>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
