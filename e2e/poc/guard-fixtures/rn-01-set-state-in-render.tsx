import { useState } from "react"
export function A({ n }: { n: number }) { const [v, setV] = useState(0); setV(n); return <p>{v}</p> }
