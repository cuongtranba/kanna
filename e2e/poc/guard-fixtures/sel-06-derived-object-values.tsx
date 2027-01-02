import { useChatStore } from "#client/render-gate-poc/store.ts"
export function A() { const v = useChatStore((s) => Object.values(s.byId)); return <p>{v.length}</p> }
