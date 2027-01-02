import { useEffect } from "react"
export function A({ onKey }: { onKey: (e: Event) => void }) { useEffect(() => { globalThis.addEventListener("keydown", onKey) }, [onKey]); return null }
