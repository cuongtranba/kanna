import { useFx, useSt } from "#client/render-gate-poc/reexport.ts"
export function A({ first, last }: { first: string; last: string }) { const [full, setFull] = useSt(""); useFx(() => { setFull(first + " " + last) }, [first, last]); return <p>{full}</p> }
