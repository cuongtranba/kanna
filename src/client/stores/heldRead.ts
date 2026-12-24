import { useMemo, useSyncExternalStore } from "react"

export interface HeldSource<Value> {
  subscribe: (onChange: () => void) => () => void
  read: () => Value
  canHold: (value: Value) => boolean
}

function createHeldReader<Value>({ read, canHold }: HeldSource<Value>) {
  let last: { value: Value } | null = null
  const latest = () => {
    last = { value: read() }
    return last.value
  }
  const held = () => (last !== null && canHold(last.value) ? last.value : latest())
  return { latest, held }
}

export function useHeldRead<Value>(source: HeldSource<Value>, isFollowing: boolean): Value {
  const reader = useMemo(() => createHeldReader(source), [source])
  const read = isFollowing ? reader.latest : reader.held
  return useSyncExternalStore(source.subscribe, read, read)
}
