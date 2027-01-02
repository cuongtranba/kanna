import { useChatStore } from "#client/render-gate-poc/store.ts"
export function A() { const v = useChatStore((s) => ({ a: s.list, b: s.name })); return <p>{v.b}</p> }
