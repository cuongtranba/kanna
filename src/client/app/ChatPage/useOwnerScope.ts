import { useCallback, useEffect, useRef } from "react"

interface OwnerScope {
  readonly owner: string
  readonly controller: AbortController
}

export function useOwnerScope(owner: string, onLeave: () => void): () => AbortSignal {
  const scopeRef = useRef<OwnerScope | null>(null)

  useEffect(() => {
    const previous = scopeRef.current
    if (previous?.owner === owner) return
    previous?.controller.abort()
    scopeRef.current = { owner, controller: new AbortController() }
    if (previous) onLeave()
  }, [owner, onLeave])

  return useCallback(() => scopeRef.current?.controller.signal ?? AbortSignal.abort(), [])
}
