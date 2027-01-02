import { useChatStore, type S } from "#client/render-gate-poc/store.ts"
const pick = (s: S) => s.list ?? []
export function A() { const list = useChatStore(pick); return <p>{list.length}</p> }
