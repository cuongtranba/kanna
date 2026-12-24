import { createContext, useContext, useRef } from "react"

export const ShownContext = createContext(true)

export function useHeldSelector<State, Selected>(select: (state: State) => Selected, isFollowing: boolean): (state: State) => Selected {
  const held = useRef<{ value: Selected } | null>(null)
  return (state) => {
    if (isFollowing || held.current === null) held.current = { value: select(state) }
    return held.current.value
  }
}

export function useIsShown(): boolean {
  return useContext(ShownContext)
}
