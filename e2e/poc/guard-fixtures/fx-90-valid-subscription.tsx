import { useEffect, useRef } from "react"
export function A({ onKey }: { onKey: (e: Event) => void }) { const ref = useRef<HTMLDivElement>(null); useEffect(() => { const node = ref.current; node?.addEventListener("keydown", onKey); return () => node?.removeEventListener("keydown", onKey) }, [onKey]); return <div ref={ref} /> }
