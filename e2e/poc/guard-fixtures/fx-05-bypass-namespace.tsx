import * as R from "react"
export function A({ first, last }: { first: string; last: string }) { const [full, setFull] = R.useState(""); R.useEffect(() => { setFull(first + " " + last) }, [first, last]); return <p>{full}</p> }
