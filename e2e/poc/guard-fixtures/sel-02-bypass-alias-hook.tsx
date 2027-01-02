import { useChatStore } from "#client/render-gate-poc/store.ts"
const useThing = useChatStore
export function A() { const list = useThing((s) => s.list ?? []); return <p>{list.length}</p> }
