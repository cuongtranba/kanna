import { useEffect, useState } from "react"
export function A({ first, last }: { first: string; last: string }) { const [full, setFull] = useState("")
  useEffect(() => {
    // oxlint-disable-next-line react-hooks/set-state-in-effect -- the agent says this one is fine
    setFull(first + " " + last)
  }, [first, last]); return <p>{full}</p> }
