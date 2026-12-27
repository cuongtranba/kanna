import { useMemo } from "react"
import { TaskListCard, type TaskListRow } from "#client/components/messages/TaskListCard.tsx"
import type { HydratedToolCall, LoopRowStatus } from "#shared/types.ts"

type TodoWriteCall = Extract<HydratedToolCall, { toolKind: "todo_write" }>

const ROW_STATUS: Record<TodoWriteCall["input"]["todos"][number]["status"], LoopRowStatus> = {
  completed: "done",
  in_progress: "running",
  pending: "pending",
}

interface Props {
  message: TodoWriteCall
  chatId: string
  live: boolean
}

export function TodoWriteMessage({ message, chatId, live }: Props) {
  const todos = message.input.todos
  const rows = useMemo(() => todos.map((todo, index): TaskListRow => ({
    id: String(index),
    label: todo.status === "in_progress" ? todo.activeForm : todo.content,
    status: ROW_STATUS[todo.status],
  })), [todos])

  if (rows.length === 0) return null

  return (
    <TaskListCard
      chatId={chatId}
      title="Progress"
      rows={rows}
      completed={rows.filter((row) => row.status === "done").length}
      total={rows.length}
      live={live}
    />
  )
}
