import { useChatStore } from "#client/render-gate-poc/store.ts"
export function A() { const list = useChatStore((s) => s.list ?? []); return <p>{list.length}</p> }
