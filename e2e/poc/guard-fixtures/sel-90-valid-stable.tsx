import { useShallow } from "zustand/react/shallow"
import { useChatStore } from "#client/render-gate-poc/store.ts"
const EMPTY: string[] = []
export function A() { const list = useChatStore((s) => s.list ?? EMPTY); const f = useChatStore(useShallow((s) => s.list.filter(Boolean))); const n = useChatStore((s) => s.list.length); return <p>{list.length + f.length + n}</p> }
