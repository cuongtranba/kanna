import { useChatStore } from "#client/render-gate-poc/store.ts"
export function A() { const s = useChatStore(); return <p>{s.name}</p> }
