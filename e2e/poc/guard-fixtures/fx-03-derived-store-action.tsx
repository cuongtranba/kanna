import { useEffect } from "react"
import { useChatStore } from "#client/render-gate-poc/store.ts"
export function A({ first, last }: { first: string; last: string }) { const setName = useChatStore((s) => s.setName); const name = useChatStore((s) => s.name); useEffect(() => { setName(first + " " + last) }, [first, last, setName]); return <p>{name}</p> }
