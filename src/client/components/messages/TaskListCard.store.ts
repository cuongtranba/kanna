import { create } from "zustand"

interface TaskListCardState {
  expandedByChat: Readonly<Record<string, boolean>>
  toggleTaskList: (chatId: string) => void
}

export const useTaskListCardStore = create<TaskListCardState>()((set) => ({
  expandedByChat: {},
  toggleTaskList: (chatId) =>
    set((state) => ({ expandedByChat: { ...state.expandedByChat, [chatId]: !state.expandedByChat[chatId] } })),
}))
