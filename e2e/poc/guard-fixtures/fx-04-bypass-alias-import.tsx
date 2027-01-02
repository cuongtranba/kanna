import { useEffect as ue, useState as us } from "react"
export function A({ first, last }: { first: string; last: string }) { const [full, setFull] = us(""); ue(() => { setFull(first + " " + last) }, [first, last]); return <p>{full}</p> }
