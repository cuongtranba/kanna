import { memo } from "react"
const Row = memo(function Row({ onOpen }: { onOpen: () => void }) { return <button type="button" onClick={onOpen}>x</button> })
export function A({ open }: { open: (id: string) => void }) { return <Row onOpen={() => open("a")} /> }
