import { useChatStore } from "#client/render-gate-poc/store.ts"
export function A() { const list = useChatStore((s) => s.list.filter(Boolean)); return <p>{list.length}</p> }
