import { useCallback, useEffect, useRef } from "react"

export function useOwnerScope(owner: string | null, onLeave: () => void): () => AbortSignal {
  const scopeRef = useRef<AbortController | null>(null)

  useEffect(() => {
    if (owner === null) return
    const controller = new AbortController()
    scopeRef.current = controller
    return () => {
      controller.abort()
      if (scopeRef.current === controller) scopeRef.current = null
      onLeave()
    }
  }, [owner, onLeave])

  return useCallback(() => scopeRef.current?.signal ?? AbortSignal.abort(), [])
}
