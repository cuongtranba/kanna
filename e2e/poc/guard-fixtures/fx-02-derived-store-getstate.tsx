import { useEffect } from "react"
import { useChatStore } from "#client/render-gate-poc/store.ts"
export function A({ first, last }: { first: string; last: string }) { useEffect(() => { useChatStore.getState().setName(first + " " + last) }, [first, last]); return <p>{first}</p> }
