import { useChatStore } from "#client/render-gate-poc/store.ts"
export function A({ n }: { n: string }) { useChatStore.getState().setName(n); return <p>{n}</p> }
