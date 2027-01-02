import { create } from "zustand"
export interface S { list: string[]; name: string; byId: Record<string, string>; setName: (n: string) => void }
export const useChatStore = create<S>((set) => ({ list: [], name: "", byId: {}, setName: (name) => set({ name }) }))
